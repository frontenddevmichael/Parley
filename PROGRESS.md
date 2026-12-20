# PROGRESS.md

The agent's memory. Keep "Current state" under 60 lines; archive older entries to `docs/progress-archive.md`.

## Current state
- Phase: 5 (WhatsApp, payments, leads) — Phase 4 code exists and `tests/phase4.test.ts` passes; gates were not run.
- Last completed task: T5.6 leads list, CSV export, Google Sheets sync.
- Working on: T5.7 owner WhatsApp alerts.
- Dev Convex deployment: `dev:frugal-mole-772` (`https://frugal-mole-772.convex.cloud`), project `michael-omale/parley`
- Seeded: 3 plans (`free`, `starter`, `growth`), 6 templates; seed is idempotent (inserted 9 → 0)
- Build: Vite + React + TS strict, Tailwind v4, React Router, Motion, Nivo, Convex + Convex Auth, convex-test + vitest, Playwright
- Google SSO is deferred by the user; email-code auth waits on Resend keys
- Known issues: AI keys (B3) are missing on dev, so widget answers escalate plainly instead of answering from facts; extraction, embeddings, and interview extraction are also off. Resend keys (B2) are missing, so handoff email reports Not configured. PDF/DOCX/image reading is not connected. URL reading is a basic fetch + HTML strip. Two QA bots share the name Maison Ola in dev. WhatsApp connection/sending and Paystack keys (B5/B6) are missing, so Phase 5 live checks are pending.

## Needs human
- [~] Google SSO deferred by the user (B1). Not needed for Phase 1.
- [ ] Set `AUTH_RESEND_KEY`, `RESEND_API_KEY` and a verified sender (B2). Blocks full T0.3 acceptance.
- [ ] Set `ENCRYPTION_KEY` (32 bytes, base64) on the dev deployment (B4). Needed before channel secrets (Phase 1/5).
- [ ] Set `ANTHROPIC_API_KEY`, `EMBEDDINGS_API_KEY`, `EMBEDDINGS_MODEL`, `EMBEDDINGS_API_URL`, `ANSWER_MODEL`, `EXTRACT_MODEL` (B3). Needed now for live Phase 1/2 checks.
- [ ] Confirm whether docs should stay at repo root or be moved to `docs/01-...` (TASKS/AGENTS refer to `docs/`).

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
