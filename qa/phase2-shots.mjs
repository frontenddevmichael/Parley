import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T2");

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

  await page.goto(`${BASE}/app/bots`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const href = await page.locator('a[href*="/app/bots/"][href$="/knowledge"]').first().getAttribute("href");
  const botId = href.match(/bots\/([^/]+)/)[1];
  console.log("botId", botId);

  await page.goto(`${BASE}/app/bots/${botId}/sandbox`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const resetBtn = page.getByRole("button", { name: "Reset" });
  if (await resetBtn.isEnabled()) {
    await resetBtn.click();
    await page.waitForTimeout(800);
  }
  await shoot(page, "sandbox-empty-light-desktop.png");
  await page.getByLabel("Customer question").fill("Do you deliver to Ikeja?");
  await page.getByRole("button", { name: "Send question" }).click();
  await page.waitForTimeout(2500);
  await shoot(page, "sandbox-unconfigured-light-desktop.png");

  await page.goto(`${BASE}/app/bots/${botId}/interview`, { waitUntil: "networkidle" });
  await shoot(page, "interview-light-desktop.png");

  await page.goto(`${BASE}/app/bots/${botId}/personality`, { waitUntil: "networkidle" });
  await shoot(page, "personality-light-desktop.png");

  await page.goto(`${BASE}/app/bots/${botId}/rules`, { waitUntil: "networkidle" });
  await shoot(page, "rules-light-desktop.png");

  const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await context.storageState() });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/bots/${botId}/sandbox`, { waitUntil: "networkidle" });
  await darkPage.waitForTimeout(1500);
  const darkReset = darkPage.getByRole("button", { name: "Reset" });
  if (await darkReset.isEnabled()) {
    await darkReset.click();
    await darkPage.waitForTimeout(800);
  }
  await darkPage.getByLabel("Customer question").fill("How much is delivery to Ikeja?");
  await darkPage.getByRole("button", { name: "Send question" }).click();
  await darkPage.waitForTimeout(2500);
  await shoot(darkPage, "sandbox-dark-mobile.png");
  await darkPage.goto(`${BASE}/app/bots/${botId}/personality`, { waitUntil: "networkidle" });
  await shoot(darkPage, "personality-dark-mobile.png");
  await dark.close();
} finally {
  await browser.close();
}
