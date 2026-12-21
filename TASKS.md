# TASKS.md

Work top to bottom. One task per loop. Format: `[ ] ID: task. Verify: command or check.` "Gate" tasks end a phase and require human approval (`docs/08-autonomy-protocol.md` section 8). Phases 3 to 7 are summarized; expand them in detail at the previous gate. Spec references point to docs in `docs/`.

## Phase 0: Foundation (Convex first)
- [x] T0.1 Scaffold Vite + React + TS (strict), Tailwind, shadcn/ui, React Router, Motion, Recharts; `.env.example`; `npm run check`, `dev`, `build`, `test` scripts. Verify: `npm run check` and `npm run build` pass.
- [x] T0.2 Initialize Convex (`npx convex dev`; if it needs a login, stop and ask the human). Wire `ConvexProvider`. Verify: app renders and a trivial query round-trips.
- [ ] T0.3 Convex Auth with Google and email code (Resend). Missing keys → logged in `BLOCKERS.md`; email code and Google buttons show a "Not configured" state. Verify: sign-in works for every provider whose keys exist.
- [x] T0.4 Deploy the full schema from doc 03 and `seed.ts` (plans, templates). Verify: `npx convex dev --once` succeeds; seed is idempotent (run twice).
- [x] T0.5 `convex/lib`: `authz.ts`, `crypto.ts`, `ratelimit.ts`, `format.ts`, `validators.ts`, `ai.ts` (real provider calls, env-driven). Verify: unit tests for crypto round-trip and `format` (₦ from kobo).
- [x] T0.6 Authz tests (member, non-member, viewer; cross-workspace denial) with `convex-test`. Verify: tests pass.
- [x] T0.7 `userProfiles` + `workspaces.create/current/listMine` and first-sign-in bootstrap. Verify: test creates user → workspace + owner membership.
- [x] T0.8 Design tokens (both themes), Geist font, theme provider (system/light/dark), base primitives from doc 04 section 6 (Button, Chip, Card, Input, Skeleton, Toast). Verify: a `/dev/kit` route (dev only) renders every primitive in both themes.
- [x] T0.9 Desktop app shell per doc 05 section 2: sidebar (workspace switcher, search, nav, usage card placeholder wired to real `usage`), header with breadcrumb, command palette shell. Verify: qa shots 1440 light and dark.
- [x] T0.10 Mobile shell: top bar and floating bottom tab bar with unmistakable active state, "More" sheet. Verify: qa shots 390 light and dark.
- [~] T0.11 Login screen per doc 05, with real auth and error states. Verify: qa shots; failed code shows inline error.
- [x] T0.12 Dev-only test login (doc 08 section 7), Playwright setup, `qa:shots`, `qa/routes.json`. Verify: `npm run qa:shots` produces 4 PNGs for `/app`; test proves test-login refuses without the flag.
- [ ] T0.13 Connection banner and 404/error boundary screens. Verify: offline toggle shows banner.
- [ ] G0 GATE 0: run `/gate`. Acceptance: doc 07 Phase 0.

## Phase 1: Bots, sources, knowledge, review
- [x] T1.1 `bots.create/list/get/updateX/setStatus/applyTemplate` with `publicKey` generation. Verify: tests incl. authz.
- [x] T1.2 Onboarding (3 steps) per doc 05. Verify: new account → onboarding → bot row exists → lands in `/app/bots/:id/knowledge`.
- [x] T1.3 Bots list screen. Verify: qa shots; empty and populated.
- [x] T1.4 `sources` table functions and the status/progress state machine (`queued → processing → ready | failed`). Verify: state-machine tests.
- [ ] T1.5 `ai.ts` embeddings and completion calls; `ingest/extract.ts` with strict JSON validation and retries (doc 06 section 2). Verify: test with a recorded real-model response fixture stored in `convex/__fixtures__` (fixtures only in tests).
- [~] T1.6 Pasted-text source end to end: create → extract → pending facts with embeddings and dedupe. Verify: add text through the UI, see pending facts in the DB via a dev query.
- [~] T1.7 URL crawl per doc 06 section 9, with friendly failures. Verify: a real public page works; bad URL, login wall, and empty JS page each show distinct errors.
- [ ] T1.8 File upload (`generateUploadUrl`), PDF and DOCX parsing. Verify: a real PDF and DOCX produce facts.
- [ ] T1.9 Image OCR through the vision model. Verify: a photo of a price list produces facts.
- [x] T1.10 Add-sources screen (3 tabs) with live progress. Verify: qa shots; progress updates in realtime.
- [x] T1.11 Knowledge screen: folder tiles with illustrations (5 SVGs), tree nav counts, activity feed (doc 05). Verify: qa shots light and dark.
- [x] T1.12 Group view: sources list with refresh/remove, fact list with filters and search, pagination. Verify: qa shots; filters work.
- [x] T1.13 Fact sheet and inline edit (edit creates a new fact that supersedes the old). Verify: tests for supersede chain.
- [~] T1.14 Review deck per doc 04/05 with keyboard, touch drag, undo, bulk confirm. Verify: Playwright test drives the deck with keys; qa shots at 1440 and 390.
- [~] T1.15 Conflict detection and resolution UI. Verify: two contradicting facts produce a conflict that can be resolved.
- [x] T1.16 Ledger writes on all knowledge mutations; `activity.list`. Verify: tests.
- [~] T1.17 Live sidebar counts (review queue, unanswered placeholder wired to real query returning 0). Verify: confirm a fact, count drops in realtime.
- [ ] G1 GATE 1: run `/gate`. Acceptance: doc 07 Phase 1.

