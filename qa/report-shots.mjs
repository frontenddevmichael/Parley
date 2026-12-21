import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T6.7");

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

  // Sign in, open the agency Clients grid, create a real report link through the UI.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1000);

  await page.goto(`${BASE}/app/clients`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Clients", exact: true }).waitFor({ timeout: 15000 });
  const createAgency = page.getByRole("button", { name: "Create agency workspace" });
  if (await createAgency.isVisible().catch(() => false)) {
    await page.getByRole("button", { name: "Switch workspace" }).click();
    const existingAgency = page.getByRole("menuitem", { name: /Agency/ }).first();
    await existingAgency.waitFor({ timeout: 8000 });
    await existingAgency.click();
    await page.getByRole("button", { name: "Add client workspace" }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
  }
  const shareButton = page.getByRole("button", { name: "Share report", exact: true }).first();
  await shareButton.waitFor({ timeout: 15000 });
  await shareButton.click();
  const linkCode = page.getByText(/\/r\/[0-9a-f]{16,}/).first();
  await linkCode.waitFor({ timeout: 15000 });
  const url = (await linkCode.textContent())?.trim() ?? "";
  const token = url.split("/r/")[1] ?? "";
  if (!token) throw new Error("Could not read the share link token");
  console.log("token length", token.length);

  // Restore the default workspace to the business workspace.
  await page.goto(`${BASE}/app`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.waitForTimeout(300);
  const maison = page.getByRole("menuitem", { name: /Maison Ola/ }).first();
  if (await maison.isVisible().catch(() => false)) {
    await maison.click();
    await page.waitForTimeout(600);
  }
  await context.close();

  // Public page, signed out, light desktop.
  const light = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await light.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const lightPage = await light.newPage();
  await lightPage.goto(`${BASE}/r/${token}`, { waitUntil: "networkidle" });
  await lightPage.getByText("Client report").first().waitFor({ timeout: 20000 });
  await lightPage.getByText("Top questions").waitFor({ timeout: 15000 });
  await shoot(lightPage, "report-light-desktop.png");
  await light.close();

  // Dark desktop, signed out.
  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/r/${token}`, { waitUntil: "networkidle" });
  await darkPage.getByText("Client report").first().waitFor({ timeout: 20000 });
  await shoot(darkPage, "report-dark-desktop.png");
  await dark.close();

  // Dark mobile, signed out.
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/r/${token}`, { waitUntil: "networkidle" });
  await mobilePage.getByText("Client report").first().waitFor({ timeout: 20000 });
  await shoot(mobilePage, "report-dark-mobile.png");
  await mobile.close();

  // Invalid token state.
  const invalid = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await invalid.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const invalidPage = await invalid.newPage();
  await invalidPage.goto(`${BASE}/r/not-a-valid-token`, { waitUntil: "networkidle" });
  await invalidPage.getByText("This report link is not valid").waitFor({ timeout: 15000 });
  await shoot(invalidPage, "report-invalid-light-desktop.png");
  await invalid.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.kill("SIGTERM");
  process.exit(process.exitCode ?? 0);
}
