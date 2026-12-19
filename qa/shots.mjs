import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ROUTES = JSON.parse(readFileSync(path.join(ROOT, "qa/routes.json"), "utf8"));
const STORAGE_STATE = path.join(ROOT, "qa/storageState.json");

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {
        // not ready yet
      }
      if (Date.now() - started > timeoutMs) return reject(new Error("Dev server did not start in time"));
      setTimeout(check, 400);
    };
    check();
  });
}

async function main() {
  let server = null;
  try {
    await fetch(BASE_URL).then(() => undefined);
  } catch {
    server = spawn("npx", ["vite", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
      cwd: ROOT,
      stdio: "pipe",
    });
    server.stderr.on("data", (chunk) => process.stderr.write(chunk));
  }

  let browser;
  try {
    await waitForServer(`${BASE_URL}/login`);
    console.log("server ready");
    browser = await chromium.launch();

    // Sign in once with the dev test login.
    if (!process.env.QA_SKIP_LOGIN) {
      const loginContext = await browser.newContext({ viewport: VIEWPORTS.desktop });
      const loginPage = await loginContext.newPage();
      await loginPage.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
      await loginPage.getByRole("button", { name: "Use the test account (dev only)" }).click();
      await loginPage.waitForURL("**/app", { timeout: 20000 });
      await loginContext.storageState({ path: STORAGE_STATE });
      await loginContext.close();
    }

    for (const route of ROUTES) {
      for (const theme of route.themes) {
        for (const viewportName of route.viewports) {
          const viewport = VIEWPORTS[viewportName];
          const authed = route.auth !== false;
          const context = await browser.newContext({
            viewport,
            storageState: authed ? STORAGE_STATE : undefined,
          });
          await context.addInitScript((t) => {
            try {
              localStorage.setItem("parley.theme", t);
            } catch {
              // ignore
            }
          }, theme);
          const page = await context.newPage();
          await page.goto(`${BASE_URL}${route.path}`, { waitUntil: "networkidle" });
          await page.waitForTimeout(600);
          const dir = path.join(ROOT, "docs/qa", route.task);
          mkdirSync(dir, { recursive: true });
          const file = path.join(dir, `${route.name}-${theme}-${viewportName}.png`);
          await page.screenshot({ path: file, fullPage: false });
          console.log(`saved ${path.relative(ROOT, file)}`);
          await context.close();
        }
      }
    }
    writeFileSync(path.join(ROOT, "qa/.last-run"), new Date().toISOString());
  } finally {
    if (browser) await browser.close();
    if (server) server.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