## Phase 2: Interview, answering, sandbox
- [~] T2.1 Retrieval (vector + text + fusion) `retrieval.retrieve`. Verify: ranking tests on controlled facts created via functions. Fusion and gate unit-tested; live vector search needs B3 keys.
- [~] T2.2 `answer.respond`: gate, decide, streamed answer, post-check for unseen amounts (doc 06 section 5). Verify: tests for grounding and escalation. Grounding/gate unit-tested; quota escalation tested; live calls need B3 keys.
- [x] T2.3 Injection-resistance tests (customer message and source text). Verify: tests pass.
- [~] T2.4 Sandbox screen: chat, selectors, streaming bubbles with source chips. Verify: qa shots. Screen and not-configured state verified; live streaming wait on B3 keys.
- [~] T2.5 Answer inspector panel and "Wrong?" flows. Verify: fix-a-fact flow changes the next answer. Panel and flows built; next-answer change needs B3 keys.
- [x] T2.6 Regression cases: save, run all, pass/fail. Verify: tests.
- [x] T2.7 Interview engine (doc 06 section 3) and `interview.*`. Verify: tests for coverage and next-question logic.
- [~] T2.8 Interview screen with chips, coverage panel. Verify: qa shots; answers appear as confirmed facts. Screen and skip topic verified; extraction and attachments wait on B3 keys.
- [~] T2.9 Personality screen. Verify: tone change alters the next sandbox answer. Screen saves; answer change needs B3 keys.
- [~] T2.10 Rules screen (avoid topics, escalate-on, hours). Verify: rule triggers escalation in sandbox. Screen saves; rule helper unit-tested; sandbox trigger needs B3 keys.
- [x] T2.11 `usage` counters and plan-limit checks. Verify: tests.
- [ ] G2 GATE 2: run `/gate`. Acceptance: doc 07 Phase 2.

## Phase 3: Widget, conversations, handoff, learning loop
- [x] T3.1 `/widget/session` + origin checks + rate limits. Verify: live HTTP 200 for allowed origin, 403 for disallowed; session limit configured; send rate limit tested.
- [x] T3.2 Widget bundle (Shadow DOM) with Convex client. Verify: `npm run build:widget`; opened on a test page and sent a message.
- [~] T3.3 `widget.send/history/captureContact/heartbeat`. Verify: tests pass; live answers need B3 keys.
- [x] T3.4 Customizer with live preview and install check. Verify: qa shot; heartbeat shows "Seen on 127.0.0.1". Logo upload UI built but not exercised.
- [x] T3.5 Conversations list and transcript. Verify: tests + qa shots.
- [x] T3.6 Takeover, hand back, owner reply. Verify: tests for pause/resume and system lines.
- [x] T3.7 Context panel with editable contact, persona/language, facts, lead status. Verify: qa shots.
- [x] T3.8 Unanswered screen and answer-to-fact, dismiss, bulk dismiss. Verify: tests + qa shots. Similar-question grouping uses normalized text until B3 embeddings exist.
- [x] T3.9 Reply-and-learn toggle. Verify: test creates a confirmed learned fact and closes the question.
- [~] T3.10 In-app notifications and handoff emails. In-app done (popover, mark all read, tests). Email needs B2 keys and returns "Email is not configured".
- [~] T3.11 Basic Audience Sense in decide step. Persona and language shown in inbox; decide step needs B3 keys.
- [x] T3.12 Channels screen (widget card). Verify: qa shots; WhatsApp and Instagram show Not connected.
- [ ] G3 GATE 3: run `/gate`. Acceptance: doc 07 Phase 3. Live answer streaming and "answered after one reply" wait on B3 keys.

