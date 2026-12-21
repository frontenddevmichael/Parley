# PROGRESS.md

The agent's memory. Keep "Current state" under 60 lines; archive older entries to `docs/progress-archive.md`.

## Current state
- Phase: 6 (billing, team, agency). G5 approved (human replied "proceed").
- Phase: 7 (Instagram, voice, languages, templates, marketing). G6 approved (human replied "proceed").
- Last completed task: T7.1 Instagram DMs.
- Working on: T7.2 Voice notes.
- Dev Convex deployment: `dev:frugal-mole-772` (`https://frugal-mole-772.convex.cloud`), project `michael-omale/parley`
- Seeded: 3 plans (`free`, `starter`, `growth`), 6 templates; seed is idempotent (inserted 9 → 0)
- Build: Vite + React + TS strict, Tailwind v4, React Router, Motion, Nivo, Convex + Convex Auth, convex-test + vitest, Playwright
- Google SSO is deferred by the user; email-code auth waits on Resend keys
- `ENCRYPTION_KEY` is set on dev (generated 2026-12-21, value not recorded). Chat works on OpenRouter with `nvidia/nemotron-3.5-lightning:free`; embeddings work on Google Gemini free tier (`EMBEDDINGS_MODEL=gemini-embedding-2`, `EMBEDDINGS_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/`). Live `embed()` test passed: 2 vectors, 1536 dims, similarity 0.7511
- Known issues: AI keys (B3) are missing on dev, so widget answers escalate plainly instead of answering from facts; extraction, embeddings, and interview extraction are also off. Resend keys (B2) are missing, so handoff email reports Not configured. PDF/DOCX/image reading is not connected. URL reading is a basic fetch + HTML strip. Two QA bots share the name Maison Ola in dev. WhatsApp connection/sending and Paystack keys (B5/B6) are missing, so Phase 5 live checks are pending.

### T7.1 Instagram DMs (2026-12-21)
- `convex/lib/instagram.ts`: `parseInboundInstagramMessages` (supports both `entry[].messaging[]` and `entry[].changes[]` field `messages`, skips echoes and other fields, maps attachments to plain text, dedupes by message id) and `instagramErrorMessage` (24-hour window via code 10/subcode 2534022, token errors, unavailable user, generic detail).
- `convex/channels/instagramApi.ts`: `exchangeInstagramCode` (Facebook Login code exchange), `fetchInstagramAccount` (`/me/accounts?fields=instagram_business_account{id,username}`), `buildInstagramTextPayload`, `sendInstagramMessage` (POST `/{igAccountId}/messages` with bearer token).
- `convex/channels/instagramInternal.ts`: `ingestMessage` (dedupe by `channelMessageId`, bot lookup via `channels.by_external` kind instagram, conversation create/reuse by sender id, paused handoff with unread count, schedules `answer.respond`), `logWebhookEvent`, `prepareConnect`, `markConnectPending`, `recordConnectError`, `finalizeConnect` (encrypted token in `channelSecrets`, `channel.connected` activity), `getSendContext`, `recordOutbound`, `getDeliveryContext`, `markDelivered`, `recordDeliveryFailure`, `queueReply`, `deliverMessage` (window check, decrypt token, send, mark or record failure).
- `convex/channels/instagram.ts`: `overview` query (viewer authz, channel state, last activity, missing config names, non-secret app/config IDs), `connect` action (editor authz, missing-config error, code exchange + account discovery, error state on failure), `disconnect` mutation (editor authz, clears secrets, logs activity), `sendMessage` action (editor authz, 1000-char limit, 24-hour window check before Meta call, stores owner message).
- `convex/http.ts`: `GET/POST /webhooks/instagram` with verify-token challenge and `X-Hub-Signature-256` check using `META_APP_SECRET`; logs and ingests parsed DMs.
- Integration: `conversations.get` returns an `instagram` window object alongside `whatsapp`; `conversations.ownerReply` enforces Instagram connection/window and schedules delivery; `answer.respond` queues Instagram delivery for bot answers. Inbox shows Instagram connection and window-closed notices (no template form on Instagram). Channels screen Instagram card now mirrors WhatsApp states (Not configured, Not connected, Pending approval, Connected with handle, Error with fix hint) with Connect/Reconnect via Facebook login and Disconnect; viewer read-only note. `.env.example` adds optional `META_IG_CONFIG_ID` (falls back to `META_APP_CONFIG_ID`).
- Verify: `npx convex dev --once` → Convex functions ready (10.06s); `npm run check` → 17 files, 173 tests passed, 0 errors; `npm run build` passed; `node qa/instagram-shots.mjs` saved and viewed `docs/qa/T7.1/channels-instagram-light-desktop.png`, `channels-instagram-dark-desktop.png`, `channels-instagram-dark-mobile.png` (real Not configured state with missing env names). New tests (13) in `tests/instagram.test.ts`: parser formats/echo/attachment, error mapping, ingest/dedupe/reuse/pause/unknown account, send in window + body/url, window refusal before Meta call + authz/disconnected, ownerReply window + `conversations.get.instagram`, deliverMessage success/failure transcript, overview config/authz, connect not configured/success/reconnect/failure/authz, disconnect + ingest stop. Not done: live Meta Instagram connect/webhook/send (B5). Inbox Instagram window notice not viewed in a browser.

### T6.7 Public report page (2026-12-21)
- `convex/agency.ts`: `clientReport` public query by `token`. Returns `null` for empty/unknown tokens, expired links and missing workspaces. Valid links return only `businessName`, `branding` (`name`, `accent`, `logoUrl`), `period` (`days`, `from`, `to`; last 30 days), `stats` (`conversations`, `resolvedByBot`, `handedOff`, `resolutionRate`) and `topQuestions` (top 5 `{ question, count }`). Never returns workspace/bot ids, members, leads, tokens, visitor details or message transcripts. Sandbox conversations are excluded. A bot-scoped link counts only that bot. Branding uses the client workspace's branding, falling back to the agency workspace's branding.
- `src/features/report/Report.tsx` + route `/r/:token` outside AppShell: standalone read-only page with brand header (logo or initial), period label, four stat cards, top questions list (or "No customer questions in this period.") and "Prepared by" footer. Invalid/expired tokens show "This report link is not valid" in a plain centered card. Works signed out with no app chrome.
- Verify: `npx convex dev --once` → Convex functions ready (9.36s); `npm run check` → 16 files, 160 tests passed, 0 errors; `npm run build` passed; `node qa/report-shots.mjs` created a real link from the Clients grid (64-char token) and saved `docs/qa/T6.7/report-light-desktop.png`, `report-dark-desktop.png`, `report-dark-mobile.png`, `report-invalid-light-desktop.png`; all four viewed (public signed-out report renders in both themes and 390px; invalid token state plain and clear). New tests (4) in `tests/report.test.ts`: invalid/expired/empty tokens return null, strict safe-field keys and no ID/visitor/transcript leakage, resolved vs handed-off with sandbox exclusion and top-question grouping, bot scoping and agency branding fallback. Note: QA client workspace has 0 conversations, so the shots show the real empty state; populated stats/top questions are covered by tests only.

