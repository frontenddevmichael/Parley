import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T7.1");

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

  await page.goto(`${BASE}/app/bots`, { waitUntil: "networkidle" });
  const botLink = page.locator('a[href*="/app/bots/"][href*="/knowledge"]').first();
  await botLink.waitFor({ timeout: 15000 });
  const href = await botLink.getAttribute("href");
  const match = href?.match(/\/app\/bots\/([^/]+)\//);
  if (!match) throw new Error("Could not find a bot to open Channels");
  const botId = match[1];

  const channelsUrl = `${BASE}/app/bots/${botId}/channels`;
  await page.goto(channelsUrl, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Channels", exact: true }).waitFor({ timeout: 15000 });
  await page.getByRole("heading", { name: "Instagram", exact: true }).waitFor({ timeout: 15000 });
  await shoot(page, "channels-instagram-light-desktop.png");
  const state = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(channelsUrl, { waitUntil: "networkidle" });
  await darkPage.getByRole("heading", { name: "Instagram", exact: true }).waitFor({ timeout: 15000 });
  await darkPage.getByRole("heading", { name: "Instagram", exact: true }).scrollIntoViewIfNeeded();
  await shoot(darkPage, "channels-instagram-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(channelsUrl, { waitUntil: "networkidle" });
  await mobilePage.getByRole("heading", { name: "Instagram", exact: true }).waitFor({ timeout: 15000 });
  await mobilePage.getByRole("heading", { name: "Instagram", exact: true }).scrollIntoViewIfNeeded();
  await shoot(mobilePage, "channels-instagram-dark-mobile.png");
  await mobile.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.kill("SIGTERM");
  process.exit(process.exitCode ?? 0);
}