## Phase 4: Overview, insights, freshness, ledger, assistant
T4.1 `insights.rollupDaily` + queries. T4.2 Overview screen. T4.3 Insights screen. T4.4 weekly digest. T4.5 freshness (re-crawl diff, stale, conflicts). T4.6 ledger screen + rollback. T4.7 Ask Parley with proposed actions. T4.8 setup checklist logic. T4.9 command palette content. G4 gate.
(Implemented and covered by `tests/phase4.test.ts`; not yet checked off or gated.)

## Phase 5: WhatsApp, payments, leads
- [x] T5.1 WhatsApp webhook (`GET/POST /webhooks/whatsapp`): verify token challenge, `X-Hub-Signature-256` check, payload parsing, dedupe by `channelMessageId`, bot lookup via `channels.by_external`, conversation create/reuse, store message, schedule `answer.respond`. Verify: tests in `tests/phase5.test.ts` (signature, challenge, parser, ingest, dedupe, paused, unknown number).
- [x] T5.2 WhatsApp sending and 24-hour window rules (`channels/whatsapp.ts` `sendMessage`/`sendTemplate`): text inside the window, template outside it, clear window-closed error in the UI. Verify: mocked Meta API tests for in-window, out-of-window, and template sends.
- [x] T5.3 WhatsApp embedded signup connect flow: store the access token encrypted in `channelSecrets`, channel status transitions with human-readable errors, Disconnect. Verify: tests for authz and not-configured state; Channels card states.
- [x] T5.4 Catalog screen and product → fact mirroring (`products.list/upsert/remove`). Verify: upsert and remove update the mirrored confirmed fact; tests + qa shots.
- [x] T5.5 Paystack payment links: encrypted owner key, `payments.createLink`, `POST /webhooks/paystack` signature check and paid update, Payments screen (Links, Settings), "Create payment link" in the inbox. Verify: HMAC webhook tests, mocked Paystack initialize, status flips to paid.
- [x] T5.6 Leads list, CSV export, Google Sheets sync. Verify: tests for rows and `syncedToSheetAt`; qa shots.
- [x] T5.7 Owner WhatsApp alerts (approved template, email and in-app fallback). Verify: tests for template send, fallback when template or keys are missing.
- [x] G5 GATE 5: run `/gate`. Acceptance: doc 07 Phase 5. Live WhatsApp and Paystack checks wait on B5/B6 keys. (Human replied "proceed" after the gate report.)

## Phase 5: WhatsApp, payments, leads
T5.1 WhatsApp webhook + signature check. T5.2 sending and window rules. T5.3 embedded signup connect flow. T5.4 catalog screen + mirroring. T5.5 Paystack links + webhook. T5.6 payments screen. T5.7 leads list, CSV, Sheets sync. T5.8 owner WhatsApp alerts. G5 gate.

