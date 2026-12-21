import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T7.4");

async function shoot(page, name, wait = 1200) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.goto(`${BASE}/app/templates`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Templates", exact: true }).waitFor({ timeout: 15000 });
  await shoot(page, "templates-light-desktop.png");
  const state = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/templates`, { waitUntil: "networkidle" });
  await darkPage.getByRole("heading", { name: "Templates", exact: true }).waitFor({ timeout: 15000 });
  await shoot(darkPage, "templates-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/app/templates`, { waitUntil: "networkidle" });
  await mobilePage.getByRole("heading", { name: "Templates", exact: true }).waitFor({ timeout: 15000 });
  await shoot(mobilePage, "templates-dark-mobile.png");
  await mobile.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
