import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/dashboard-refresh");

async function shoot(page, name, { wait = 1200, fullPage = false } = {}) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage });
  console.log("saved", name);
}

const SHOTS = [
  { name: "overview-light-desktop.png", theme: "light", viewport: { width: 1440, height: 900 }, fullPage: true },
  { name: "overview-dark-desktop.png", theme: "dark", viewport: { width: 1440, height: 900 } },
  { name: "overview-light-mobile.png", theme: "light", viewport: { width: 390, height: 844 } },
  { name: "overview-dark-mobile.png", theme: "dark", viewport: { width: 390, height: 844 } },
  { name: "overview-collapsed-light-desktop.png", theme: "light", viewport: { width: 1440, height: 900 }, collapsed: true },
  { name: "overview-menu-light-desktop.png", theme: "light", viewport: { width: 1440, height: 900 }, menu: true },
  { name: "insights-light-desktop.png", theme: "light", viewport: { width: 1440, height: 900 }, path: "/app/insights" },
  { name: "insights-dark-mobile.png", theme: "dark", viewport: { width: 390, height: 844 }, path: "/app/insights" },
];

const browser = await chromium.launch();
try {
  const login = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await login.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const loginPage = await login.newPage();
  await loginPage.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await loginPage.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await loginPage.waitForURL("**/app", { timeout: 20000 });
  const state = await login.storageState();
  await login.close();

  for (const shot of SHOTS) {
    const context = await browser.newContext({ viewport: shot.viewport, storageState: state });
    await context.addInitScript(
      ([theme, collapsed]) => {
        try {
          localStorage.setItem("parley.theme", theme);
          localStorage.setItem("parley.sidebarCollapsed", collapsed ? "1" : "0");
        } catch {
          // ignore
        }
      },
      [shot.theme, Boolean(shot.collapsed)],
    );
    const page = await context.newPage();
    await page.goto(`${BASE}${shot.path ?? "/app"}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    if (shot.menu) await page.getByRole("button", { name: /Account menu/ }).click();
    await shoot(page, shot.name, { fullPage: Boolean(shot.fullPage) });
    await context.close();
  }
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