## Phase 6: Billing, team, agency
- [x] T6.1 Billing backend: `plans` + Paystack subscriptions + webhooks. Files: `convex/billing.ts`, `convex/billingInternal.ts`, `convex/http.ts` (`POST /webhooks/paystack` subscription branch using platform `PAYSTACK_SECRET_KEY`), `convex/lib/paystack.ts`. Functions: `billing.current` (plan, subscription, usage, plan list), `billing.startCheckout` (action, owner/admin authz, initializes Paystack subscription transaction with `plans.paystackPlanCode`, sets callback URL), `billing.usage`, internal mutation `billing.enforce`. Webhook events: `charge.success`, `subscription.create`, `invoice.payment_failed`, `subscription.disable`; update `subscriptions` (`status`, `renewsAt`, `paystackSubscriptionCode`) and `workspaces.plan`; state transitions are idempotent. Done means: webhook signature tests, plan switch tests (up/down changes limits), mocked Paystack initialize test, authz tests (viewer/editor forbidden, owner allowed). Verify: `npx convex dev --once`, `npm run check`. Live checkout waits on B6.
- [x] T6.2 Usage meters and limit enforcement states. Files: `convex/usage.ts`, `convex/lib/limits.ts`, tests. `usage.check` reads plan limits (conversations, pages, bots, members); graceful cap behavior: over conversation cap escalates and notifies owner (already in `answer.respond`), bot create over cap returns a clear plan-limit error, page crawl stops at `limits.pages`, member invite over `limits.members` is refused. Add Settings/Billing meter data. Done means: tests for each limit at/over cap and for downgrade lowering limits immediately. Verify: `npm run check`.
- [x] T6.3 Billing screen `/app/billing`. Per doc 05: current plan card, usage bars (conversations, pages, bots), plan comparison from seeded `plans`, Paystack checkout button with loading/error states ("Not configured" when platform key is missing), invoices/payment history list from subscription webhook records if stored, otherwise a clear empty state. Sidebar/breadcrumb/palette entries. Done means: screenshot in light and dark desktop + mobile; checkout call mocked in tests. Verify: qa shots, `npm run check`.
- [x] T6.4 Team and invites. Files: `convex/team.ts`, `convex/handoffEmail.ts` (invite email via Resend, Not configured state when keys absent), `src/features/team/Team.tsx`, route `/app/team`. Member table with role select, invite by email with role, pending invites with expiry, remove member (owner protected, cannot remove self if last owner), accept-invite flow using `invites.by_token`, emits invite email when Resend key exists. Enforce role rules (owner/admin can invite/edit; editor/viewer cannot) and plan member limit. Done means: tests for each function's authz, invite accept/expiry, remove, role change; qa shots; invite email tested with fetch mock and Not configured fallback. Verify: `npm run check`, qa shots.
- [x] T6.5 Agency clients and workspace switcher. Files: `convex/agency.ts`, `convex/agencyInternal.ts`, `src/features/clients/Clients.tsx`, route `/app/clients`, workspace switcher in AppShell. `agency.clients` (grid data: bots count, conversations this month, health chip), `agency.createClient` (creates client workspace with `agencyId`, owner membership for caller, free subscription, optional initial bot), switch workspace context, `workspaces.listMine` includes agency client workspaces. Viewer/editor/non-agency authz tests. Done means: tests for create/switch/deny; qa shots light/dark desktop + mobile. Verify: `npm run check`, qa shots.
- [x] T6.6 White-label branding and share links. Files: `convex/agency.ts` (`setBranding`, `createShareLink`), `src/features/settings/Settings.tsx` (workspace name, timezone, average order value, notification prefs, theme, export/delete data, white-label fields name/logo/accent/custom domain when plan allows `whiteLabel`), `src/features/clients/Clients.tsx` ("Share report" action). Branding applies to widget footer and public report; logo uses Convex file storage; share link tokens are random, scoped to one workspace/bot, optional expiry. Done means: tests for `setBranding` authz/plan gate, widget config returns branding, share link token unguessable and scoped; qa shots. Verify: `npm run check`.
- [x] T6.7 Public report page `/r/:token`. Files: `src/features/report/Report.tsx`, route `/r/:token`, `convex/agency.ts` query `clientReport` (public via token, returns only safe report fields: branding, period stats, top questions, resolved vs handed-off; never tenants, secrets or raw transcripts). No app chrome. Handle invalid/expired token with a plain "This report link is not valid" state. Done means: tests prove nothing else is exposed; qa shots light/dark desktop + mobile. Verify: `npm run check`, qa shots.
- [x] G6 GATE 6: run `/gate`. Acceptance: doc 07 Phase 6. Live Paystack subscription checks wait on B6. (Human replied "proceed" after the gate report.)

