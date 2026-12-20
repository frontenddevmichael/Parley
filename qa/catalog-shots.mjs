import { chromium } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { mkdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T5.4");

const envText = readFileSync(path.join(ROOT, ".env.local"), "utf8");
const env = Object.fromEntries(
  envText
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);
const CONVEX_URL = env.VITE_CONVEX_URL;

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

async function shoot(page, name, wait = 1400) {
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

let productId = null;
const browser = await chromium.launch();
try {
  await waitForServer(`${BASE}/login`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1200);

  const state = await context.storageState();
  const jwt = state.origins.flatMap((o) => o.localStorage).find((item) => item.name.startsWith("__convexAuthJWT_"))?.value;
  if (!jwt) throw new Error("No auth token found.");
  const client = new ConvexHttpClient(CONVEX_URL);
  client.setAuth(jwt);
  const current = await client.query("workspaces:current", {});
  const bots = await client.query("bots:list", { workspaceId: current.workspace._id });
  if (bots.length === 0) throw new Error("No bot found.");
  const botId = bots[0]._id;

  const existing = await client.query("products:list", { botId });
  if (existing.products.length === 0) {
    const result = await client.mutation("products:upsert", {
      botId,
      name: "Ankara wrap dress",
      priceKobo: 2_500_000,
      available: true,
      description: "Sizes 8 to 16, cotton wax print.",
    });
    productId = result.productId;
  }

  await page.goto(`${BASE}/app/bots/${botId}/catalog`, { waitUntil: "networkidle" });
  await shoot(page, "catalog-light-desktop.png");

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/bots/${botId}/catalog`, { waitUntil: "networkidle" });
  await shoot(darkPage, "catalog-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/app/bots/${botId}/catalog`, { waitUntil: "networkidle" });
  await shoot(mobilePage, "catalog-light-mobile.png");
  await mobile.close();
} finally {
  if (productId) {
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
      await page.waitForURL("**/app", { timeout: 20000 });
      const state = await context.storageState();
      const jwt = state.origins.flatMap((o) => o.localStorage).find((item) => item.name.startsWith("__convexAuthJWT_"))?.value;
      const client = new ConvexHttpClient(CONVEX_URL);
      client.setAuth(jwt);
      await client.mutation("products:remove", { productId });
      console.log("removed QA product");
      await context.close();
    } catch (error) {
      console.log("could not remove QA product", error instanceof Error ? error.message : error);
    }
  }
  await browser.close();
  if (server) server.kill("SIGTERM");
  process.exit(0);
}
