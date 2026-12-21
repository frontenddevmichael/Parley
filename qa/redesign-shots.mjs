import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:5173";
const EMAIL = "parley.qa+clerk_test@example.com";
const PASSWORD = process.env.QA_CLERK_PASSWORD;
if (!PASSWORD) throw new Error("Set QA_CLERK_PASSWORD (see /tmp/opencode/parley-clerk-qa.txt).");

const OUT = "docs/qa/redesign";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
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
  const otp = 'input[name="code"], input[inputmode="numeric"], input.cl-otpCodeFieldInput';
  await page.locator(otp).first().waitFor({ timeout: 15000 }).catch(() => {});
  for (let attempt = 0; attempt < 2; attempt++) {
    const inputs = page.locator(otp);
    const count = await inputs.count();
    if (!count) break;
    if (count >= 6) for (let i = 0; i < 6; i++) await inputs.nth(i).fill("424242"[i]);
    else await inputs.first().fill("424242");
    await page.getByRole("button", { name: "Continue", exact: true }).click().catch(() => {});
    await page.waitForTimeout(2500);
    if (!page.url().includes("client-trust")) break;
  }
  await page.waitForURL("**/app**", { timeout: 40000 });
  await page.waitForTimeout(2000);

  const shot = async (name) => {
    await page.locator("aside").first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    console.log("shot", name, page.url());
  };

  for (const route of ["billing", "team", "clients", "templates", "inbox", "unanswered", "insights"]) {
    await page.goto(`${BASE}/app/${route}`, { waitUntil: "domcontentloaded" });
    await shot(route);
  }

  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const botHref = await page.locator('aside a[href^="/app/bots/"]').first().getAttribute("href");
  const botId = botHref?.match(/\/app\/bots\/([^/]+)/)?.[1];
  if (!botId) throw new Error("no bot in the sidebar");
  for (const section of ["interview", "sandbox", "review", "personality", "rules", "catalog", "widget", "channels"]) {
    await page.goto(`${BASE}/app/bots/${botId}/${section}`, { waitUntil: "domcontentloaded" });
    await shot(`bot-${section}`);
  }

  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await shot("overview");
  await page.goto(`${BASE}/app/bots`, { waitUntil: "domcontentloaded" });
  await shot("bots");

  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /Notifications/ }).click();
  await shot("notifications");
} catch (error) {
  console.error("redesign shots failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
