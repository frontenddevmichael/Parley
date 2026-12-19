# 02. Architecture

## 1. Setup order (Convex before everything)
1. `npm create vite@latest parley -- --template react-ts`, install Tailwind, shadcn/ui, React Router, Motion, Recharts.
2. `npm i convex @convex-dev/auth @convex-dev/rate-limiter @convex-dev/workpool`.
3. `npx convex dev` → creates the dev deployment, writes `VITE_CONVEX_URL`.
4. `npx @convex-dev/auth` → configure Google and Resend email-code providers.
5. Deploy the **complete** schema from `03-convex-schema.md` immediately, including tables for later phases. Never redesign tables mid-build without a migration note in `DECISIONS.md`.
6. Add `convex/lib/authz.ts`, `crypto.ts`, `ai.ts`, `ratelimit.ts` before any feature code.
7. Only then build the app shell.

## 2. Repo layout
```
parley/
  AGENTS.md
  docs/                      (these documents, DECISIONS.md, reference/)
  convex/
    schema.ts  auth.ts  http.ts  crons.ts  convex.config.ts
    lib/ authz.ts crypto.ts ai.ts ratelimit.ts validators.ts format.ts
    workspaces.ts  bots.ts  sources.ts  facts.ts  conflicts.ts
    ingest/ crawl.ts parseFile.ts ocr.ts extract.ts embed.ts   ("use node" where needed)
    interview.ts  answer.ts  sandbox.ts  conversations.ts  unanswered.ts
    widget.ts  channels/ whatsapp.ts instagram.ts
    products.ts  payments.ts  leads.ts  insights.ts  digest.ts
    notifications.ts  activity.ts  assistant.ts  billing.ts  agency.ts  usage.ts
  src/
    app/ (router, providers, shell)      features/<area>/ (screens + hooks)
    components/ui/ (design-system primitives)   lib/ (format, theme, cn)
    styles/tokens.css
  widget/                    (separate Vite library build → public/widget.js)
```

## 3. Principles
- **Realtime by default.** Screens use Convex `useQuery`; no manual polling or refetching.
- **Queries and mutations are pure and fast.** Anything calling an LLM, crawler, parser, or third-party API is an **action** (`"use node"` only when a Node library requires it). Actions call `ctx.runQuery`/`runMutation` through `internal.*` functions.
- **Public vs internal.** Anything not called by the client is `internalQuery`/`internalMutation`/`internalAction`.
- **Indexes over filters.** Every list query uses `withIndex`. Add composite indexes as listed in schema. Paginate with `.paginate()`.
- **Money** is integer kobo. Format with one helper (`format.ts`). Dates are epoch ms, rendered in the viewer's locale and time zone (Africa/Lagos default).
- **Long jobs** (crawl, ingest, digest) run through `@convex-dev/workpool` with retries and a concurrency cap per workspace. Each job writes progress to its `sources` row so the UI shows live status.

## 4. Authentication and authorization
- Convex Auth: Google OAuth and email one-time code (Resend). WhatsApp-number sign-in is a later enhancement, not v1.
- On first sign-in, a mutation creates `userProfiles`, a workspace, and an `owner` membership.
- `authz.ts` exports: `requireUser(ctx)`, `requireMember(ctx, workspaceId, minRole)`, `requireBotAccess(ctx, botId, minRole)`. Roles: `owner > admin > editor > viewer`. Agency members access client workspaces through `agencyLinks` (see schema), resolved inside `requireMember`.
- Every public function starts with one of these helpers. No exceptions. Tests must prove a user from workspace A cannot read or write workspace B.

## 5. Public (customer-facing) surface
Customers are anonymous. The widget uses two layers:
1. **HTTP action `POST /widget/session`**: validates `Origin` against the bot's `allowedDomains`, rate-limits by IP, and creates a `widgetSessions` row with a random token. Returns `{ token, conversationId, config }`.
2. **Convex client functions** `widget.send`, `widget.history` (reactive), `widget.captureContact`: take `{ token, ... }`, verify the session, rate-limit by token and by bot, and never expose owner data.
Bot `publicKey` is public and non-secret; it only identifies the bot to `/widget/session`.

## 6. Secrets and encryption
Platform secrets: Convex environment variables only. Per-tenant credentials (WhatsApp access tokens, Instagram tokens, owner Paystack key, Google Sheets tokens) are encrypted with AES-GCM using `ENCRYPTION_KEY` before storage (`crypto.ts`: `encrypt`, `decrypt`), stored in `channelSecrets`, and decrypted only inside internal actions. Never return them to the client.

## 7. Data flows
**Ingestion.** `sources.create` (mutation) → schedules `ingest.run` (action via workpool) → fetch/parse → chunk to candidate text → `extract` (LLM, JSON) → `facts.insertPending` (with embeddings) → source status `ready` → ledger entry. Failures set `status: "failed"` with a human-readable `error`.

**Answering.** `answer.respond` (action): load bot and conversation → retrieve (vector + text search, confirmed facts only) → gate on score → decide (small JSON call: answerable, factIds, intent, persona, language) → stream answer into a `messages` row via throttled patches → record citations, confidence, latency, usage. Escalation creates/updates `unansweredQuestions` and a notification.

**Learning loop.** `unanswered.answer` (mutation) → creates a confirmed fact (`origin: "learned"`), links it to the question, posts the owner's reply into the conversation, schedules embedding, writes a ledger entry.

**Digest and freshness.** `crons.ts`: hourly sweep for due re-crawls; daily insights rollup; weekly digest generation (Monday 07:00 Africa/Lagos).

## 8. Rate limiting and cost control
`@convex-dev/rate-limiter`: per-session (widget), per-bot, per-workspace, and per-IP (session creation). Plan caps: conversations per month, pages crawled, bots. Enforce in `usage.ts` before LLM calls. When a cap is hit, the bot still answers from a short static "owner will reply" message and notifies the owner; it never silently fails.

## 9. Observability
Structured `console.log` with `{ fn, workspaceId, botId }`, no PII or secrets. A `systemEvents` table records failed jobs, webhook errors, and quota hits; the owner-facing UI shows only human-readable consequences (for example "We couldn't read this page").

## 10. Testing
`vitest` + `convex-test` for authz, ingestion state machine, escalation logic, billing limits. Playwright smoke test for sign-up → add source → review → sandbox. Run in `npm run check`.

## 11. Environments and deployment
Convex: `dev` (per developer) and `prod`. Frontend: Vercel, `VITE_CONVEX_URL` per environment. Widget bundle is built to `public/widget.js` and served from the frontend domain. Target widget size under 100 KB gzipped (it includes the Convex browser client).

## 12. Performance targets
First token under 2.5 s at p95 on the widget. Dashboard first paint under 1.5 s on mid-range Android over 4G. Lists virtualize beyond 100 rows. Images lazy-load. No layout shift on skeleton-to-content swaps.
