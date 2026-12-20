import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T5.6");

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

async function shoot(page, name, wait = 1200) {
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
  const state = await context.storageState();

  await page.goto(`${BASE}/app/leads`, { waitUntil: "networkidle" });
  await shoot(page, "leads-light-desktop.png");
  const syncButton = page.getByRole("button", { name: "Sync to Google Sheets" });
  if (await syncButton.count()) {
    await syncButton.click();
    await shoot(page, "leads-connect-light-desktop.png");
  }
  await context.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/app/leads`, { waitUntil: "networkidle" });
  await shoot(mobilePage, "leads-dark-mobile.png");
  await mobile.close();
} finally {
  await browser.close();
  if (server) server.kill("SIGTERM");
  process.exit(0);
}
