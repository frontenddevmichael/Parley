import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

// T1.14: drives the review deck with the keyboard, undo, inline edit, drag and bulk confirm.
// Seeds pending facts on an existing QA bot through the Convex CLI, then checks the UI end to end.

const BASE = process.env.QA_BASE ?? "http://127.0.0.1:5173";
const BOT_ID = process.env.QA_BOT_ID ?? "k574hbbwc26dsj0bd3vmt8z2rh8mg0de";
const STORAGE = "qa/storageState.json";
const OUT = path.join(process.cwd(), "docs/qa/T1.14");

const S1 = "QA review: delivery to Lagos costs 2500 naira";
const S2 = "QA review: delivery to Abuja costs 4000 naira";
const S2_EDIT = "QA review: delivery to Abuja costs 4500 naira";
const S3 = "QA review: returns accepted within 7 days";
const S4 = "QA review: same-day dispatch before 2pm";
const S5 = "QA review: store opens at 9am";
const S6 = "QA review: we accept bank transfer";

mkdirSync(OUT, { recursive: true });

function convex(args) {
  return execFileSync("npx", ["convex", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

const bots = JSON.parse(convex(["data", "bots", "--format", "json"]));
const bot = bots.find((row) => row._id === BOT_ID);
if (!bot) throw new Error(`QA bot ${BOT_ID} not found in the dev deployment.`);
const WORKSPACE_ID = bot.workspaceId;

function seed(fact) {
  const args = JSON.stringify({
    botId: BOT_ID,
    workspaceId: WORKSPACE_ID,
    origin: "manual",
    ...fact,
  });
  convex(["run", "facts:insertPending", args]);
}

const shots = [];
async function shoot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file });
  shots.push(name);
  console.log("saved", name);
}

async function waitForStatement(page, text, timeout = 10000) {
  await page.waitForFunction((needle) => document.body.innerText.includes(needle), text, { timeout });
}

async function waitForDeck(page) {
  await page.waitForFunction(
    () => document.querySelector("article") || /Nothing to review|facts reviewed/.test(document.body.innerText),
    undefined,
    { timeout: 15000 },
  );
}

async function statement(page) {
  const p = page.locator("article p").first();
  if (!(await p.count())) return null;
  return (await p.innerText()).trim();
}

async function seedFacts(facts) {
  for (const fact of facts) seed(fact);
}

async function openReview(page) {
  await page.goto(`${BASE}/app/bots/${BOT_ID}/review`, { waitUntil: "domcontentloaded" });
  await waitForDeck(page);
  const width = page.viewportSize()?.width ?? 1280;
  if (width >= 768) {
    // Wait for the desktop sidebar tree so shots are not taken mid-load.
    await page
      .locator('aside a[href^="/app/bots/"]')
      .first()
      .waitFor({ timeout: 8000 })
      .catch(() => {});
  }
  await page.waitForTimeout(600);
}

async function assertCounter(page, label) {
  const text = (await page.locator('header span[aria-live="polite"]').innerText()).trim();
  if (text !== label) throw new Error(`Counter mismatch: expected "${label}", got "${text}"`);
  console.log("counter", text);
}

