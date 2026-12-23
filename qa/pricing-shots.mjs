import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

// Public pricing page screenshots (signed out, no Clerk session): light/dark at 1440 and 390.
const BASE = process.env.QA_BASE ?? "http://127.0.0.1:4173";
const OUT = path.join(process.cwd(), "docs/qa/T7.6");
mkdirSync(OUT, { recursive: true });

const shots = [
  { name: "pricing-light-desktop.png", theme: "light", viewport: { width: 1440, height: 900 } },
  { name: "pricing-dark-desktop.png", theme: "dark", viewport: { width: 1440, height: 900 } },
  { name: "pricing-light-mobile.png", theme: "light", viewport: { width: 390, height: 844 } },
  { name: "pricing-dark-mobile.png", theme: "dark", viewport: { width: 390, height: 844 } },
];

const browser = await chromium.launch();
const problems = [];
try {
  for (const shot of shots) {
    const context = await browser.newContext({ viewport: shot.viewport });
    await context.addInitScript((theme) => {
      localStorage.setItem("parley.theme", theme);
    }, shot.theme);
    const page = await context.newPage();
    const clerkRequests = [];
    page.on("request", (request) => {
      if (request.url().includes("clerk")) clerkRequests.push(request.url());
    });
    page.on("pageerror", (error) => problems.push(`${shot.name} pageerror: ${error.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") problems.push(`${shot.name} console: ${msg.text().slice(0, 200)}`);
    });
    await page.goto(`${BASE}/pricing`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => /Starter/.test(document.body.innerText) || /not available right now/.test(document.body.innerText),
      undefined,
      { timeout: 20000 },
    );
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) problems.push(`${shot.name} overflow ${overflow}px`);
    if (clerkRequests.length > 0) problems.push(`${shot.name} clerk requests ${clerkRequests.length}`);
    const text = await page.locator("body").innerText();
    if (!/Starter/.test(text)) problems.push(`${shot.name} missing seeded plans`);
    await page.screenshot({ path: path.join(OUT, shot.name), fullPage: true });
    console.log("saved", shot.name, "overflow", overflow, "clerkRequests", clerkRequests.length);
    await context.close();
  }
} finally {
  await browser.close();
}
if (problems.length) {
  console.error(problems.slice(0, 8));
  process.exitCode = 1;
}
