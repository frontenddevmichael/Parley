import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "public/icons");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const targets = [
    { size: 192, pad: 15, file: "icon-192.png" },
    { size: 512, pad: 40, file: "icon-512.png" },
    { size: 180, pad: 14, file: "apple-touch-icon.png" },
    { size: 512, pad: 96, file: "icon-maskable-512.png" },
  ];
  for (const t of targets) {
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size } });
    await page.setContent(
      `<div style="width:${t.size}px;height:${t.size}px;background:#0c0c0c;display:flex;align-items:center;justify-content:center;">
        <span style="font-family:Geist,Arial,sans-serif;font-weight:300;font-size:${t.size - t.pad * 2}px;line-height:1;color:#fff;letter-spacing:-0.04em;">P</span>
      </div>`,
    );
    await page.screenshot({ path: path.join(OUT, t.file) });
    await page.close();
    console.log("icon", t.file);
  }
} finally {
  await browser.close();
}
