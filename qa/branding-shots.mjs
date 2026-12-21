import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T6.6");

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not ready yet
    }
    if (Date.now() - started > timeoutMs) throw new Error("Dev server did not start in time");
    await new Promise((r) => setTimeout(r, 400));
  }
}

async function shoot(page, name, wait = 1000) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

let server = null;
try {
  await fetch(`${BASE}/login`).then(() => undefined);
} catch {
  server = spawn("npx", ["vite", "--port", "5173", "--strictPort", "--host", "127.0.0.1"], {
    cwd: ROOT,
    stdio: "pipe",
  });
}

const browser = await chromium.launch();
try {
  await waitForServer(`${BASE}/login`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1000);

  // Settings screen in the current (business) workspace: workspace, appearance, notifications, locked white-label, data.
  await page.goto(`${BASE}/app/settings`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Settings", exact: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await shoot(page, "settings-light-desktop.png");
  const state = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/settings`, { waitUntil: "networkidle" });
  await darkPage.getByRole("heading", { name: "Settings", exact: true }).waitFor({ timeout: 15000 });
  await shoot(darkPage, "settings-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/app/settings`, { waitUntil: "networkidle" });
  await mobilePage.getByRole("heading", { name: "Settings", exact: true }).waitFor({ timeout: 15000 });
  await shoot(mobilePage, "settings-dark-mobile.png");
  await mobile.close();

  // Share report action on the agency Clients grid.
  const share = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await share.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const sharePage = await share.newPage();
  await sharePage.goto(`${BASE}/app/clients`, { waitUntil: "networkidle" });
  await sharePage.getByRole("heading", { name: "Clients", exact: true }).waitFor({ timeout: 15000 });
  const createAgency = sharePage.getByRole("button", { name: "Create agency workspace" });
  if (await createAgency.isVisible().catch(() => false)) {
    await sharePage.getByRole("button", { name: "Switch workspace" }).click();
    const existingAgency = sharePage.getByRole("menuitem", { name: /Agency/ }).first();
    await existingAgency.waitFor({ timeout: 8000 });
    await existingAgency.click();
    await sharePage.getByRole("button", { name: "Add client workspace" }).waitFor({ timeout: 15000 });
    await sharePage.waitForTimeout(800);
  }
  const shareButton = sharePage.getByRole("button", { name: "Share report", exact: true }).first();
  await shareButton.waitFor({ timeout: 15000 });
  await shareButton.click();
  await sharePage.getByText(/\/r\/[0-9a-f]{16,}/).waitFor({ timeout: 15000 });
  await shoot(sharePage, "clients-share-light-desktop.png");
  await share.close();

  // Restore the default workspace to the business workspace.
  const restore = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  const restorePage = await restore.newPage();
  await restorePage.goto(`${BASE}/app`, { waitUntil: "networkidle" });
  await restorePage.getByRole("button", { name: "Switch workspace" }).click();
  await restorePage.waitForTimeout(300);
  const maison = restorePage.getByRole("menuitem", { name: /Maison Ola/ }).first();
  if (await maison.isVisible().catch(() => false)) {
    await maison.click();
    await restorePage.waitForTimeout(600);
  }
  await restore.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.kill("SIGTERM");
  process.exit(process.exitCode ?? 0);
}
