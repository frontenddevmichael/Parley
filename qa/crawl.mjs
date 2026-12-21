import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:5173";
const EMAIL = process.env.QA_EMAIL ?? "omalemcmails@gmail.com";
const PASSWORD = process.env.QA_CLERK_PASSWORD;
if (!PASSWORD) throw new Error("Set QA_CLERK_PASSWORD.");

const OUT = "docs/qa/crawl";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
const results = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (!localStorage.getItem("parley.theme")) localStorage.setItem("parley.theme", "light");
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  const identifier = page.locator('input[name="identifier"], input[type="email"]').first();
  await identifier.waitFor({ timeout: 20000 });
  await identifier.fill(EMAIL);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForSelector('input[name="password"]', { timeout: 15000 });
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForURL("**/app**", { timeout: 40000 });
  await page.waitForTimeout(2500);

  const botHref = await page.locator('aside a[href^="/app/bots/"]').first().getAttribute("href");
  const botId = botHref?.match(/\/app\/bots\/([^/]+)/)?.[1];
  if (!botId) throw new Error("no bot in the sidebar");
  const bot = `/app/bots/${botId}`;

  const routes = [
    "/app",
    "/app/bots",
    "/app/templates",
    "/app/inbox",
    "/app/unanswered",
    "/app/insights",
    "/app/payments",
    "/app/billing",
    "/app/team",
    "/app/clients",
    "/app/settings",
    "/app/leads",
    "/app/activity",
    "/app/profile",
    "/app/ask",
    `${bot}/knowledge`,
    `${bot}/interview`,
    `${bot}/sandbox`,
    `${bot}/review`,
    `${bot}/personality`,
    `${bot}/rules`,
    `${bot}/catalog`,
    `${bot}/widget`,
    `${bot}/channels`,
    `${bot}/sources/new`,
    "/invite/not-a-real-token",
    "/r/not-a-real-token",
    "/does-not-exist",
  ];

  const noise = /favicon|404 \(\)|Download the React DevTools|\[CONVEX Q\(|\[CONVEX M\(/;
  for (const route of routes) {
    const consoleErrors = [];
    const pageErrors = [];
    const onConsole = (msg) => {
      if (msg.type() === "error" && !noise.test(msg.text())) consoleErrors.push(msg.text().slice(0, 200));
    };
    const onPageError = (err) => pageErrors.push(String(err.message).slice(0, 200));
    page.on("console", onConsole);
    page.on("pageerror", onPageError);
    try {
      await page.goto(`${BASE}${route}`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(2600);
      const body = await page.locator("body").innerText();
      const broken = body.includes("Something broke on this screen");
      const detail = body.match(/Something broke on this screen[\s\S]{0,220}/)?.[0] ?? null;
      const finalUrl = new URL(page.url()).pathname;
      results.push({ route, finalUrl, broken, detail, consoleErrors, pageErrors });
      if (broken || consoleErrors.length > 0 || pageErrors.length > 0) {
        const slug = route.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "root";
        await page.screenshot({ path: `${OUT}/${slug}.png`, fullPage: true });
      }
    } catch (error) {
      results.push({ route, error: error instanceof Error ? error.message.slice(0, 200) : String(error) });
    } finally {
      page.off("console", onConsole);
      page.off("pageerror", onPageError);
    }
  }
} finally {
  await browser.close();
}

const problems = results.filter((r) => r.broken || r.error || (r.consoleErrors?.length ?? 0) > 0 || (r.pageErrors?.length ?? 0) > 0);
console.log(JSON.stringify({ checked: results.length, problems }, null, 2));
