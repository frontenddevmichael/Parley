import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const BASE = "http://127.0.0.1:5173";
const EMAIL = process.env.QA_EMAIL ?? "parley.qa+clerk_test@example.com";
const PASSWORD = process.env.QA_CLERK_PASSWORD;
if (!PASSWORD) throw new Error("Set QA_CLERK_PASSWORD (see /tmp/opencode/parley-clerk-qa.txt).");

const OUT = "docs/qa/clerk";
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    if (!localStorage.getItem("parley.theme")) localStorage.setItem("parley.theme", "light");
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });

  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });

  const identifier = page.locator('input[name="identifier"], input[type="email"]').first();
  await identifier.waitFor({ timeout: 20000 });
  await page.screenshot({ path: `${OUT}/01-login.png` });
  await identifier.fill(EMAIL);
  const primaryContinue = () => page.getByRole("button", { name: "Continue", exact: true });
  await primaryContinue().click();
  await page
    .waitForSelector('input[name="password"], input[name="code"], input[inputmode="numeric"]', { timeout: 15000 })
    .catch(() => {});

  const password = page.locator('input[name="password"]');
  if (await password.count()) {
    await password.fill(PASSWORD);
    await primaryContinue().click();
  } else {
    const alt = page.getByRole("button", { name: /email code|use another method/i }).first();
    if (await alt.count()) await alt.click();
    const codeOption = page.getByText(/email code|send code/i).first();
    if (await codeOption.count()) await codeOption.click();
  }

  // New-device trust and the email-code fallback both land on a 6-digit code.
  // Clerk test emails always accept 424242.
  const otp = 'input[name="code"], input[inputmode="numeric"], input.cl-otpCodeFieldInput';
  await page.locator(otp).first().waitFor({ timeout: 15000 }).catch(() => {});
  for (let attempt = 0; attempt < 3; attempt++) {
    const inputs = page.locator(otp);
    const count = await inputs.count();
    if (!count) break;
    const digits = "424242";
    if (count >= 6) {
      for (let i = 0; i < 6; i++) await inputs.nth(i).fill(digits[i]);
    } else {
      await inputs.first().fill(digits);
    }
    const cont = page.getByRole("button", { name: "Continue", exact: true });
    if (await cont.count()) await cont.click().catch(() => {});
    await page.waitForTimeout(3000);
    console.log(`code attempt ${attempt + 1}: ${page.url()}`);
    if (!page.url().includes("client-trust")) break;
  }

  console.log(
    await page.evaluate(() =>
      [...document.querySelectorAll("input, button")]
        .map(
          (el) =>
            `${el.tagName} name=${el.getAttribute("name")} id=${el.id} type=${el.getAttribute("type")} inputmode=${el.getAttribute("inputmode")} aria=${el.getAttribute("aria-label")} text=${(el.textContent ?? "").slice(0, 30)}`,
        )
        .join("\n"),
    ),
  );
  await page.waitForURL("**/app**", { timeout: 40000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/02-app.png`, fullPage: true });
  console.log("signed in:", page.url());
  const body = await page.locator("body").innerText();
  console.log("overview contains 'Waiting on you':", body.includes("Waiting on you"));

  await page.getByRole("button", { name: "Ask Parley" }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/04-ask-dock.png` });
  console.log("ask dock visible:", await page.getByRole("dialog", { name: "Ask Parley" }).isVisible());

  await page.goto(`${BASE}/app/profile`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/03-profile.png`, fullPage: true });
  console.log("profile url:", page.url());
  await page.waitForTimeout(4000);
  console.log(
    "sidebar profile card:",
    JSON.stringify(
      await page.evaluate(() =>
        [...document.querySelectorAll('a[href="/app/profile"]')].map((a) => ({
          text: a.innerText,
          visible: a.offsetParent !== null,
          cls: a.className.slice(0, 60),
        })),
      ),
    ),
  );

  await page.evaluate(() => localStorage.setItem("parley.theme", "dark"));
  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Ask Parley" }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/05-ask-dock-dark.png` });

  await page.goto(`${BASE}/app/profile`, { waitUntil: "domcontentloaded" });
  await page.locator("aside").first().waitFor({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/10-profile-dark.png` });

  await page.evaluate(() => localStorage.setItem("parley.theme", "light"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: "Ask" }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/06-ask-dock-mobile.png` });

  await page.setViewportSize({ width: 1440, height: 900 });
  // Bot timeline: reuse the existing bot, creating one through onboarding only when none exists.
  await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  if ((await page.locator('aside a[href^="/app/bots/"]').count()) === 0) {
    await page.goto(`${BASE}/onboarding`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1800);
    await page.getByPlaceholder("Maison Ola").fill("Parley QA Bot");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Just ask me questions/ }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "Create bot" }).click();
    await page.waitForTimeout(3500);
    await page.goto(`${BASE}/app`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
  }
  const botHref = await page.locator('aside a[href^="/app/bots/"]').first().getAttribute("href");
  await page.goto(`${BASE}${botHref}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/07-bot-timeline.png` });
  console.log("bot timeline:", page.url());

  // Mid-motion: capture the route blur-fade shortly after navigating.
  await page.getByRole("link", { name: /Inbox/ }).first().click();
  await page.waitForTimeout(120);
  await page.screenshot({ path: `${OUT}/08-motion-mid.png` });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/09-motion-final.png` });

  // Ledger opens as a dialog from the notifications popover.
  await page.getByRole("button", { name: /Notifications/ }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "View all activity" }).click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/11-ledger-dialog.png` });
  console.log("ledger dialog visible:", await page.getByRole("dialog", { name: "Activity ledger" }).isVisible());
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  if (errors.length) console.log("console errors:", errors.slice(0, 5));
} catch (error) {
  const page = (await browser.contexts()[0]?.pages())?.[0];
  if (page) {
    await page.screenshot({ path: `${OUT}/99-failure.png`, fullPage: true }).catch(() => {});
    console.log("visible text:", (await page.locator("body").innerText().catch(() => "")).slice(0, 600));
  }
  console.error("clerk login failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
