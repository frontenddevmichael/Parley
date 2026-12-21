import { chromium } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";

const BASE = "http://127.0.0.1:5173";
const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs/qa/T7.2");
const WAV = "/tmp/parley-qa-voice.wav";

const env = Object.fromEntries(
  readFileSync(path.join(ROOT, ".env.local"), "utf8")
    .split("\n")
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim()]),
);

async function shoot(page, name, wait = 1500) {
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
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Use the test account (dev only)" }).click();
  await page.waitForURL("**/app", { timeout: 20000 });
  await page.waitForTimeout(1200);

  const state = await context.storageState();
  const jwt = state.origins
    .flatMap((o) => o.localStorage)
    .find((item) => item.name.startsWith("__convexAuthJWT_"))?.value;
  if (!jwt) throw new Error("No auth token.");
  const client = new ConvexHttpClient(env.VITE_CONVEX_URL);
  client.setAuth(jwt);

  const current = await client.query("workspaces:current", {});
  const bots = await client.query("bots:list", { workspaceId: current.workspace._id });
  const botId = bots[0]._id;
  const bot = await client.query("bots:get", { botId });
  if (!bot.bot.widget.allowedDomains.includes("127.0.0.1")) {
    await client.mutation("bots:updateWidget", {
      botId,
      allowedDomains: [...bot.bot.widget.allowedDomains, "127.0.0.1"],
    });
  }
  if (bot.bot.status !== "live") await client.mutation("bots:setStatus", { botId, status: "live" });

  // Create a real voice note through the widget public flow.
  const sessionRes = await fetch(`${env.VITE_CONVEX_SITE_URL}/widget/session`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ publicKey: bot.bot.publicKey }),
  });
  const session = await sessionRes.json();
  if (!sessionRes.ok || !session.token) throw new Error(`Widget session failed: ${JSON.stringify(session)}`);

  execFileSync("espeak", ["-w", WAV, "Do you deliver to Abuja?"], { stdio: "ignore" });
  const audio = readFileSync(WAV);
  unlinkSync(WAV);
  const upload = await client.mutation("widget:createVoiceUpload", { token: session.token });
  if (!upload.uploadUrl) throw new Error(`Upload URL failed: ${JSON.stringify(upload)}`);
  const uploadRes = await fetch(upload.uploadUrl, {
    method: "POST",
    headers: { "content-type": "audio/wav" },
    body: audio,
  });
  if (!uploadRes.ok) throw new Error(`Voice upload failed (${uploadRes.status})`);
  const { storageId } = await uploadRes.json();
  const sent = await client.action("widget:sendVoice", {
    token: session.token,
    storageId,
    durationMs: 1800,
  });
  console.log("widget sendVoice", JSON.stringify(sent));
  if (!sent.ok) throw new Error(`sendVoice failed: ${JSON.stringify(sent)}`);

  const conversationUrl = `${BASE}/app/inbox/${session.conversationId}`;
  await page.goto(conversationUrl, { waitUntil: "networkidle" });
  await page.locator('audio[aria-label="Voice note"]').first().waitFor({ timeout: 15000 });
  await shoot(page, "inbox-voice-light-desktop.png");
  const saved = await context.storageState();
  await context.close();

  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: saved });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  await darkPage.goto(conversationUrl, { waitUntil: "networkidle" });
  await darkPage.locator('audio[aria-label="Voice note"]').first().waitFor({ timeout: 15000 });
  await shoot(darkPage, "inbox-voice-dark-desktop.png");
  await dark.close();

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: saved });
  await mobile.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mobilePage = await mobile.newPage();
  await mobilePage.goto(conversationUrl, { waitUntil: "networkidle" });
  await mobilePage.locator('audio[aria-label="Voice note"]').first().waitFor({ timeout: 15000 });
  await shoot(mobilePage, "inbox-voice-dark-mobile.png");
  await mobile.close();
} catch (error) {
  console.error("QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
