import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:4173";
const OUT = path.join(process.cwd(), "docs/qa/T7.8");
const PROFILE = "/tmp/parley-lh-profile";
const PORT = 9222;
mkdirSync(OUT, { recursive: true });
for (const dir of [PROFILE, `${PROFILE}-lh`]) {
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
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
    .filter((audit) => audit.score !== null && audit.score < 1 && audit.scoreDisplayMode !== "informative" && audit.scoreDisplayMode !== "notApplicable" && audit.scoreDisplayMode !== "manual")
    .map((audit) => ({ id: audit.id, score: audit.score, title: audit.title }))
    .slice(0, 12);
  return { json: report, categories, failures };
}

try {
  const up = await waitForChrome();
  if (!up) throw new Error("Chrome debugging port did not start");
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.newPage());
  // Reuse the Clerk QA session saved by qa/clerk-login.mjs / qa/review-deck.mjs.
  const storage = JSON.parse(readFileSync(path.join(process.cwd(), "qa/storageState.json"), "utf8"));
  await context.addCookies(storage.cookies);
  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForURL("**/app**", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  console.log("logged_in", page.url());
  await browser.close().catch(() => {});
  // connectOverCDP close can close the browser; launch a fresh logged-in profile is not possible, so check.

  const runLh = async (label, url) => {
    const outPath = path.join(OUT, `${label}-mobile.json`);
    const res = await run("npx", [
      "--yes",
      "lighthouse",
      url,
      `--port=${PORT}`,
      "--form-factor=mobile",
      "--only-categories=performance,accessibility,best-practices,seo",
      "--output=json",
      `--output-path=${outPath}`,
      "--quiet",
    ], { timeoutMs: 120000 }).catch((e) => ({ code: 1, out: "", err: String(e) }));
    if (res.code !== 0 || !existsSync(outPath)) {
      console.log("lighthouse_failed", label, res.code, res.err.slice(0, 400), res.out.slice(0, 200));
      return;
    }
    const summary = summarize(outPath);
    writeFileSync(path.join(OUT, `${label}-summary.json`), JSON.stringify({ categories: summary.categories, failures: summary.failures }, null, 2));
    console.log("lighthouse", label, JSON.stringify(summary.categories), "top_issues", JSON.stringify(summary.failures.slice(0, 6)));
  };
  await runLh("dashboard", `${BASE}/app`);
  await runLh("login", `${BASE}/login`);
} finally {
  chrome.kill("SIGKILL");
}