## Phase 7: Instagram, voice, languages, templates, marketing
- [x] T7.1 Instagram DMs. Files: `convex/channels/instagram.ts`, `convex/channels/instagramInternal.ts`, `convex/channels/instagramApi.ts`, `convex/http.ts` (`GET/POST /webhooks/instagram`), `src/features/channels/Channels.tsx` Instagram card (connect flow, status states, disconnect). Webhook verify-token challenge and `X-Hub-Signature-256` check, payload parse, dedupe by `channelMessageId`, bot lookup via `channels.by_external`, conversation create/reuse, store message, schedule `answer.respond`, owner replies with 24-hour window rules, encrypted token in `channelSecrets`, clear error states when Meta config is missing. Done means: webhook/signature/ingest/dedupe/paused/unknown-account tests, send window rules with mocked Meta API, connect authz tests and Not configured fallback, qa shots of the Channels card. Live checks wait on B5. Verify: `npm run check`, qa shots.
- [x] T7.2 Voice notes. Files: `convex/lib/transcribe.ts` (env-driven provider with Not configured state), `convex/channels/whatsappInternal.ts` (download inbound audio, transcribe, store text + `audioStorageId`), `convex/channels/whatsapp.ts`/`whatsappApi.ts` (send voice note as media), `convex/widget.ts` + `widget/src/main.ts` (record/upload audio, playback), `convex/interview.ts` (voice answers), transcript audio playback in `src/features/inbox/Inbox.tsx`. Done means: transcription helper tests with mocked provider, inbound WhatsApp audio stored with transcript and escalation fallback when keys are missing, widget voice upload authz/validation tests, interview voice answer creates facts/answers via existing flow, qa shots of inbox audio state. Live transcription waits on B3. Verify: `npm run check`, qa shots.
- [x] T7.3 Language eval sets and prompt tuning. Files: `convex/lib/languageEval.ts` (or `convex/languageEval.ts`), eval sets for Pidgin, Yoruba, Hausa and Igbo stored as test fixtures (not product data), `tests/languageEval.test.ts`, prompt tweaks in `convex/lib/answerCore.ts`, optional Settings/Insights panel if doc 05 calls for it. Done means: tests report per-language pass rates, a failing case is fixed by prompt change or recorded in `docs/DECISIONS.md` with next steps; no mock answers; live model runs wait on B3. Verify: `npm run check`.
- [x] T7.4 Template gallery. Files: `convex/templates.ts` (`list` public/authorized by workspace, `apply` using existing bot template flow), `src/features/templates/TemplateGallery.tsx` or bot onboarding/template step in `src/features/onboarding/Onboarding.tsx` and `src/features/bots/`, route/sidebar entry if doc 05 specifies one. Seeded templates only (`fashion`, `food`, `beauty`, `services`, `retail`, `other`); applying a template creates a draft bot with its starter questions/rule defaults. Done means: tests for list/apply authz and template bot fields, empty/loading/error states, qa shots light/dark desktop + mobile. Verify: `npm run check`, qa shots.
- [x] T7.5 Full Audience Sense and Proactivity. Files: `convex/lib/answerCore.ts` (audience persona/language/intent detection and prompt use), `convex/lib/audience.ts` if shared, `convex/answer.ts`/`answerInternal.ts` (persist persona/language/intent meta, proactivity modes `answer`/`suggest`/`sell`), `src/features/inbox/Inbox.tsx` and `src/features/sandbox/Sandbox.tsx` (show persona/language/intent), `src/features/settings/Personality.tsx` (Proactivity dial). Done means: tests for persona/language/intent detection helpers and each proactivity mode's decision/prompt behaviour; escalation unchanged; UI shows meta; live next-answer changes wait on B3. Verify: `npm run check`, qa shots.
- [ ] T7.6 Landing page (pricing page deferred by the user until later). Files: `src/features/marketing/Landing.tsx`, route `/` in `src/App.tsx`, shared public layout with no app chrome. Pricing page and `/pricing` route are deferred; no dead `/pricing` link until it is built. Copy follows doc 04 section 9; no fake testimonials or mock stats. Done means: qa shots light/dark desktop + mobile, links to login/onboarding work, no dead routes. Verify: `npm run check`, qa shots.
- [ ] (Deferred) Pricing page `/pricing` with seeded plans via a public query. The user asked to drop pricing for now and return to it later.
- [ ] T7.7 PWA and install prompt. Files: `public/manifest.webmanifest`, icons, service worker registration (Vite PWA plugin only if added with a reason in `docs/DECISIONS.md`), `src/lib/pwa.ts`, install prompt UI in the app shell. Done means: manifest and icons served by the build, install prompt appears where the browser supports it and stays hidden otherwise, no offline data corruption, build passes. Verify: `npm run check`, `npm run build`.
- [ ] T7.8 Performance and accessibility audit. Files: audit notes in `PROGRESS.md`; fixes across touched screens, `index.html`, charts/loading boundaries as needed. Lighthouse mobile profile on the dashboard and landing page; fix or log the top issues. Done means: performance 85+ and accessibility 95+ on both pages with measurements recorded, keyboard focus visible, labels present, reduced motion respected. Verify: Lighthouse measurements plus `npm run check`, `npm run build`.
- [ ] G7 GATE 7: run `/gate`. Acceptance: doc 07 Phase 7. Live Instagram and voice checks wait on B5/B3.