const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: STORAGE });
  await context.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  // Clear whatever is already in the queue so the flow is deterministic.
  await openReview(page);
  for (let i = 0; i < 25; i++) {
    const before = await statement(page);
    if (before === null) break;
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(450);
    await page.waitForFunction(
      (prev) => {
        const el = document.querySelector("article p");
        return !el || el.textContent.trim() !== prev;
      },
      before,
      { timeout: 8000 },
    );
  }
  if (await statement(page) !== null) throw new Error("Could not empty the review queue before seeding.");

  await seedFacts([
    { category: "pricing", statement: S1, confidence: 0.5, evidence: "Price list: Lagos delivery 2500" },
    { category: "pricing", statement: S2, confidence: 0.95, evidence: "Price list: Abuja delivery 4000" },
    { category: "returns", statement: S3, confidence: 0.95, evidence: "Returns policy: 7 days" },
    { category: "delivery", statement: S4, confidence: 0.95, evidence: "Dispatch note: before 2pm" },
  ]);

  await openReview(page);
  if ((await statement(page)) !== S1) throw new Error(`Lowest-confidence pricing card should be first, got: ${await statement(page)}`);
  await assertCounter(page, "1 of 4");
  await shoot(page, "review-deck-light-desktop.png");

  // → confirms the first card.
  await page.keyboard.press("ArrowRight");
  await waitForStatement(page, S2);
  await assertCounter(page, "2 of 4");

  // ← rejects the second card, then Z restores it.
  await page.keyboard.press("ArrowLeft");
  await waitForStatement(page, S3);
  await assertCounter(page, "3 of 4");
  await page.keyboard.press("z");
  await waitForStatement(page, S2);
  await assertCounter(page, "2 of 4");

  // E opens the inline editor focused on the statement. Esc closes, E opens again.
  await page.keyboard.press("e");
  await page.getByLabel("Edit statement").waitFor({ timeout: 5000 });
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return el ? `${el.tagName}:${el.getAttribute("aria-label") ?? ""}` : "";
  });
  if (focused !== "TEXTAREA:Edit statement") throw new Error(`Editor should focus the textarea, got ${focused}`);
  await page.getByLabel("Edit statement").fill(S2_EDIT);
  await shoot(page, "review-edit-light-desktop.png");
  await page.getByRole("button", { name: "Save fact" }).click();
  await waitForStatement(page, S3);
  await assertCounter(page, "3 of 4");

  // Drag the card to the right past 90px to confirm.
  const box = await page.locator("article").first().boundingBox();
  if (!box) throw new Error("No card box to drag.");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, y, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2 + 160, y, { steps: 4 });
  await page.mouse.up();
  await waitForStatement(page, S4);
  await assertCounter(page, "4 of 4");

  // Bulk confirm finishes the remaining high-confidence card.
  await page.getByRole("button", { name: "Confirm high confidence" }).click();
  await page.getByRole("heading", { name: "4 facts reviewed" }).waitFor({ timeout: 10000 });
  const links = await page.locator("a").evaluateAll((els) => els.map((a) => a.getAttribute("href")));
  for (const href of [`/app/bots/${BOT_ID}/sandbox`, `/app/bots/${BOT_ID}/knowledge`]) {
    if (!links.includes(href)) throw new Error(`Finished state should link to ${href}`);
  }
  await shoot(page, "review-done-light-desktop.png");
  console.log("finished state ok:", await page.getByRole("heading").first().innerText());

  // Dark desktop with a fresh pair of cards.
  await seedFacts([
    { category: "hours", statement: S5, confidence: 0.5, evidence: "Sign on the door: 9am" },
    { category: "payments", statement: S6, confidence: 0.95, evidence: "Checkout page: bank transfer" },
  ]);
  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: STORAGE });
  await dark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const darkPage = await dark.newPage();
  darkPage.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await openReview(darkPage);
  if ((await statement(darkPage)) !== S5) throw new Error(`Expected seeded hours card in dark mode, got: ${await statement(darkPage)}`);
  await assertCounter(darkPage, "1 of 2");
  await shoot(darkPage, "review-deck-dark-desktop.png");
  await dark.close();

  // Mobile 390 light: same cards.
  const mobileLight = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: STORAGE });
  await mobileLight.addInitScript(() => localStorage.setItem("parley.theme", "light"));
  const mlPage = await mobileLight.newPage();
  mlPage.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await openReview(mlPage);
  await waitForStatement(mlPage, S5);
  await shoot(mlPage, "review-deck-light-mobile.png");
  const overflowLight = await mlPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflowLight > 0) throw new Error(`390px light overflow: ${overflowLight}px`);
  await mobileLight.close();

  // Mobile 390 dark: drag left to reject, then Confirm button finishes.
  const mobileDark = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: STORAGE });
  await mobileDark.addInitScript(() => localStorage.setItem("parley.theme", "dark"));
  const mdPage = await mobileDark.newPage();
  mdPage.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await openReview(mdPage);
  await waitForStatement(mdPage, S5);
  const mbox = await mdPage.locator("article").first().boundingBox();
  if (!mbox) throw new Error("No mobile card box to drag.");
  const my = mbox.y + mbox.height / 2;
  await mdPage.mouse.move(mbox.x + mbox.width / 2, my);
  await mdPage.mouse.down();
  await mdPage.mouse.move(mbox.x + mbox.width / 2 - 60, my, { steps: 4 });
  await mdPage.mouse.move(mbox.x + mbox.width / 2 - 160, my, { steps: 4 });
  await mdPage.mouse.up();
  await waitForStatement(mdPage, S6);
  await assertCounter(mdPage, "2 of 2");
  await shoot(mdPage, "review-deck-dark-mobile.png");
  await mdPage.getByRole("button", { name: "Confirm", exact: true }).click();
  await mdPage.getByRole("heading", { name: /2 facts reviewed/ }).waitFor({ timeout: 10000 });
  await shoot(mdPage, "review-done-dark-mobile.png");
  const overflowDark = await mdPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflowDark > 0) throw new Error(`390px dark overflow: ${overflowDark}px`);
  await mobileDark.close();

  console.log("shots:", shots.join(", "));
  if (errors.length) {
    console.log("console errors:", errors.slice(0, 8));
    throw new Error(`${errors.length} console/page errors`);
  }
  console.log("T1.14 review deck check passed.");
} catch (error) {
  console.error("review deck QA failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
