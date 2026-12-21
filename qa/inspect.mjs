import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/dashboard-refresh");

const browser = await chromium.launch();
try {
  const theme = process.argv[2] ?? "light";
  const target = process.argv[3] ?? "/app";
  const suffix = theme === "light" ? "" : `-${theme}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript((t) => localStorage.setItem("parley.theme", t), theme);
  const page = await context.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.goto(`${BASE}${target}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const hatch = await page.evaluate(() => ({
    patterns: document.querySelectorAll("pattern").length,
    patternIds: [...document.querySelectorAll("pattern")].map((p) => p.id),
    urlFills: [...document.querySelectorAll("[fill]")].filter((el) => el.getAttribute("fill")?.startsWith("url(")).length,
  }));
  console.log("SVG hatch:", JSON.stringify(hatch));

  mkdirSync(OUT, { recursive: true });
  const card = (name) => page.locator(`text=${name}`).first().locator("xpath=ancestor::div[contains(@class,'card')][1]");

  await card("Conversations over time").screenshot({ path: path.join(OUT, `detail-chart${suffix}.png`) });
  console.log(`saved detail-chart${suffix}.png`);

  await card("Resolved by Parley").first().screenshot({ path: path.join(OUT, `detail-stat${suffix}.png`) });
  console.log(`saved detail-stat${suffix}.png`);

  await card("Needs you").screenshot({ path: path.join(OUT, `detail-needs${suffix}.png`) });
  console.log(`saved detail-needs${suffix}.png`);

  await card("Summary").screenshot({ path: path.join(OUT, `detail-summary${suffix}.png`) });
  console.log(`saved detail-summary${suffix}.png`);
} catch (error) {
  console.error("inspect failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
