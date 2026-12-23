import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

// T1.15 + T1.17 browser checks against the QA bot on the dev deployment:
// 1. two contradicting facts seeded through the CLI produce a conflict; resolve it with "Use this one".
// 2. a new pending fact makes the sidebar Review count rise in realtime; confirming it drops it again.

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5173";
const BOT_ID = process.env.QA_BOT_ID ?? "k574hbbwc26dsj0bd3vmt8z2rh8mg0de";
const OUT = path.join(process.cwd(), "docs/qa/T1.15");
mkdirSync(OUT, { recursive: true });

const KEEP = "QA conflict: standard delivery to Lagos costs 2500 naira";
const DROP = "QA conflict: standard delivery to Lagos costs 5000 naira";
const NEW_FACT = "QA sidebar: we reply to messages within one hour";

function convex(args) {
  return execFileSync("npx", ["convex", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

function parseId(out) {
  try {
    const parsed = JSON.parse(out);
    if (typeof parsed === "string") return parsed;
    return parsed?._id ?? parsed?.value ?? out;
  } catch {
    const match = out.match(/"([^"]+)"/);
    return match ? match[1] : out;
  }
}

const bots = JSON.parse(convex(["data", "bots", "--format", "json"]));
const bot = bots.find((row) => row._id === BOT_ID);
if (!bot) throw new Error(`QA bot ${BOT_ID} not found in the dev deployment.`);
const WORKSPACE_ID = bot.workspaceId;

function seedFact(statement, category) {
  const args = JSON.stringify({
    botId: BOT_ID,
    workspaceId: WORKSPACE_ID,
    origin: "manual",
    category,
    statement,
    confidence: 0.6,
  });
  return parseId(convex(["run", "facts:insertPending", args]));
}

async function reviewCount(page) {
  const link = page.locator('aside a[href$="/review"]').first();
  await link.waitFor({ timeout: 8000 });
  const text = (await link.innerText()).replace(/\s+/g, " ").trim();
  const match = text.match(/\b(\d+)\b/);
  return match ? Number(match[1]) : 0;
}

async function waitForCount(page, expected, label) {
  const deadline = Date.now() + 10000;
  let last = -1;
  while (Date.now() < deadline) {
    last = await reviewCount(page);
    if (last === expected) {
      console.log(`${label}: sidebar Review count = ${last}`);
      return;
    }
    await page.waitForTimeout(200);
  }
  throw new Error(`${label}: expected sidebar Review count ${expected}, got ${last}`);
}

const factA = seedFact(KEEP, "delivery");
const factB = seedFact(DROP, "delivery");
convex(["run", "conflicts:createDetect", JSON.stringify({ botId: BOT_ID, factAId: factA, factBId: factB })]);
console.log("seeded conflict", factA, factB);

const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: "qa/storageState.json",
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem("parley.theme")) localStorage.setItem("parley.theme", "light");
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  const conflictsUrl = `${BASE}/app/bots/${BOT_ID}/knowledge/g/conflicts`;
  await page.goto(conflictsUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction((text) => document.body.innerText.includes(text), KEEP, { timeout: 15000 });
  await page.waitForFunction((text) => document.body.innerText.includes(text), DROP, { timeout: 15000 });
  const before = await reviewCount(page);
  if (before < 1) throw new Error(`Expected a Review count of at least 1 with an open conflict, got ${before}`);
  console.log("conflict visible; sidebar Review count =", before);
  await page.screenshot({ path: path.join(OUT, "conflict-light-desktop.png") });

  // 390px dark check: both facts stack and nothing overflows sideways.
  await page.evaluate(() => localStorage.setItem("parley.theme", "dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction((text) => document.body.innerText.includes(text), DROP, { timeout: 15000 });
  await page.waitForTimeout(700);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) throw new Error(`390px horizontal overflow: ${overflow}px`);
  console.log("390px dark overflow =", overflow);
  await page.screenshot({ path: path.join(OUT, "conflict-dark-mobile.png") });

  // Back to desktop light, then keep the first fact.
  await page.evaluate(() => localStorage.setItem("parley.theme", "light"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction((text) => document.body.innerText.includes(text), KEEP, { timeout: 15000 });
  const keepCard = page.locator("p", { hasText: KEEP }).first().locator("xpath=..");
  await keepCard.getByRole("button", { name: "Use this one" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("No open conflicts"), undefined, { timeout: 10000 });
  const afterConflict = await reviewCount(page);
  if (afterConflict !== before - 1) {
    throw new Error(`Expected Review count ${before - 1} after resolving, got ${afterConflict}`);
  }
  console.log("conflict resolved; sidebar Review count =", afterConflict);
  await page.screenshot({ path: path.join(OUT, "conflict-resolved-light-desktop.png") });

  const facts = JSON.parse(convex(["data", "facts", "--format", "json"]));
  const kept = facts.find((f) => f.statement === KEEP);
  const dropped = facts.find((f) => f.statement === DROP);
  if (kept?.status !== "confirmed") throw new Error(`Kept fact status: ${kept?.status}`);
  if (dropped?.status !== "rejected") throw new Error(`Dropped fact status: ${dropped?.status}`);
  console.log("DB statuses: kept =", kept.status, ", dropped =", dropped.status);

  // T1.17: a new pending fact raises the sidebar count in realtime without a reload.
  seedFact(NEW_FACT, "contact");
  await waitForCount(page, afterConflict + 1, "after seeding a pending fact");

  await page.goto(`${BASE}/app/bots/${BOT_ID}/review`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelector("article") || /Nothing to review|facts reviewed/.test(document.body.innerText),
    undefined,
    { timeout: 15000 },
  );
  // Clear any older pending facts first so the newest fact is the one we confirm.
  for (let i = 0; i < 25; i++) {
    const current = await page.locator("article p").first().innerText().catch(() => null);
    if (!current) break;
    if (current.trim() === NEW_FACT) break;
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(600);
  const countBefore = await reviewCount(page);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    (text) => !document.body.innerText.includes(text) || /facts reviewed/.test(document.body.innerText),
    NEW_FACT,
    { timeout: 10000 },
  );
  await waitForCount(page, countBefore - 1, "after confirming the fact");
  const finalFact = JSON.parse(convex(["data", "facts", "--format", "json"])).find((f) => f.statement === NEW_FACT);
  if (finalFact?.status !== "confirmed") throw new Error(`New fact status: ${finalFact?.status}`);
  console.log("confirmed fact status =", finalFact.status);
} finally {
  await browser.close();
}

if (errors.length) {
  console.error("console/page errors:", errors.slice(0, 5));
  process.exitCode = 1;
} else {
  console.log("no console or page errors");
}
