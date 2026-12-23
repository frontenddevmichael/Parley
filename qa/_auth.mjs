import { readFileSync } from "node:fs";
import path from "node:path";

/** Path to the saved Clerk QA session (written by qa/clerk-login.mjs, kept in qa/storageState.json). */
export function qaStorageState() {
  return process.env.QA_STORAGE_STATE ?? path.join(process.cwd(), "qa/storageState.json");
}

/**
 * Signs the page in as the QA Clerk user. Adds the saved session cookies and
 * opens /app. With no saved session it signs in through the real /login form
 * using QA_CLERK_PASSWORD.
 */
export async function clerkSignIn(page, options = {}) {
  const base = options.base ?? "http://127.0.0.1:5173";
  const email = options.email ?? process.env.QA_EMAIL ?? "parley.qa+clerk_test@example.com";

  let state = null;
  try {
    state = JSON.parse(readFileSync(qaStorageState(), "utf8"));
  } catch {
    state = null;
  }

  if (state?.cookies?.length) {
    await page.context().addCookies(state.cookies);
    await page.goto(`${base}/app`, { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/app**", { timeout: 30000 });
    return;
  }

  const password = process.env.QA_CLERK_PASSWORD;
  if (!password) {
    throw new Error(
      "No QA session file. Run qa/clerk-login.mjs to save one, or set QA_CLERK_PASSWORD.",
    );
  }
  const identifier = page.locator('input[name="identifier"], input[type="email"]').first();
  await identifier.waitFor({ timeout: 20000 });
  await identifier.fill(email);
  const cont = () => page.getByRole("button", { name: "Continue", exact: true });
  await cont().click();
  const pw = page.locator('input[name="password"]');
  await pw.waitFor({ timeout: 15000 });
  await pw.fill(password);
  await cont().click();

  // New-device trust and the email-code fallback both land on a 6-digit code.
  // Clerk test emails always accept 424242.
  const otp = page.locator('input[name="code"], input[inputmode="numeric"], .cl-otpCodeFieldInput');
  await otp.first().waitFor({ timeout: 8000 }).catch(() => {});
  for (let attempt = 0; attempt < 3; attempt++) {
    const count = await otp.count();
    if (!count) break;
    if (count >= 6) {
      for (let i = 0; i < 6; i++) await otp.nth(i).fill("424242"[i]);
    } else {
      await otp.first().fill("424242");
    }
    if (await cont().count()) await cont().click().catch(() => {});
    await page.waitForTimeout(2500);
    if (!page.url().includes("client-trust")) break;
  }
  await page.waitForURL("**/app**", { timeout: 40000 });
}
