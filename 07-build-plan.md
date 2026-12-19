# 07. Build plan

Work strictly in order. A phase is done only when every acceptance criterion passes against the real Convex dev deployment using data created through the UI. Log deviations and decisions in `docs/DECISIONS.md`.

## Phase 0: Foundation (Convex first)
**Tasks**
1. Initialize repo per `02-architecture.md` section 1 and 2; add `.env.example`, `docs/DECISIONS.md`, CI script `npm run check`.
2. `npx convex dev`; configure Convex Auth (Google, email code via Resend).
3. Deploy the full schema from doc 03. Add `seed.ts` (plans, templates) and run it.
4. Implement `authz.ts`, `crypto.ts`, `ratelimit.ts`, `format.ts`, `ai.ts` (stubs wired to real providers via env, no fake responses).
5. Implement `userProfiles` creation on first sign-in, `workspaces.create`, `workspaces.current`, `workspaces.listMine`.
6. Build design tokens (both themes), the app shell (sidebar, header, command palette shell, mobile bottom bar, theme toggle), Login, and the connection banner. Shell shows the real user and real workspace.
7. Tests: authz matrix (member, non-member, viewer), crypto round-trip, rate limiter.

**Acceptance**
- A new user signs in with Google and with an email code and lands in the shell with their workspace.
- Cross-workspace access attempts are rejected in tests.
- Light/dark and desktop/mobile shells match doc 04 and 05 section 2.
- `npm run check` passes.

## Phase 1: Bots, sources, knowledge, review
**Tasks**
1. Onboarding (3 steps), `bots.*`, Bots list, `templates` application.
2. Sources: `createUrl`, `createText`, file upload (`generateUploadUrl`, `createFile`), status/progress model.
3. Ingestion: crawl, parse (PDF, DOCX), OCR for images, extraction, embeddings, dedupe, conflict detection. Run through workpool with retries.
4. Knowledge screen (folders, tree, group view, fact list, fact sheet, source rows with live progress, failure states).
5. Review deck with keyboard, touch, undo, bulk confirm.
6. Ledger writes for every knowledge mutation (`activity.log`).
7. Tests: ingestion state machine (queued → processing → ready/failed), extraction JSON validation, dedupe, status transitions, authz.

**Acceptance**
- Adding a real URL produces pending facts with evidence, visible live as progress advances.
- A PDF and a photo of a price list each produce facts.
- A bad URL, a login-walled page, and a JS-only page each show a friendly, actionable failure.
- Confirm/reject/edit/undo work by mouse, keyboard, and touch; counts in the sidebar update in realtime.
- Contradicting facts produce a conflict that can be resolved.

## Phase 2: Interview, answering, sandbox
**Tasks**
1. Interview engine and screen (coverage panel, chips, attachments).
2. Retrieval (vector + text + fusion), gate, decide, streamed answer, escalation (doc 06 sections 4 and 5).
3. Sandbox screen with inspector, persona/language/channel selectors, "Wrong?" flows, saved regression cases and **Run all**.
4. Personality and Rules screens (tone, languages, greeting, Proactivity Dial, avoid topics, escalate-on, business hours).
5. `usage` accounting and plan limit checks (enforced even before billing exists, using the free plan).
6. Tests: retrieval ranking, gating, escalation triggers, number post-check, injection attempts.

**Acceptance**
- With real facts, the sandbox answers correctly with source chips and shows the inspector.
- Questions outside the knowledge escalate instead of guessing; a price not in any fact is never stated.
- An injection attempt in a customer message or a crawled page does not change behaviour (tested).
- First sandbox exchange marks setup "tested" on the Overview checklist data.

## Phase 3: Widget, conversations, handoff, learning loop
**Tasks**
1. `widget/` build, `/widget/session` HTTP action, `widget.*` functions, origin allow-list, rate limits, heartbeat.
2. Widget customizer with live preview and install check.
3. Inbox (list, transcript, context panel), takeover, hand back, resolve, reply-and-learn.
4. Unanswered screen with grouping, answer-to-fact flow, dismissal.
5. Notifications (in-app) and email alerts for handoffs.
6. Basic Audience Sense (intent/persona in decide step; shown in inbox).
7. Channels screen (widget card).

