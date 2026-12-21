import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:5173";
const EMAIL = process.env.QA_EMAIL ?? "omalemcmails@gmail.com";
const PASSWORD = process.env.QA_CLERK_PASSWORD;
if (!PASSWORD) throw new Error("Set QA_CLERK_PASSWORD.");

const OUT = "docs/qa/dogfood";
await mkdir(OUT, { recursive: true });
const log = [];
const issues = [];

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (!localStorage.getItem("parley.theme")) localStorage.setItem("parley.theme", "light");
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // Sign in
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
  log.push({ step: "sign-in", url: page.url() });

  const dock = page.locator('section[role="dialog"][aria-label="Ask Parley"]');
  const busy = page.getByText("Parley is reading your workspace…");

  const ask = async (message) => {
    if (!(await dock.count())) await page.getByRole("button", { name: "Ask Parley" }).first().click();
    await page.locator("#ask-dock-input").fill(message);
    await page.getByRole("button", { name: "Send" }).click();
    await busy.waitFor({ timeout: 20000 }).catch(() => {});
    await busy.waitFor({ state: "hidden", timeout: 480000 }).catch(() => {});
    await page.waitForTimeout(800);
    const text = await dock.innerText();
    log.push({ step: "ask", message, text: text.slice(-600) });
    return text;
  };

  // 1. Fact creation through the dock, then Apply.
  const first = await ask("Add a fact: We deliver to Ikeja within 2 days and delivery costs 2500 naira.");
  await page.screenshot({ path: `${OUT}/01-ask-fact.png` });
  const apply = page.getByRole("button", { name: "Apply" }).first();
  if (await apply.count()) {
    await apply.click();
    await page.waitForTimeout(2500);
    log.push({ step: "apply", ok: true });
  } else {
    issues.push(`No Apply button after proposing a fact. Dock text: ${first.slice(-300)}`);
  }
  await page.screenshot({ path: `${OUT}/02-applied.png` });

  // 2. The fact should exist in Knowledge.
  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const botHref = await page.locator('aside a[href^="/app/bots/"]').first().getAttribute("href");
  const botId = botHref?.match(/\/app\/bots\/([^/]+)/)?.[1];
  await page.goto(`${BASE}/app/bots/${botId}/knowledge`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  const knowledgeText = await page.locator("main").innerText();
  log.push({ step: "knowledge", hasFact: /Ikeja/i.test(knowledgeText) });
  if (!/Ikeja/i.test(knowledgeText)) issues.push("The fact applied in Ask Parley is not visible in Knowledge.");
  await page.screenshot({ path: `${OUT}/03-knowledge.png` });

  // 3. Sandbox should answer from that fact.
  await page.goto(`${BASE}/app/bots/${botId}/sandbox`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const sandboxInput = page.getByPlaceholder("How much is delivery to Ikeja?");
  await sandboxInput.fill("Do you deliver to Ikeja and how much does it cost?");
  await sandboxInput.press("Enter");
  await page.waitForTimeout(180000);
  const sandboxText = await page.locator("main").innerText();
  log.push({ step: "sandbox", mentionsIkeja: /Ikeja/i.test(sandboxText), has2500: /2,?500/.test(sandboxText) });
  if (!/2,?500/.test(sandboxText)) issues.push("Sandbox answer does not mention the ₦2,500 delivery price from the fact.");
  await page.screenshot({ path: `${OUT}/04-sandbox.png` });

  // 4. Team invite: the error (if any) must read well.
  await page.goto(`${BASE}/app/team`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.getByPlaceholder("name@business.com").fill("teammate@example.com");
  await page.getByRole("button", { name: /Send invite/ }).click();
  await page.waitForTimeout(3000);
  const teamText = await page.locator("main").innerText();
  log.push({ step: "team-invite", snippet: teamText.slice(0, 400) });
  await page.screenshot({ path: `${OUT}/05-team.png` });

  log.push({ step: "console-errors", errors: consoleErrors.slice(0, 10) });
} catch (error) {
  issues.push(`Script error: ${error instanceof Error ? error.message : error}`);
} finally {
  await browser.close();
}

console.log(JSON.stringify({ issues, log }, null, 2));
