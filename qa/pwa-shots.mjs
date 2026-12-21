import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:4173";
const OUT = path.join(process.cwd(), "docs/qa/T7.7");
mkdirSync(OUT, { recursive: true });

async function shoot(page, name, wait = 700) {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
}

async function fakeInstallEvent(page) {
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt");
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(event);
  });
}

const browser = await chromium.launch();
try {
  const checks = await browser.newPage();
  const manifestRes = await checks.request.get(`${BASE}/manifest.webmanifest`);
  const icon192 = await checks.request.get(`${BASE}/icons/icon-192.png`);
  const icon512 = await checks.request.get(`${BASE}/icons/icon-512.png`);
  const swRes = await checks.request.get(`${BASE}/sw.js`);
  console.log(
    "assets",
    JSON.stringify({
      manifest: manifestRes.status(),
      icon192: icon192.status(),
      icon512: icon512.status(),
      sw: swRes.status(),
      manifestName: (await manifestRes.json()).name,
    }),
  );
  await checks.close();

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  await login(page);
  const installVisibleWithoutEvent = await page.getByText("Install Parley").isVisible().catch(() => false);
  console.log("hidden_without_event", !installVisibleWithoutEvent);
  const swState = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return "unsupported";
    const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), 6000));
    const ready = navigator.serviceWorker.ready.then(
      (reg) => (reg.active ? `active:${reg.active.scriptURL}` : "registered"),
    );
    return Promise.race([ready, timeout]);
  });
  console.log("serviceWorker", swState);
  await fakeInstallEvent(page);
  await page.getByText("Install Parley").waitFor({ timeout: 5000 });
  await shoot(page, "install-banner-light-desktop.png");
  const state = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: state });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app`, { waitUntil: "networkidle" });
  await fakeInstallEvent(darkPage);
  await darkPage.getByText("Install Parley").waitFor({ timeout: 5000 });
  await shoot(darkPage, "install-banner-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(`${BASE}/app`, { waitUntil: "networkidle" });
  await fakeInstallEvent(mobilePage);
  await mobilePage.getByText("Install Parley").waitFor({ timeout: 5000 });
  await shoot(mobilePage, "install-banner-dark-mobile.png");
  await mobile.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
