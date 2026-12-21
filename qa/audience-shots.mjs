import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const OUT = path.join(process.cwd(), "docs/qa/T7.5");

async function shoot(page, name, wait = 900) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

async function openSense(page) {
  await page.goto(`${BASE}/app/inbox`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Inbox", exact: true }).waitFor({ timeout: 15000 });
  const list = page.getByRole("region", { name: "Conversations" });
  const first = list.locator("ul button").first();
  await first.waitFor({ timeout: 15000 });
  await first.click();
  await page.waitForTimeout(1200);
  const details = page.getByRole("button", { name: "Details", exact: true });
  if (await details.isVisible()) {
    await details.click();
    await page.waitForTimeout(600);
  }
  await page.getByRole("heading", { name: "Sense", exact: true }).waitFor({ state: "visible", timeout: 10000 });
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await openSense(page);
  await shoot(page, "inbox-sense-light-desktop.png");
  const state = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await openSense(darkPage);
  await shoot(darkPage, "inbox-sense-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await openSense(mobilePage);
  await shoot(mobilePage, "inbox-sense-dark-mobile.png");
  await mobile.close();

  const sandbox = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  const sandboxPage = await sandbox.newPage();
  await sandboxPage.goto(`${BASE}/app/bots`, { waitUntil: "networkidle" });
  await sandboxPage.waitForTimeout(1500);
  const href = await sandboxPage.locator('a[href*="/app/bots/"][href$="/knowledge"]').first().getAttribute("href");
  const botId = href.match(/bots\/([^/]+)/)[1];
  await sandboxPage.goto(`${BASE}/app/bots/${botId}/sandbox`, { waitUntil: "networkidle" });
  await sandboxPage.getByText("Why this answer").waitFor({ timeout: 15000 }).catch(() => {});
  await shoot(sandboxPage, "sandbox-audience-light-desktop.png", 1800);
  await sandbox.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