### T6.6 White-label branding and share links (2026-12-21)
- `convex/agency.ts`: `brandingSettings` query (viewer read; `whiteLabelAllowed` true when the workspace plan or its agency workspace plan allows `whiteLabel`; returns name/accent/customDomain/logoUrl), `generateBrandingLogoUploadUrl` (admin + plan gate), `setBranding` (admin/owner + plan gate; validates name, `#RRGGBB` accent, hostname custom domain; stores Convex `logoStorageId`; deletes replaced/removed logos; logs `branding.updated`), `createShareLink` (admin/owner; 64-char random hex token; optional `botId` must belong to the workspace; optional `expiresInDays` 1–365; stores `shareLinks` row `kind: "client_report"`; logs `report.share_link_created`).
- `convex/widget.ts`: `history` config now returns `branding` (`name`, `accent`, `logoUrl`, `customDomain`) or `null`. `widget/src/main.ts`: branding accent overrides the widget accent; footer shows the brand name when set, otherwise "Powered by Parley". Rebuilt widget bundle (76.90 kB).
- `convex/workspaces.ts`: `exportData` query (admin/owner; returns workspace details, bots with facts, members, counts) and `requestDeletion` mutation (owner only; requires typing the workspace name; writes a `workspace.deletion_requested` system event and activity row; does not delete data).
- `src/features/settings/Settings.tsx` + route `/app/settings`: Workspace (name, timezone, average order value in Naira), Appearance (system/light/dark theme saved to profile), Notifications (email/in-app/WhatsApp toggles and WhatsApp number), white-label section (fields when plan allows, locked "Growth plan" state with Billing link otherwise; logo upload/remove), Data (JSON export download, owner deletion request with name confirmation). Sidebar (Analyze), breadcrumb, palette and mobile More sheet include Settings.
- `src/features/clients/Clients.tsx`: "Share report" button per client opens inline link panel with expiry select (Never/7/30/90 days), creates a real `/r/:token` link, shows expiry date and Copy link. Admin/owner only.
- Verify: `npx convex dev --once` → Convex functions ready (8.94s); `npm run check` → 15 files, 156 tests passed, 0 errors; `npm run build` passed; `npm run build:widget` passed; `node qa/branding-shots.mjs` saved and viewed `docs/qa/T6.6/settings-light-desktop.png`, `settings-dark-desktop.png`, `settings-dark-mobile.png`, `clients-share-light-desktop.png` (real Settings form, locked Growth plan note, share panel with real token and expiry). New tests (4) in `tests/agencyBranding.test.ts`: setBranding authz/plan gate/validation/logo removal/agency inheritance, widget config branding + null fallback, share link token/scoping/expiry, export + deletion request boundaries. Not done: white-label unlocked fields not viewed in a browser (dev workspace is on Free); live report page arrives in T6.7.

