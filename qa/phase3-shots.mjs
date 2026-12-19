import { chromium } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T3");

const envText = readFileSync(path.join(ROOT, ".env.local"), "utf8");
const env = Object.fromEntries(
  envText
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);
const CONVEX_URL = env.VITE_CONVEX_URL;
const SITE_URL = env.VITE_CONVEX_SITE_URL;

async function shoot(page, name, wait = 1800) {
  mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log("saved", name);
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
  page.on("console", (m) => {
    if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 200));
  });
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1500);

  const state = await context.storageState();
  const storage = state.origins.flatMap((o) => o.localStorage);
  const jwt = storage.find((item) => item.name.startsWith("__convexAuthJWT_"))?.value;
  if (!jwt) throw new Error("No auth token found.");
  const client = new ConvexHttpClient(CONVEX_URL);
  client.setAuth(jwt);

  const current = await client.query("workspaces:current", {});
  const workspaceId = current.workspace._id;
  const bots = await client.query("bots:list", { workspaceId });
  if (bots.length === 0) throw new Error("No bot found. Run qa/phase1-shots.mjs first.");
  const botSummary = bots[0];
  const bot = await client.query("bots:get", { botId: botSummary._id });
  const botId = botSummary._id;
  const publicKey = bot.bot.publicKey;
  console.log("botId", botId, "status", bot.bot.status, "confirmed", bot.counts.confirmed);

  if (bot.counts.confirmed === 0) {
    await client.mutation("facts:createManual", {
      botId,
      statement: "Delivery within Lagos costs ₦2,500 and takes 2 working days.",
      category: "delivery",
    });
  }
  await client.mutation("bots:updateWidget", {
    botId,
    allowedDomains: ["127.0.0.1"],
    accent: "#0E8F63",
    position: "right",
    showSources: true,
  });
  if (bot.bot.status !== "live") {
    await client.mutation("bots:setStatus", { botId, status: "live" });
  }

  // Real widget session through the HTTP route (origin allow-list check).
  const sessionResponse = await fetch(`${SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ publicKey }),
  });
  const sessionBody = await sessionResponse.json();
  console.log("session status", sessionResponse.status, "hasToken", Boolean(sessionBody.token));
  if (!sessionResponse.ok || !sessionBody.token) throw new Error(`Widget session failed: ${JSON.stringify(sessionBody)}`);
  const token = sessionBody.token;

  const badSession = await fetch(`${SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: JSON.stringify({ publicKey }),
  });
  console.log("disallowed origin status", badSession.status);

  const send1 = await client.action("widget:send", { token, text: "Do you deliver to Ikeja?" });
  console.log("widget send 1", JSON.stringify(send1));
  await client.mutation("widget:captureContact", {
    token,
    name: "Ada Okafor",
    phone: "08012345678",
    email: "ada@example.com",
  });
  const send2 = await client.action("widget:send", { token, text: "Can I pay on delivery?" });
  console.log("widget send 2", JSON.stringify(send2));

  await page.goto(`${BASE}/app/unanswered`, { waitUntil: "networkidle" });
  await shoot(page, "unanswered-populated-light-desktop.png");
  const firstRow = page.locator("li button").first();
  if (await firstRow.count()) {
    await firstRow.click();
    await page.waitForTimeout(500);
    await shoot(page, "unanswered-expanded-light-desktop.png");
  }

  await page.goto(`${BASE}/app/inbox`, { waitUntil: "networkidle" });
  await shoot(page, "inbox-list-light-desktop.png");
  const conversationLink = page.locator('section[aria-label="Conversations"] li button').first();
  if (await conversationLink.count()) {
    await conversationLink.click();
    await page.waitForURL("**/app/inbox/**", { timeout: 10000 });
    await shoot(page, "inbox-transcript-light-desktop.png");
    const takeOver = page.getByRole("button", { name: "Take over" }).first();
    if (await takeOver.count()) await takeOver.click();
    await page.waitForTimeout(700);
    const replyBox = page.getByLabel("Reply to customer");
    if (await replyBox.count()) {
      await replyBox.fill("Yes, you can pay on delivery in Lagos.");
      await page.getByRole("button", { name: "Send reply" }).click();
      await page.waitForTimeout(900);
      await shoot(page, "inbox-owner-reply-light-desktop.png");
    }
  }

  await page.goto(`${BASE}/app/unanswered`, { waitUntil: "networkidle" });
  await shoot(page, "unanswered-after-answer-light-desktop.png");

  // Bell notifications popover.
  const bell = page.getByRole("button", { name: /Notifications/ }).first();
  if (await bell.count()) {
    await bell.click();
    await shoot(page, "notifications-light-desktop.png", 600);
    await page.keyboard.press("Escape");
  }

  await page.goto(`${BASE}/app/bots/${botId}/channels`, { waitUntil: "networkidle" });
  await shoot(page, "channels-light-desktop.png");

  // Widget test page: serve the built bundle from memory on the app origin.
  const widgetJs = readFileSync(path.join(ROOT, "widget/dist/widget.js"), "utf8");
  await page.route(`${BASE}/qa-widget-page`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: `<!doctype html><html><head><meta charset="utf-8"><title>Test shop</title></head><body style="font-family: system-ui; padding: 40px"><h1>Test shop</h1><p>This page embeds the Parley widget.</p><script src="${BASE}/widget.js" data-bot="${publicKey}" defer></script></body></html>`,
    }),
  );
  await page.route(`${BASE}/widget.js`, (route) =>
    route.fulfill({ status: 200, contentType: "application/javascript", body: widgetJs }),
  );
  await page.goto(`${BASE}/qa-widget-page`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const widgetHost = page.locator("#parley-widget-host");
  await shoot(page, "widget-test-page-closed.png", 500);
  await page.evaluate(() => window.ParleyWidget?.open());
  await page.waitForTimeout(1800);
  await shoot(page, "widget-open.png", 500);
  // Type into shadow DOM inputs via evaluate.
  await page.evaluate(() => {
    const shadow = document.getElementById("parley-widget-host")?.shadowRoot;
    const input = shadow?.querySelector(".composer input");
    if (input) {
      input.value = "How much is delivery?";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    }
  });
  await page.waitForTimeout(2500);
  await shoot(page, "widget-escalated.png", 500);
  console.log("widget host present", (await widgetHost.count()) > 0);

  await page.goto(`${BASE}/app/bots/${botId}/widget`, { waitUntil: "networkidle" });
  await shoot(page, "widget-customizer-light-desktop.png");
  await page.goto(`${BASE}/app/bots/${botId}/channels`, { waitUntil: "networkidle" });
  await shoot(page, "channels-seen-light-desktop.png");

  const dark = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await context.storageState() });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(`${BASE}/app/inbox`, { waitUntil: "networkidle" });
  await shoot(darkPage, "inbox-dark-mobile.png");
  await darkPage.locator('section[aria-label="Conversations"] li button').first().click();
  await shoot(darkPage, "inbox-transcript-dark-mobile.png");
  await darkPage.goto(`${BASE}/app/bots/${botId}/widget`, { waitUntil: "networkidle" });
  await shoot(darkPage, "widget-customizer-dark-mobile.png");
  await dark.close();
} finally {
  await browser.close();
}
