# BLOCKERS.md

Things only the human can resolve, or tasks that failed verification three times. The agent adds entries and re-checks this file at the start of every loop. The human marks `[x]` when resolved.

Format:
`- [ ] B<n> <what is needed or what failed>. Needed for: <task IDs>. Human steps: <exact steps>. Notes: <what the agent already tried>.`

## Expected from the start (agent: leave unchecked until the human confirms)
- [ ] B1 Google OAuth client ID and secret (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) in the Convex dev deployment. Needed for: T0.3. Notes: the agent set both on the dev deployment on 2026-12-21 from the user's Google client JSON (values not shown). Human steps: add `https://frugal-mole-772.convex.site/api/auth/callback/google` as an authorized redirect URI in Google Cloud Console, then confirm Google sign-in and mark `[x]`.
- [ ] B2 Resend API key (`AUTH_RESEND_KEY`, `RESEND_API_KEY`) and a verified sending domain (`NOTIFY_FROM_EMAIL`, `SITE_URL`). Needed for: T0.3, T3.10 handoff email, T4.4 digest.
- [ ] B3 AI keys. Needed for: T1.5 onward, live Phase 1/2 verification. Notes: chat works on OpenRouter (`nvidia/nemotron-3.5-lightning:free`); embeddings work on Google Gemini free tier (`gemini-embedding-2`, 1536 dims, live test passed 2026-12-21). Dev env fixed on 2026-12-23 after the old tunnel died: `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`, `EXTRACT_MODEL=nvidia/nemotron-3.5-super-vl:free`. Free limits: 50 requests/day (hit 2026-12-23); Nvidia vision provider returned 503. Human can confirm the keys and add credits (or mark `[x]`).
- [ ] B4 `ENCRYPTION_KEY` (32 random bytes, base64). Needed for: T0.5. Notes: set on the dev deployment on 2026-12-21 by the agent at the user's request (value not shown). Human can confirm and mark `[x]`.
- [ ] B5 Meta developer app, WhatsApp Business account, app review. Needed for: T5.1 to T5.3, T7.1. Notes: `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN` are set on the dev deployment (2026-12-21, values not shown). Webhook GET verification for `/webhooks/whatsapp` and `/webhooks/instagram` returned the challenge live. Still missing: `META_APP_CONFIG_ID` (WhatsApp Embedded Signup configuration ID; `META_IG_CONFIG_ID` optional fallback) and Meta app review/WhatsApp Business account setup. No long-lived Meta access token is stored in env; connect exchanges the Embedded Signup code server-side and stores the business token encrypted.
- [ ] B6 Paystack test keys (and live keys later) and plan codes. Needed for: T5.5, T6.1.
- [x] B7 Test email for QA (`QA_TEST_EMAIL`) and `ALLOW_TEST_LOGIN=true` set on the **dev** deployment only. Needed for: T0.12.

## Active blockers
- [x] B8 Missing specifications: `docs/01` through `docs/07`, `docs/reference/`, and `.opencode/command/` are not in the repo. Needed for: all tasks (T0.4 onward depend on the schema, design system, and screens). Human steps: add the `docs/` folder and `.opencode/command/` to `/home/omale/Documents/parley` (or give their path). Notes: only `AGENTS.md`, `08-autonomy-protocol.md`, `TASKS.md`, `PROGRESS.md`, `BLOCKERS.md`, and the command prompt files exist.
- [x] B9 Convex is not initialized in this repo. Needed for: T0.2 onward. Human steps: run `npx convex dev` in `/home/omale/Documents/parley` and log in (a Convex CLI login already exists in `~/.convex/config.json`). Notes: `convex/` folder and `.env.local` do not exist yet.
