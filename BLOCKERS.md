# BLOCKERS.md

Things only the human can resolve, or tasks that failed verification three times. The agent adds entries and re-checks this file at the start of every loop. The human marks `[x]` when resolved.

Format:
`- [ ] B<n> <what is needed or what failed>. Needed for: <task IDs>. Human steps: <exact steps>. Notes: <what the agent already tried>.`

## Expected from the start (agent: leave unchecked until the human confirms)
- [ ] B1 Google OAuth client ID and secret (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`) in the Convex dev deployment. Needed for: T0.3. Human steps: create an OAuth client in Google Cloud Console, add the Convex site URL callback, set both variables with `npx convex env set`.
- [ ] B2 Resend API key (`AUTH_RESEND_KEY`, `RESEND_API_KEY`) and a verified sending domain (`NOTIFY_FROM_EMAIL`, `SITE_URL`). Needed for: T0.3, T3.10 handoff email, T4.4 digest.
- [ ] B3 AI keys. Needed for: T1.5 onward, live Phase 1/2 verification. Notes: OpenRouter key is set on dev (`OPENROUTER_API_KEY`); chat models work with `nvidia/nemotron-3.5-lightning:free`. The free embedding model is down at the provider, so live embeddings wait on OpenRouter credits or a separate embeddings key.
- [ ] B4 `ENCRYPTION_KEY` (32 random bytes, base64). Needed for: T0.5. Notes: set on the dev deployment on 2026-12-21 by the agent at the user's request (value not shown). Human can confirm and mark `[x]`.
- [ ] B5 Meta developer app, WhatsApp Business account, app review. Needed for: T5.1 to T5.3, T7.1. Start early; approval takes weeks.
- [ ] B6 Paystack test keys (and live keys later) and plan codes. Needed for: T5.5, T6.1.
- [x] B7 Test email for QA (`QA_TEST_EMAIL`) and `ALLOW_TEST_LOGIN=true` set on the **dev** deployment only. Needed for: T0.12.

## Active blockers
- [x] B8 Missing specifications: `docs/01` through `docs/07`, `docs/reference/`, and `.opencode/command/` are not in the repo. Needed for: all tasks (T0.4 onward depend on the schema, design system, and screens). Human steps: add the `docs/` folder and `.opencode/command/` to `/home/omale/Documents/parley` (or give their path). Notes: only `AGENTS.md`, `08-autonomy-protocol.md`, `TASKS.md`, `PROGRESS.md`, `BLOCKERS.md`, and the command prompt files exist.
- [x] B9 Convex is not initialized in this repo. Needed for: T0.2 onward. Human steps: run `npx convex dev` in `/home/omale/Documents/parley` and log in (a Convex CLI login already exists in `~/.convex/config.json`). Notes: `convex/` folder and `.env.local` do not exist yet.
