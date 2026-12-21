import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "public/icons");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  // The Parley mark from the brand sheet: two offset half-discs, viewBox -8 0 52 60.
  const mark = (height) => {
    const width = Math.round((height * 52) / 60);
    return `<svg width="${width}" height="${height}" viewBox="-8 0 52 60">
      <path d="M15 0A22 22 0 0 0 15 44Z" fill="#f4f4f5"/>
      <path d="M21 16A22 22 0 0 1 21 60Z" fill="#70707a" opacity="0.55"/>
    </svg>`;
  };
  const targets = [
    { size: 192, pad: 18, file: "icon-192.png" },
    { size: 512, pad: 48, file: "icon-512.png" },
    { size: 180, pad: 18, file: "apple-touch-icon.png" },
    { size: 512, pad: 120, file: "icon-maskable-512.png" },
  ];
  for (const t of targets) {
    const page = await browser.newPage({ viewport: { width: t.size, height: t.size } });
    await page.setContent(
      `<div style="width:${t.size}px;height:${t.size}px;background:#0c0c0c;display:flex;align-items:center;justify-content:center;">
        ${mark(t.size - t.pad * 2)}
      </div>`,
    );
    await page.screenshot({ path: path.join(OUT, t.file) });
    await page.close();
    console.log("icon", t.file);
  }
} finally {
  await browser.close();
}
