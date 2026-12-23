// Lighthouse mobile audit for the signed-out landing page `/` (T7.8).
// Runs against `vite preview` of the production build on http://127.0.0.1:4173.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:4173";
const OUT = path.join(process.cwd(), "docs/qa/T7.8");
const PROFILE = "/tmp/parley-lh-landing-profile";
const PORT = Number(process.env.QA_CDP_PORT ?? 9222);
mkdirSync(OUT, { recursive: true });
for (const dir of [PROFILE, `${PROFILE}-lh`]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

const chrome = spawn(
  "/usr/bin/google-chrome",
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}-lh`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

async function waitForChrome() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function summarize(file) {
  const report = JSON.parse(readFileSync(file, "utf8"));
  const categories = Object.fromEntries(
    Object.entries(report.categories).map(([key, value]) => [key, Math.round(value.score * 100)]),
  );
  const failures = Object.values(report.audits)
    .filter(
      (audit) =>
        audit.score !== null &&
        audit.score < 1 &&
        audit.scoreDisplayMode !== "informative" &&
        audit.scoreDisplayMode !== "notApplicable" &&
        audit.scoreDisplayMode !== "manual",
    )
    .map((audit) => ({ id: audit.id, score: audit.score, title: audit.title }))
    .slice(0, 12);
  return { categories, failures };
}

try {
  const up = await waitForChrome();
  if (!up) throw new Error("Chrome debugging port did not start");

  // Confirm the signed-out landing page renders before the audit.
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { level: 1 }).waitFor({ timeout: 20000 });
  console.log("landing_heading", JSON.stringify(await page.getByRole("heading", { level: 1 }).innerText()));
  await browser.close().catch(() => {});

  const outPath = path.join(OUT, "landing-mobile.json");
  const res = await run("npx", [
    "--yes",
    "lighthouse",
    `${BASE}/`,
    `--port=${PORT}`,
    "--form-factor=mobile",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--output=json",
    `--output-path=${outPath}`,
    "--quiet",
  ]);
  if (res.code !== 0 || !existsSync(outPath)) {
    console.log("lighthouse_failed", res.code, res.err.slice(0, 400), res.out.slice(0, 200));
    process.exitCode = 1;
  } else {
    const summary = summarize(outPath);
    writeFileSync(
      path.join(OUT, "landing-summary.json"),
      JSON.stringify({ categories: summary.categories, failures: summary.failures }, null, 2),
    );
    console.log("lighthouse landing", JSON.stringify(summary.categories));
    for (const failure of summary.failures.slice(0, 8)) {
      console.log("issue", failure.id, failure.score, failure.title);
    }
  }
} finally {
  chrome.kill("SIGKILL");
}