**Acceptance**
- Embedding the snippet on a test page (a real static page, not a mock) opens a working widget; a customer question streams an answer.
- An unknown question escalates, collects contact, notifies the owner, and appears in Inbox and Unanswered.
- The owner answers once; the next identical question is answered by the bot using the new fact.
- Takeover pauses the bot; hand back resumes it.
- Disallowed origins cannot start sessions; rate limits are exercised in tests.

## Phase 4: Overview, insights, freshness, ledger, assistant
**Tasks**
1. `insights` rollups, Overview dashboard, Insights screen, estimates and method popovers.
2. Weekly digest (generation, email, in-app).
3. Freshness Check: scheduled re-crawl, diffing, stale and conflict flows, notifications.
4. Ledger screen with rollback.
5. Ask Parley (tools, proposals, apply/dismiss).
6. Setup checklist logic, usage card, command palette content (screens, bots, facts, conversations, actions).

**Acceptance**
- Overview and Insights numbers equal what raw tables imply (verified by tests on a controlled dataset created via functions, not seeds).
- Changing a source and re-crawling marks the old fact stale and proposes a new one.
- Rolling back a fact edit restores the previous state and logs the rollback.
- Ask Parley can answer "what did customers ask this week" from real data and applies a proposed fact only after Apply.

## Phase 5: WhatsApp, payments, leads
**Tasks**
1. WhatsApp: webhook, signature check, embedded signup connect flow, sending, window rules, status handling.
2. Catalog screen and product → fact mirroring.
3. Paystack payment links (owner key), webhook, Payments screen, "Create payment link" in the inbox, bot offers links in Sell mode.
4. Leads list, CSV export, Google Sheets sync.
5. Owner WhatsApp alerts (template-based, with fallbacks).

**Acceptance**
- A real WhatsApp test number receives a customer message and gets a grounded reply; the same conversation appears in the inbox.
- Webhook requests with bad signatures are rejected (tested).
- A payment link is created, paid in Paystack test mode, and the status flips to Paid via webhook.
- Leads export and Sheets sync produce correct rows.

## Phase 6: Billing, team, agency
**Tasks**
1. Billing: plans, Paystack subscription checkout, webhooks, usage meters, limit enforcement states, Billing screen.
2. Team: invites, roles, UI permission states.
3. Agency: client workspaces, switcher, white-label branding, share links, public report page.

**Acceptance**
- Upgrading and downgrading changes limits immediately; hitting a cap produces the documented graceful behaviour and notifications.
- A viewer cannot edit; an admin can; tests cover each function.
- An agency can create a client workspace, switch into it, and share a read-only report that exposes nothing else.

## Phase 7: Instagram, voice, languages, templates, marketing
**Tasks**
1. Instagram DMs.
2. Voice notes (transcription for WhatsApp and widget, interview).
3. Language evaluation sets for Pidgin, Yoruba, Hausa, Igbo; tune prompts from failures.
4. Template gallery with starter questions for each business type.
5. Full Audience Sense and Proactivity behaviours.
6. Landing and pricing pages in the same design language; PWA manifest and install prompt; empty/illustration polish; performance and accessibility audit.

**Acceptance**
- Instagram and voice work end to end on real accounts.
- Language tests report per-language pass rates; failing cases are listed in `DECISIONS.md` with next steps.
- Lighthouse: performance 85+, accessibility 95+, on the dashboard and landing page (mobile profile).
- Every screen in doc 05 exists and has all four states.

## Always-on engineering checklist
- No `any`; strict TypeScript; zod/`v` validation at every boundary.
- No unindexed queries; no unbounded `.collect()`.
- Secrets never reach the client; logs contain no PII or tokens.
- Each phase ends with: updated `.env.example`, updated docs where behaviour diverged, a tagged commit, and a short changelog entry.

## Open questions to resolve with the product owner (do not block; choose the safest default and log it)
Final plan prices and caps; domain and brand assets; WhatsApp Business verification timing; which LLM and embedding providers are used in production; data retention default.