### T6.4 Team and invites (2026-12-20)
- `convex/team.ts`: `members` query (members, pending invites with expiry flag, seats used/limit/pending; viewer read, outsider denied), `invite` mutation (owner/admin only; admin cannot invite admins; no owner invites; email validation; duplicate member check; re-invite reuses the pending row with a fresh 64-char token; counts pending invites toward the `members` limit; logs activity; schedules `handoffEmail.sendInviteEmail` when Resend keys exist, returns `emailConfigured`), `revokeInvite`, `setRole` (owner protected; admin can only change editors/viewers and cannot promote to admin; activity log), `removeMember` (owner protected, self-removal refused, admin cannot remove admin; clears the removed user's default workspace; activity log), `inviteByToken` (signed-in preview with expiry/accepted/email-match flags), `acceptInvite` (token, expiry, email match, member cap, idempotent for existing members, sets profile default workspace, activity log).
- `convex/handoffEmail.ts`: internal action `sendInviteEmail` (Resend, invite link `${SITE_URL}/invite/:token`, HTML escaping, `Email is not configured.` fallback) + `handoffEmailInternal.inviteDetails`.
- `src/features/team/Team.tsx` + route `/app/team`: invite form (email + role), member rows with role select and Remove (locked for owner/self/non-admin), pending invites with Expires/Expired chip and Revoke, seat counter; after invite shows sent message or the copyable link when email is not configured; viewer/editor see a read-only note. `src/features/team/AcceptInvite.tsx` + route `/invite/:token`: signed-out prompt, invite details, email mismatch/expired/accepted states, Join button.
- Sidebar (Analyze group), breadcrumb, command palette and mobile More sheet include Team.
- Verify: `npx convex dev --once` ready; `npm run check` → 13 files, 149 tests passed, 0 errors; `npm run build` passed; `node qa/team-shots.mjs` saved and viewed `docs/qa/T6.4/team-light-desktop.png`, `team-dark-desktop.png`, `team-dark-mobile.png` (invite card, member row with Owner chip, pending invites empty state, active sidebar entry). New tests (7) in `tests/team.test.ts`: members/authz, invite rules + pending reuse + invite member limit, pending-invite seat counting and expiry, accept flow + expiry + cap + existing member, setRole/removeMember boundaries, revoke + default workspace cleanup, invite email fetch mock + escaping + Not configured + provider failure. Not done: live invite email (B2 Resend keys).

### T6.5 Agency clients and workspace switcher (2026-12-20)
- `convex/agencyInternal.ts`: `summarizeClient` real-data helper (bots, live bots, conversations this month from the `usage` row, open unanswered count) and health rule: no live bot → Needs setup; live bot plus open unanswered → Needs attention; otherwise Healthy.
- `convex/agency.ts`: `clients` query (viewer read; returns `isAgency: false` for business workspaces; agency grid rows sorted by name) and `createClient` mutation (agency workspace only, admin/owner; creates client workspace with `agencyId`, owner membership for caller, free subscription, usage row, optional first draft bot with a generated public key, activity rows in both workspaces).
- `src/features/clients/Clients.tsx` + route `/app/clients`: business workspaces see an agency explainer and can create an agency workspace (then it becomes the default workspace); agencies see client cards (name, plan, health chip, bots, conversations this month, open unanswered, Open) with an inline add-client form and an empty state. `Open` sets the default workspace and navigates to `/app`.
- `src/app/AppShell.tsx`: Clients in the Analyze sidebar group, breadcrumb, command palette and mobile More sheet; the workspace switcher footer item now goes to `/app/clients` ("Manage clients" for agencies, "Create an agency workspace" for businesses). `workspaces.listMine` already returned client workspaces for agency owners/admins.
- Verify: `npx convex dev --once` ready; `npm run check` → 14 files, 152 tests passed, 0 errors; `npm run build` passed; `node qa/clients-shots.mjs` saved and viewed `docs/qa/T6.5/clients-light-desktop.png`, `clients-dark-desktop.png`, `clients-dark-mobile.png` (agency workspace, client card with Needs setup chip and real counts, Open button, active sidebar entry). New tests (3) in `tests/agency.test.ts`: createClient authz + workspace/membership/subscription/bot fields, grid data and health chips + non-agency state + outsider denial, and agency access/listMine/switch context. QA also exercised creating the agency workspace and creating a client through the UI; the script switches the default workspace back to Maison Ola afterwards.

## Needs human
- [~] Google SSO deferred by the user (B1). Not needed for Phase 1.
- [ ] Set `AUTH_RESEND_KEY`, `RESEND_API_KEY` and a verified sender (B2). Blocks full T0.3 acceptance.
- [ ] Set `ENCRYPTION_KEY` (32 bytes, base64) on the dev deployment (B4). Needed before channel secrets (Phase 1/5).
- [ ] Set `ANTHROPIC_API_KEY`, `EMBEDDINGS_API_KEY`, `EMBEDDINGS_MODEL`, `EMBEDDINGS_API_URL`, `ANSWER_MODEL`, `EXTRACT_MODEL` (B3). Needed now for live Phase 1/2 checks.
- [ ] Confirm whether docs should stay at repo root or be moved to `docs/01-...` (TASKS/AGENTS refer to `docs/`).

### T6.3 Billing screen (2026-12-20)
- `src/features/billing/Billing.tsx` + route `/app/billing`: current plan card (plan name, price, subscription status chip, renewal date, past-due warning), usage bars for conversations, pages crawled and bots with a limit-reached marker, invoices card with a clear empty state (no invoice table is stored; Paystack emails receipts and webhooks sync plan/renewal), plan comparison grid from `billing.current.plans` with limits and per-plan action.
- Checkout button calls `billing.startCheckout`, shows `Opening Paystack…` while busy, redirects to `authorizationUrl`, shows inline error on failure. `Not configured` (disabled with tooltip) when the platform key or plan code is missing; non-admin roles see a read-only note.
- Sidebar (Analyze group), breadcrumb, command palette and mobile More sheet include Billing.
- Verify: `npm run check` → 12 files, 142 tests passed, 0 errors; `npm run build` passed; `node qa/billing-shots.mjs` saved and viewed `docs/qa/T6.3/billing-light-desktop.png`, `billing-dark-desktop.png`, `billing-dark-mobile.png` (plan card, meters, not-configured checkout, invoices empty state, sidebar active state). Mocked Paystack initialize checkout test lives in `tests/phase6.test.ts`. Not done: live Paystack checkout (B6).

### T6.2 Usage meters and limit enforcement states (2026-12-20)
- `convex/lib/limits.ts`: `limitFor`, `limitMessage`, `checkLimit` for `conversations`, `pagesCrawled`, `bots`, `members`; reads the workspace plan, current-month usage or live bot/member counts, and returns `{ allowed, used, limit, message }`. Free defaults: 50 conversations, 25 pages, 1 bot, 2 members.
- `convex/usage.ts`: `check` now accepts all four metrics and delegates to `checkLimit` (returns `message`); `forWorkspace` adds live `bots` and `members` counts for meters.
- Limit enforcement: `bots.create` refuses over the plan bot limit with a clear upgrade message; `sources.createUrl` and `sources.refresh` refuse URL work when the page cap is reached; `extractSource` checks the page cap before fetching and increments `usage.pagesCrawled` after each successful page read. Over-cap conversations already escalate and notify owners in `answer.respond`.
- `tests/phase1.test.ts`: the unique-public-key test upgrades its test workspace to Starter before creating a second bot, because the free plan now enforces one bot.
- Verify: `npx convex dev --once` → Convex functions ready (7.47s); `npm run check` → 12 files, 142 tests passed, 0 errors. New tests (4) in `tests/phase6.test.ts`: bot cap refuse/upgrade/downgrade; page cap refusal at create and extract plus page count increment; member limit check with live counts and upgrade; limit helper defaults and messages. Not done: team invite mutation arrives in T6.4 using the same member limit check.

### T6.1 Billing backend (2026-12-20)
- `convex/lib/paystack.ts`: `initializePaystackSubscription` (transaction initialize with `plan` code, amount, callback URL, metadata); `parsePaystackSubscriptionEvent` normalizes `charge.success`, `subscription.create`, `invoice.payment_failed`, `subscription.disable` and returns null for other events.
- `convex/billingInternal.ts`: `prepareCheckout` (admin/owner authz, paid plan must have a Paystack plan code, reads user email), `applyWebhook` (idempotent subscription updates + `workspaces.plan` sync, activity rows for plan changes and payment failures), `enforce` (sets workspace plan from subscription status).
- `convex/billing.ts`: `current` (role, plan, subscription, plans with `checkoutReady`, platform key presence), `usage` (period counters, live bot and member counts, limits), `startCheckout` action (authz, platform `PAYSTACK_SECRET_KEY`, callback to `/app/billing`, metadata `{ workspaceId, planKey }`).
- `convex/http.ts`: platform-signed Paystack webhooks route subscription events to `billingInternal.applyWebhook`; owner-link events with `metadata.botId` keep the existing payment-link path.
- `convex/seed.ts`: optional `PAYSTACK_PLAN_STARTER` and `PAYSTACK_PLAN_GROWTH` env values set `paystackPlanCode` on insert. `.env.example` updated.
- Schema (additive): indexes `subscriptions.by_paystack_subscription` and `subscriptions.by_paystack_customer`.
- Verify: `npx convex dev --once` → Convex functions ready (8.28s), indexes added; `npx vitest run tests/phase6.test.ts` → 4 tests passed; `npm run check` → 12 files, 138 tests passed, 0 errors. Tests cover `billing.current`/`usage` + authz, `startCheckout` authz/validation/mocked Paystack initialize, subscription webhook lifecycle + idempotency + downgrade/upgrade limits, and webhook event parsing. Not done: live Paystack checkout/webhook (B6).

## Gate 6 report (Phase 6: Billing, team, agency)
**What was built**
- Billing: `billing.current`/`startCheckout`/`usage`, `billingInternal.prepareCheckout`/`applyWebhook`/`enforce`, platform-signed `POST /webhooks/paystack` subscription branch (plan sync, renewal, past-due, cancel, idempotent), seeded Paystack plan codes (optional env), usage limit helper `convex/lib/limits.ts` and enforcement for conversations, pages, bots and members; Billing screen `/app/billing` (current plan, meters, plan comparison, checkout states, empty invoices card).
- Team: `convex/team.ts` (`members`, `invite`, `revokeInvite`, `setRole`, `removeMember`, `inviteByToken`, `acceptInvite`), invite email via Resend with Not configured fallback, Team screen `/app/team`, Accept invite `/invite/:token`.
- Agency: `agency.clients`/`createClient`, agency workspace creation from `/app/clients`, client health chips from real data, workspace switcher and client workspace access, `brandingSettings`/`setBranding`/`generateBrandingLogoUploadUrl` with plan gate and Convex storage logo, `createShareLink` scoped random tokens with optional expiry, Settings screen `/app/settings` (workspace, theme, notifications, white-label, data export/delete request), Clients "Share report" action, public report query `clientReport` and `/r/:token` page with invalid-link state, widget config/footer branding.

**Acceptance criteria (doc 07 Phase 6)**
- [PASS — tested] **Upgrading and downgrading changes limits immediately; hitting a cap produces the documented graceful behaviour and notifications.** Evidence: `tests/phase6.test.ts` (subscription lifecycle plan switch up/down, limits follow plan, bot cap refusal + upgrade + downgrade, page cap at create/extract and page count, member limit with live counts; conversation cap escalates and notifies owners in `answer.respond` tests), `tests/team.test.ts` (invite blocked over member cap, accept re-checks cap), Billing screen meters.
- [PASS — tested] **A viewer cannot edit; an admin can; tests cover each function.** Evidence: authz tests for every new Phase 6 function: `billing.current`/`startCheckout`/`usage` (viewer/editor forbidden, owner allowed), `team.*` (owner/admin/editor/viewer/non-member matrix, owner protected, self actions blocked), `agency.clients`/`createClient` (viewer/editor denied, non-agency denied, outsider denied), `agency.brandingSettings`/`setBranding`/`generateBrandingLogoUploadUrl`/`createShareLink` (role and plan gates), `workspaces.exportData`/`requestDeletion` (admin/owner boundaries). UI shows read-only notes for viewers/editors on Team, Billing, Clients and Settings.
- [PASS — tested and viewed] **An agency can create a client workspace, switch into it, and share a read-only report that exposes nothing else.** Evidence: `tests/agency.test.ts` (create client, listMine, switch context/current), `tests/agencyBranding.test.ts` (share token 64 hex chars, distinct, workspace/bot scoped, expiry), `tests/report.test.ts` (invalid/empty/expired token → null; strict safe keys; serialized report contains no workspace/bot ids, visitor name/phone/email, member email or raw transcripts; sandbox excluded; top questions grouped), QA shots `clients-light-desktop.png`, `clients-share-light-desktop.png`, `report-*.png`.
- [PENDING B6] **Live Paystack subscription checkout and webhook.** Blocked on B6 (test keys and plan codes). Checkout initialize and webhook signature/plan state are covered by mocked tests; no live Paystack payment run.

**Screenshots index**
- `docs/qa/T6.3/billing-{light,dark}-desktop.png`, `billing-dark-mobile.png`
- `docs/qa/T6.4/team-{light,dark}-desktop.png`, `team-dark-mobile.png`
- `docs/qa/T6.5/clients-{light,dark}-desktop.png`, `clients-dark-mobile.png`
- `docs/qa/T6.6/settings-{light,dark}-desktop.png`, `settings-dark-mobile.png`, `clients-share-light-desktop.png`
- `docs/qa/T6.7/report-{light,dark}-desktop.png`, `report-dark-mobile.png`, `report-invalid-light-desktop.png`

**Deviations from docs**
- No invoice table in v1: Paystack emails receipts and subscription webhooks sync plan/renewal; Billing shows a clear empty invoices card.
- Team logic and invite functions live in `convex/team.ts` as TASKS.md names, not under `workspaces` as the schema doc listed.
- White-label is allowed when the workspace plan or its agency workspace plan has `whiteLabel`; client workspaces stay on Free and inherit the agency's Growth entitlement.
- Settings data deletion is a recorded owner request (`workspaces.requestDeletion`, name confirmation, system event + activity row), not automatic deletion; export downloads real workspace JSON.
- Custom domain is validated and stored on branding but not DNS-verified or routed in v1.
- Report period is the last 30 days (UTC date labels); resolved vs handed-off uses `resolvedByBot` and `handoff`/`owner` status; top 5 normalized customer questions.
- Report branding falls back from the client workspace to its agency workspace.

**Known issues**
- Live Paystack subscription checkout/webhook not exercised (B6).
- Live invite email not exercised (B2); UI shows copyable invite link when email is not configured.
- Unlocked white-label form was not viewed in a browser (dev workspace is on Free); its locked state was viewed. Logo upload was not clicked in the browser.
- QA client workspace has 0 conversations, so the public report shots show the real empty state; populated stats/top questions are covered by tests.
- Existing Phase 1–5 blockers remain (AI keys B3, Resend B2, encryption key B4, WhatsApp/Meta B5).

**Schema changes (additive only)**
- Indexes `subscriptions.by_paystack_subscription` and `subscriptions.by_paystack_customer` (T6.1). No table or field renames or removals in Phase 6.

**BLOCKERS.md summary**
- Open: B1 Google OAuth (deferred by user), B2 Resend keys/sender, B3 AI keys, B4 `ENCRYPTION_KEY`, B5 Meta app/WABA, B6 Paystack keys/plan codes.
- Resolved: B7 test login, B8 missing docs, B9 Convex init.

**Spec questions for G6 review**
- Should `requestDeletion` perform an immediate hard delete (with cascade) or stay a recorded request until a human confirms? Current build records the request and emails/notifies; it does not delete.
- Should the custom domain be validated against DNS/HTTPS in v1, or is storing it on the branding enough for now?
- For the client report, is a fixed 30-day period acceptable, or should the share link store a range and/or the agency choose it at link creation?
- Phase 7 T7.1 (Instagram) depends on Meta app approval (B5) and T7.2 voice depends on AI/transcription keys (B3). Confirm whether to proceed with the parts that do not need live keys and leave live checks pending, as in earlier phases.

## Gate 5 report (Phase 5: WhatsApp, payments, leads)
**What was built**
- WhatsApp Cloud API: `GET/POST /webhooks/whatsapp` with verify-token challenge, `X-Hub-Signature-256` check, payload parsing, dedupe, bot lookup by `phone_number_id`, conversation create/reuse, scheduling `answer.respond`; sending text and templates with the 24-hour service window (`channels/whatsapp.ts`), scheduled delivery from answers and owner replies; Embedded Signup connect flow storing the access token encrypted in `channelSecrets`, status transitions, Disconnect; Channels screen card states and owner alert settings.
- Catalog: `products.list/upsert/remove` with mirrored confirmed fact; Catalog screen.
- Payments: Paystack owner key encrypted in `channelSecrets` (`ownerRef: "paystack"`) verified with a real balance call; `payments.createLink` (product or custom Naira), `POST /webhooks/paystack` HMAC-SHA512 verification routed by `metadata.botId`, paid/failed/expired updates, system line and ledger activity; Payments screen and inbox "Create payment link".
- Leads: `leads.list/settings`, CSV export (`buildLeadsCsv`), Google Sheets Apps Script webhook sync (encrypted URL, `syncedToSheetAt`, `leads.synced_to_sheet` activity), Leads screen with desktop table and mobile cards.
- Owner alerts: `ownerAlerts.notifyHandoff` creates in-app notifications, sends approved WhatsApp template to opted-in owners/admins, falls back to email and in-app; `users.updateNotify` + Channels "Your owner alerts" card.

**Acceptance criteria (doc 07 Phase 5)**
- [PENDING B5/B3] Real WhatsApp test number receives a customer message and gets a grounded reply; conversation appears in inbox. Blocked on B5 (Meta app/WhatsApp Business account) and B3 (AI keys). Webhook ingest, inbox storage and reply paths are covered by tests (`tests/phase5.test.ts` 37 tests).
- [PASS] Webhook requests with bad signatures are rejected. Evidence: `verifyMetaSignature` and `verifyChallenge` tests in `tests/phase5.test.ts`.
- [PENDING B6] Payment link created, paid in Paystack test mode, status flips to Paid via webhook. Blocked on B6 (Paystack test keys). Mocked Paystack initialize + HMAC webhook tests pass; live test-mode payment not run.
- [PASS] Leads export and Sheets sync produce correct rows. Evidence: CSV escaping, export action and mocked Sheets sync tests in `tests/phase5.test.ts`; QA screenshots with real dev leads.

**Screenshots index**
- `docs/qa/T5.4/catalog-light-desktop.png`, `catalog-light-mobile.png`, `catalog-dark-desktop.png`
- `docs/qa/T5.5/payments-links-light-desktop.png`, `payments-settings-light-desktop.png`, `payments-links-dark-mobile.png`
- `docs/qa/T5.6/leads-light-desktop.png`, `leads-connect-light-desktop.png`, `leads-dark-mobile.png`
- `docs/qa/T5.7/owner-alerts-light-desktop.png`, `owner-alerts-dark-mobile.png`

**Deviations from docs**
- Lead capture uses existing `conversations.updateContact` and `widget.captureContact`; no separate `leads.upsertFromConversation` mutation.
- Owner WhatsApp alerts use a template configured by env (`WHATSAPP_OWNER_TEMPLATE`, `WHATSAPP_OWNER_TEMPLATE_LANG`); owner alert settings live on the Channels screen until Phase 6 Settings exists.
- Payments screen has Links and Settings tabs; the Paystack key is entered in Payments rather than Settings.
- Checkout/subscription billing is deferred to Phase 6 as planned.

**Known issues**
- Live WhatsApp, Paystack, and template sends not exercised: B5/B6 keys missing. Handoff email live send needs B2.
- Inbox WhatsApp reply and template form were not exercised against live Meta.
- Two QA bots share the name `Maison Ola` in dev data (test data, not product data).

**Schema changes (additive only)**
- `conversations.lastCustomerMessageAt` optional number (T5.2 24-hour window).

**BLOCKERS.md summary**
- Open: B1 Google OAuth (deferred), B2 Resend keys/sender, B3 AI keys, B4 `ENCRYPTION_KEY`, B5 Meta app/WABA, B6 Paystack keys.
- Resolved: B7 test login, B8 missing docs, B9 Convex init.

**Spec questions for G5 review**
- None blocking. Live acceptance items depend on B5/B6 keys; confirm whether to proceed to Phase 6 with those pending.

## Evidence log
### T0.1–T0.2, date 2026-12-19
- `npm install` OK with convex 1.52.0, convex-auth 0.0.81, rate-limiter 0.5.0, workpool 0.5.1.
- `npx convex dev --once` → "Convex functions ready! (7.11s)", components installed (ingestPool, rateLimiter).
- `npm run build` → built in 1.88s (dist JS 310.20 kB, gzip 94.56 kB).

### T0.4, full schema + seed
- `convex/schema.ts` matches doc 03 exactly (all tables, indexes, vector + search indexes).
- `npx convex dev --once` OK; `npx convex run seed:seed` → `{"inserted": 9}` then `{"inserted": 0}` (idempotent).

### T0.5–T0.7, libs, authz tests, bootstrap
- `convex/lib/{authz,crypto,format,validators,ratelimit,ai}.ts`.
- `npx vitest run` → 4 files, 22 tests passed. Includes crypto round-trip + wrong key + key length, ₦ kobo formatting, authz matrix (signed-out, owner, non-member cross-workspace denial, viewer read-only, editor/admin, agency client access), bootstrap creates profile + workspace + owner membership (idempotent), theme saved, dev-login guard refuses without flag and off-dev.

### T0.8–T0.12, design system, shells, login, QA
- `src/styles/tokens.css` light/dark tokens from doc 04; `/dev/kit` renders Button, Chip, Card, Input, Skeleton, Toast, type scale (dev only).
- Shell: desktop 264px sidebar, workspace switcher, search hint, nav, Bots section, usage card wired to real `usage.forWorkspace`, header with breadcrumb/theme/avatar, command palette (⌘K / `/`), mobile floating bottom tab bar with active pill + More sheet.
- Login: Google + email-code buttons with "Not configured" states, 6-digit code cells with paste/auto-advance, inline errors; dev test login works.
- `node qa/shots.mjs` saved: `docs/qa/T0.9/app-desktop-{light,dark}-desktop.png`, `docs/qa/T0.10/app-mobile-{light,dark}-mobile.png`, `docs/qa/T0.11/login-{light,dark}-desktop.png`. Viewed: shell renders real workspace "My workspace", owner role, "Good morning, QA", setup checklist, zero stats, usage card "0 of 50 conversations used"; dark theme correct; mobile bottom bar clear with 44px tabs.
- Self-critique: hierarchy clear (greeting → setup card); layout matches doc 05 section 2 with no bots yet; tokens only; spacing on 4px scale; both themes correct; mobile 390 no horizontal scroll; loading/empty/populated present, error boundary present; copy follows doc 04 section 9; keyboard: ⌘K and Escape wired; close to reference style (tonal surfaces, hairline cards, single accent).

### T1.1–T1.17, Phase 1 core (2026-12-19)
- Backend: `bots.ts` (create/list/get/applyTemplate/updatePersonality/updateRules/updateProactivity/updateWidget/setStatus), `sources.ts` (listByBot/get/createUrl/createText/generateUploadUrl/createFile/refresh/remove/setStatus/run), `facts.ts` (list/get/reviewQueue/confirm/reject/edit supersede/createManual/restore/dedupeCandidates/insertPending), `conflicts.ts` (listOpen/createDetect/resolve), `activity.ts` (log/list/rollback), `knowledge.ts` (overview counts + activity), `notifications.ts` (list/unreadCount/markRead/create), `ingest/extract.ts` (chunk, parse, prompt, embeddings, dedupe > 0.93, conflict check, source status).
- `npx vitest run tests/phase1.test.ts` → 12 tests pass (extraction parsing, bot keys, template, viewer denial, source state machine failure, confirm/reject/restore/supersede, rollback, conflict resolve, cross-workspace denial).
- UI: `/onboarding` (3 steps), `/app/bots`, `/app/bots/:id/knowledge` (folders, tree nav, activity), `/knowledge/g/:group` (sources with refresh/remove/progress, fact filters/search/inline edit/multi-select, conflicts resolve), `/knowledge/f/:factId` (fact sheet), `/sources/new` (Website/Files/Paste text tabs), `/review` (deck with ←/→/E/Z, drag, undo, high-confidence bulk confirm, finished state). Sidebar shows live bot tree + review count.
- QA: `node qa/phase1-shots.mjs` drove onboarding → bot created → redirected to Add sources, and saved 9 PNGs in `docs/qa/T1.2/`. Viewed onboarding, bots list, knowledge light desktop and dark mobile: folders, tree nav, activity feed and bottom tab bar render correctly.
- Not done: live extraction/embeddings need B3 keys; PDF/DOCX/OCR reading not connected; URL crawl is basic; automated keyboard/drag test for the deck not written.

### Phase 2 backend + screens (2026-12-19)
- Backend deployed: `convex/lib/answerCore.ts`, `convex/lib/interviewCore.ts`, `convex/answer.ts` (`respond`), `convex/answerInternal.ts`, `convex/retrieval.ts` (`retrieve` internal action), `convex/unanswered.ts`, `convex/sandbox.ts` (`ask`, `runCases`, `thread`, `reset`, `cases`, `saveCase`, `deleteCase`), `convex/sandboxInternal.ts`, `convex/interview.ts` (`thread`, `answer`, `skipTopic`), `convex/interviewInternal.ts`.
- Cyclic type inference in same-file Convex actions fixed by moving internal helpers into `*Internal.ts` modules and adding explicit handler return types.
- Tests: `tests/phase2-core.test.ts` 18 tests; `tests/phase2.test.ts` 9 tests; `tests/phase2-injection.test.ts` 10 tests (sandbox/cases authz, AI-not-configured message, interview start/skip/role, unanswered dedupe + answer-to-fact, dismiss authz, quota escalation + owner notification). `npm run check` → 7 files, 61 tests pass; `npm run build` passes.
- UI: `/app/bots/:botId/sandbox` (chat bubbles, persona/language selectors, source chips, inspector, Wrong? flows, test cases), `/interview` (question, chips, coverage), `/personality` (tone, languages, greeting/sign-off, proactivity), `/rules` (avoid topics, escalate-on phrases, business hours, after-hours message). Sidebar links enabled.
- QA: `qa/phase2-shots.mjs` saved 7 PNGs in `docs/qa/T2/`; viewed sandbox (plain AI-not-configured message), interview, personality, rules, dark mobile sandbox.
- T2.3 (2026-12-19): added `convex/lib/promptWrap.ts`; `wrapCustomerMessage`, `wrapFacts`, `wrapSourceText`, and the interview answer wrap now strip nested open/close tags before fencing. `tests/phase2-injection.test.ts` covers fake closing tags, forced handoff on injected refund text, unseen-amount post-check on injected answer, answer-prompt rule order, and a fetch-mocked source extraction that keeps the injected page in one data block and saves only pending facts. Final check: 8 files, 71 tests pass; build passes; Convex deployed.

### T5.7 Owner WhatsApp alerts (2026-12-20)
- `convex/lib/whatsapp.ts`: `normalizeOwnerPhone` converts local Nigerian numbers (`080…`) and international numbers to WhatsApp digits and rejects bad input.
- `convex/ownerAlertsInternal.ts`: `alertContext` returns workspace name, owner/admin alert recipients with their `notify` prefs and WhatsApp number, and the first connected WhatsApp channel + encrypted secret; `createInApp`; `recordFailure` (`systemEvents`, scope `owner.alerts`, level warn).
- `convex/ownerAlerts.ts`: `notifyHandoff` internal action. Always creates in-app notifications for owners/admins who allow them. Sends the approved WhatsApp template (`WHATSAPP_OWNER_TEMPLATE`, optional `WHATSAPP_OWNER_TEMPLATE_LANG`, default `en_US`) with three body values: workspace name, question, and inbox link, to owners/admins with WhatsApp alerts on and a phone number. If no WhatsApp message is delivered (template missing, channel or keys missing, Meta error), it calls `handoffEmail.sendHandoffEmail`; in-app stays as the final fallback.
- Handoff call sites in `convex/answer.ts` and `convex/widget.ts` now use `ownerAlerts.notifyHandoff`, with `answerInternal.notifyOwners` as a catch fallback.
- `convex/users.ts`: `updateNotify` mutation saves WhatsApp number and `email`/`whatsapp`/`inApp` prefs for the signed-in user; validates phone; requires a number before WhatsApp alerts can be enabled; clears the number when empty. `me` now returns `whatsappNumber`.
- Channels screen has a "Your owner alerts" card with phone input, WhatsApp toggle, and Save alerts button. `.env.example` lists `WHATSAPP_OWNER_TEMPLATE` and `WHATSAPP_OWNER_TEMPLATE_LANG`.
- QA: `qa/owner-alerts-shots.mjs` saved `docs/qa/T5.7/owner-alerts-light-desktop.png` and `owner-alerts-dark-mobile.png`. Viewed both: the card renders in light desktop and dark mobile.
- Verify: `npx convex dev --once` → Convex functions ready (7.68s); `npm run check` → 11 files, 134 tests passed, 0 errors; `npm run build` passed. New tests (6): `normalizeOwnerPhone`; template send payload + in-app notification + no email; template-missing email fallback; all-keys-missing in-app fallback; Meta rejection logs warning + email fallback; `users.updateNotify` authz, validation, save, clear. Not done: live Meta template send (needs approved template and B5), live Resend email (needs B2), and clicking Save alerts in the browser.

### T5.6 Leads list, CSV export, Google Sheets sync (2026-12-20)
- `convex/lib/csv.ts`: `buildLeadsCsv` with header row and CSV escaping (quotes, commas, newlines).
- `convex/leadsInternal.ts`: shared `collectLeadRows` (lead + conversation + first customer message + bot name), `rowsForExport`, `prepareExport` (viewer), `prepareSaveSheet`/`prepareSync` (editor), `storeSheetSecret` (encrypted webhook URL in `channelSecrets` with ownerRef `sheets`, logs `leads.sheets_connected`), `markSynced` (sets `syncedToSheetAt` only for workspace leads).
- `convex/leads.ts`: `list` query (search, bot filter, viewer authz), `settings` query, `saveSheetWebhook` action (validates `https://script.google.com/macros/s/.../exec`, encrypts), `exportCsv` action (filenames `parley-leads-YYYY-MM-DD.csv`), `syncToSheet` action (POST rows JSON to the webhook, readable failure errors, marks synced, logs `leads.synced_to_sheet`).
- Leads screen `/app/leads`: borderless table with name, contact, bot, first message, date, status chip; mobile cards; row click opens the conversation; search and bot filter; Export CSV download; Sync to Google Sheets with inline connect form; empty state "Leads appear when a customer shares their contact." Sidebar, breadcrumb and palette entries enabled.
- QA: `qa/leads-shots.mjs` saved `docs/qa/T5.6/leads-light-desktop.png`, `leads-connect-light-desktop.png`, `leads-dark-mobile.png`. Viewed all three with real dev leads: rows, contact details, status chips, connect form and dark mobile cards render correctly.
- Verify: `npm run check` → 11 files, 128 tests passed, 0 errors; `npm run build` passed; `npx convex dev --once` earlier deployed leads modules (8.95s). New tests in `tests/phase5.test.ts` (4): list rows/search/authz, CSV escaping + export action, sheet webhook encryption + authz, sync success/failure/`syncedToSheetAt` updates. Not done: live Google Apps Script webhook call; CSV download click not exercised in the browser.

### T5.5 Paystack payment links (2026-12-20)
- `convex/lib/paystack.ts`: HMAC-SHA512 webhook signature check, `verifyPaystackKey` (test call to `/balance`), `initializePaystackTransaction` with readable key/API errors.
- `convex/payments.ts`: `settings` query, `saveKey` action (editor authz, key format check, test call, encrypted into `channelSecrets` with ownerRef `paystack`, logs `payments.connected`), `list` and `listByConversation` queries, `createLink` action (editor authz, owner key, product or custom amount, placeholder email `{conversationId}@pay.parley.invalid`, metadata `{ conversationId, botId }`, stores pending link, posts "Pay here: URL" as an owner message, schedules WhatsApp delivery, logs `payment.link_created`).
- `convex/paymentsInternal.ts`: `prepareSaveKey`, `storeKey`, `prepareCreateLink`, `recordLink`, `webhookContext`, `applyWebhook` (paid/failed/expired updates; `charge.success` writes "Payment received: ₦X." system line and `payment.paid` activity once).
- `convex/http.ts`: `POST /webhooks/paystack` verifies the HMAC with the workspace key routed by `metadata.botId` (platform `PAYSTACK_SECRET_KEY` when no bot metadata), returns 401 on bad signature, updates by reference.
- Payments screen `/app/payments` with Links (table on desktop, cards on phone, empty state linking to Catalog) and Settings (paste secret key, connect/update, webhook URL). Sidebar, breadcrumb and palette entries added.
- Inbox context panel: payment link list with status chips and a "Create payment link" form (product select or custom Naira amount); errors link to Payments when Paystack is not connected.
- QA: `qa/payments-shots.mjs` saved `docs/qa/T5.5/payments-links-light-desktop.png`, `payments-settings-light-desktop.png`, `payments-links-dark-mobile.png`. Viewed all three: empty state, settings form and real webhook URL render correctly in light and dark.
- Verify: `npx convex dev --once` → Convex functions ready (7.36s); `npm run check` → 11 files, 124 tests passed, 0 errors; `npm run build` passed. New tests in `tests/phase5.test.ts` (5): HMAC-SHA512 signature accept/reject, saveKey test-call/encryption/authz, createLink initialize + stored link + product pricing, placeholder email + errors + authz, webhook paid/failed/idempotent updates. Not done: live Paystack call (B6); Inbox payment form not viewed in a browser.

### T5.4 Catalog screen and product → fact mirroring (2026-12-20)
- `convex/products.ts`: `list` query (viewer authz, image URLs via storage), `generateImageUploadUrl`, `upsert` mutation (editor authz, validates name/price kobo/description, creates or updates a confirmed `products` fact, clears embedding for re-embed, logs `product.created`/`product.updated`), `remove` mutation (deletes the product and its mirrored fact, logs `product.removed`). Cross-bot product ids are rejected.
- Catalog screen at `/app/bots/:botId/catalog`: inline add/edit form (name, price in Naira, availability, description, image upload/remove), product table on desktop, stacked cards on mobile, empty state, Confirmed fact link, Edit and Remove actions, viewer read-only state. Added Catalog link to the bot sidebar and route in `App.tsx`.
- QA: `node qa/catalog-shots.mjs` added a product via `products.upsert`, saved `docs/qa/T5.4/catalog-{light,dark}-desktop.png` and `catalog-light-mobile.png`, then removed the product. Viewed dark desktop and light mobile: card layout, Naira price, Available chip, Confirmed fact link and Add product button render correctly.
- Verify: `npx convex dev --once` → Convex functions ready (8.37s); `npm run check` → 11 files, 119 tests passed, 0 errors; `npm run build` passed. New tests in `tests/phase5.test.ts` (3): upsert creates fact, edit updates same fact, remove deletes both, authz + validation + cross-workspace product denial. Not done: image upload path exercised only by code review, not clicked in the browser.

### T5.3 WhatsApp embedded signup connect flow (2026-12-20)
- `convex/channels/whatsapp.ts`: `overview` query (viewer authz, channel state, last WhatsApp activity, missing config names, non-secret `appId`/`configId`), `connect` action (editor authz, checks `META_APP_ID`, `META_APP_SECRET`, `META_APP_CONFIG_ID`, `META_VERIFY_TOKEN`, `ENCRYPTION_KEY`; exchanges code, reads phone profile, encrypts token, stores `connected`), `disconnect` mutation (editor authz, sets `disconnected`, deletes `channelSecrets` row, logs activity).
- `convex/channels/whatsappInternal.ts`: `prepareConnect`, `markConnectPending`, `recordConnectError`, `finalizeConnect` (upserts channel and encrypted secret, logs `channel.connected`). A failed connect sets `channels.status = "error"` with a readable `error` and writes a `whatsapp.connect` system event.
- `convex/channels/whatsappApi.ts`: `exchangeSignupCode` and `fetchPhoneNumberProfile`.
- `.env.example`: added `META_APP_ID`, `META_APP_CONFIG_ID`, `META_GRAPH_VERSION`.
- Channels screen WhatsApp card: live states Not configured, Not connected, Pending approval, Connected with number, Error with fix hint; Connect/Reconnect opens Meta Embedded Signup through the Facebook JS SDK (loaded on demand), Disconnect for editors, viewers see read-only text.
- Verify: `npx convex dev --once` → Convex functions ready (8.9s); `npm run check` → 11 files, 116 tests passed, 0 errors; `npm run build` passed. New tests in `tests/phase5.test.ts` (5): overview missing/ready config + access denial, connect not configured writes nothing, connect success + encrypted token round-trip + reconnect updates same row, failed connect error state + viewer/outsider denial, disconnect clears token and stops ingest. Not done: real Meta Embedded Signup popup (B5 keys); Channels card not viewed in a browser.

### T5.2 WhatsApp sending and 24-hour window rules (2026-12-20)
- `convex/channels/whatsappApi.ts`: text and template payload builders plus `sendWhatsAppPayload` (Meta Graph API, maps error codes 131047/190/template codes to readable messages).
- `convex/channels/whatsapp.ts`: `sendMessage` and `sendTemplate` actions (sign-in, editor authz via `getSendContext`, decrypted channel token, window check for text, stored outbound message).
- `convex/channels/whatsappInternal.ts`: `getSendContext`, `recordOutbound`, `getDeliveryContext`, `markDelivered`, `recordDeliveryFailure`, `queueReply`, `deliverMessage` (internal action, scheduled from `answer.respond` and `conversations.ownerReply` for WhatsApp conversations; skipped scheduling under vitest). Ingest now stores `conversations.lastCustomerMessageAt` (schema addition).
- `conversations.ownerReply` refuses WhatsApp replies when the channel is not connected, the token is missing, or the 24-hour window is closed, and schedules delivery when open. `conversations.get` returns `whatsapp: { connected, windowClosesAt }`.
- Inbox transcript: WhatsApp owner composer shows the window-closed notice and a template form (name + language) when the window is closed, and a reconnect notice when the channel is disconnected.
- Verify: `npx convex dev --once` → Convex functions ready (7.61s); `npm run check` → 11 files, 111 tests passed, 0 errors. New tests in `tests/phase5.test.ts` (8): window helper + error mapping, in-window text send with decrypted bearer token and stored message, out-of-window refusal without a Meta call, template send with body parameters outside the window, authz/viewer/disconnected/missing-secret checks, ownerReply window checks, `deliverMessage` success and window-closed failure recorded in transcript and `systemEvents`. Not done: live Meta send (B5); Inbox UI change not viewed in a browser (run `npm run qa:shots` when next checking UI).

### Phase 5 backend + UI (2026-12-19)
- T5.1 WhatsApp webhook and signature check: `convex/lib/whatsapp.ts` (`verifyMetaSignature`, `verifyChallenge`, `parseInboundMessages`), `convex/channels/whatsappInternal.ts` (`ingestMessage`, `logWebhookEvent`), `GET/POST /webhooks/whatsapp` in `convex/http.ts`. Verify: `npx convex dev --once` → Convex functions ready (8.9s); `npm run check` → 11 files, 104 tests passed, 0 errors. New tests in `tests/phase5.test.ts` (6): Meta signature accept/reject, challenge verification, payload parsing with media note, ingest + dedupe, conversation reuse, paused handoff with unread count, unknown number ignored with audit event. Not done: live webhook check needs B5 (Meta app/verify token).

### Phase 3 backend + UI (2026-12-19)
- Backend: `conversations.ts` (`list` paginated + filters + search, `needsCount`, `get`, `messages`, `markRead`, `takeOver`, `handBack`, `resolve`, `ownerReply` with remember-to-fact, `updateContact`), `widget.ts` (`send`, `history`, `captureContact`, `heartbeat`), `widgetInternal.ts` (`sessionForToken`, `createSession`, `prepareTurn`, `markHandoff`), `handoffEmail.ts` + `handoffEmailInternal.ts`, `/widget/session` POST/OPTIONS in `http.ts` with origin allow-list and rate limit, schema additions (`widget.showSources`, `conversations.by_workspace_lastMessage`), `unanswered.listByWorkspace` + category arg, `notifications.markAllRead`, `bots.generateLogoUploadUrl`.
- Widget bundle: `widget/` (Vite IIFE, Shadow DOM, system fonts, session via HTTP, Convex client for history/send/contact/heartbeat, launcher and panel). `npm run build:widget` builds `widget/dist/widget.js` (76.76 kB, gzip 22.12 kB).
- UI: `/app/inbox` and `/app/inbox/:id` (three panes, filters, search, transcript, takeover/handback/resolve, owner reply with Remember this answer, context panel, mobile bottom-sheet details), `/app/unanswered` (expand, suggested category, save, dismiss, bulk dismiss), `/app/bots/:botId/widget` (accent palette + hex, position, greeting, show sources, logo, allowed domains, live preview, install snippet, install check, go live guards), `/app/bots/:botId/channels`. Sidebar: Inbox and Unanswered live with counts; widget and channels links; mobile Inbox and Knowledge tabs active; notifications popover with mark read/all read.
- Tests: `tests/phase3.test.ts` 15 tests (widget session origin/live checks, history bad token, send without keys escalates plainly + unanswered + notification, owner-takeover pause, send rate limit, contact validation + lead, heartbeat, conversations authz + viewer denial, filters/search, takeover/handback/resolve, reply-and-learn fact + unanswered close, no fact without remember, notifications mark all read, handoff email not configured, unanswered category). `tests/helpers.ts` registers the rate limiter component for convex-test.
- QA: `qa/phase3-shots.mjs` drove real HTTP session (allowed 200, disallowed 403), widget send via Convex client, capture contact, inbox takeover + reply, and a live widget test page using the built bundle. 17 PNGs in `docs/qa/T3/`; viewed inbox transcript, owner reply, unanswered expanded, widget open/escalated, customizer, channels, dark mobile list/transcript.
- Not done: real AI answer streaming in widget, "next identical question answered after one reply", logo upload click test, handoff email send (B2/B3).
