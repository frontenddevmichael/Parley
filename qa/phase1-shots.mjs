import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T1.2");

async function shoot(page, name) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });

  await page.goto(`${BASE}/onboarding`, { waitUntil: "networkidle" });
  await shoot(page, "onboarding-step1-light-desktop.png");
  await page.getByLabel("Business name").fill("Maison Ola");
  await page.getByRole("button", { name: "Fashion" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await shoot(page, "onboarding-step3-light-desktop.png");
  await page.getByRole("button", { name: "Create bot" }).click();
  await page.waitForURL("**/sources/new", { timeout: 15000 });
  const botId = page.url().match(/bots\/([^/]+)/)[1];
  console.log("botId", botId);
  await shoot(page, "add-sources-light-desktop.png");

  await page.goto(`${BASE}/app/bots`, { waitUntil: "networkidle" });
  await shoot(page, "bots-list-light-desktop.png");

  await page.goto(`${BASE}/app/bots/${botId}/knowledge`, { waitUntil: "networkidle" });
  await shoot(page, "knowledge-light-desktop.png");
  await page.goto(`${BASE}/app/bots/${botId}/knowledge/g/documents`, { waitUntil: "networkidle" });
  await shoot(page, "group-documents-light-desktop.png");
  await page.goto(`${BASE}/app/bots/${botId}/review`, { waitUntil: "networkidle" });
  await shoot(page, "review-empty-light-desktop.png");

  const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await context.storageState() });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/bots/${botId}/knowledge`, { waitUntil: "networkidle" });
  await shoot(darkPage, "knowledge-dark-mobile.png");
  await dark.close();
} finally {
  await browser.close();
}
