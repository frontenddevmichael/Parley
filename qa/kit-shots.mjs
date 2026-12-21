import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:5173";
const OUT = "docs/qa/loader";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  for (const [width, height, label] of [
    [1440, 900, "desktop"],
    [390, 844, "mobile"],
  ]) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.addInitScript((value) => localStorage.setItem("parley.theme", value), theme);
      const page = await context.newPage();
      await page.goto(`${BASE}/dev/kit`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1800);
      await page.screenshot({ path: `${OUT}/kit-${label}-${theme}.png`, fullPage: true });
      console.log("shot", `${label}-${theme}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
