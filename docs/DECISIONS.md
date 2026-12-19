# Decisions log

One or two lines per non-trivial choice: decision, then reason.

## 2026-12-19, Phase 0

- **Docs live at the repo root** instead of `docs/01-...` to `docs/07-...`. The spec files were provided in the root; only `DECISIONS.md` and QA output live in `docs/`.
- **Pinned `@convex-dev/auth` to 0.0.81** (classic `convexAuth({ providers })` API). Newer 2.x uses a different component-per-method API that the docs do not describe.
- **Added `convex/auth.config.ts`** with `domain: process.env.CONVEX_SITE_URL` and `applicationID: "convex"`. Convex Auth needs it to verify issued tokens.
- **Generated `JWT_PRIVATE_KEY` and `JWKS` env vars** on the dev deployment with a local RSA key pair, because `npx @convex-dev/auth` is interactive. The private key was written with `--from-file` and is not in the repo.
- **Set `CONVEX_DEPLOYMENT=dev:frugal-mole-772` as a deployment env var on dev**, because `process.env.CONVEX_DEPLOYMENT` is not automatically present inside Convex functions. The dev-login guard requires `ALLOW_TEST_LOGIN=true` and that prefix; production must set neither.
- **Dev test login uses a `ConvexCredentials` provider (`test-login`)** plus `devAuth.assertTestLoginAllowed`. The mutation proves the guard; the provider mints the session for Playwright. It is only registered when `ALLOW_TEST_LOGIN=true` and the deployment starts with `dev:`.
- **Tests live in `tests/`**, not `convex/__tests__/`, because the Convex bundler includes every file under `convex/` and rejected `convex-test` (Node `crypto` import).
- **`convex/devAuth.ts` adds `clearTestRateLimit`** (internal, dev-guarded) to clear `authRateLimits` after repeated failed QA sign-ins during development.
- **Theme is stored in `localStorage` under `parley.theme`** for instant switching; `users.setTheme` stores the per-user preference in Convex for later sync with Settings.
- **Billing plans seeded** (free/starter/growth) are config seeds allowed by the brief. Workspace creation starts on `free`.
- **Overview screen shows only real data** (greeting, setup checklist from `workspaces.current`, zero stat cards, empty chart state). Full Overview and Insights arrive in Phase 4.
- **Mobile tab bar**: Home works; Inbox/Ask/Knowledge/More open the More sheet because those routes arrive in later phases. No dead links are rendered; future rows are disabled with a tooltip.

## 2026-12-19, Phase 1
- **Source ingest scheduling is skipped under Vitest** (`process.env.VITEST === "true"`), because convex-test rejects scheduled work that outlives a test transaction. Tests call `internal.sources.run` directly; the real app still schedules via `ctx.scheduler.runAfter`.
- **Fact edits create a new confirmed fact that supersedes the old one** and mark the old fact `rejected`; rollback restores the old fact to `confirmed` and rejects the newer one.
- **Conflict detection** uses embedding similarity (> 0.8 in the same category) then asks the extract model for a JSON contradiction verdict. If the verdict is malformed, the new fact stays pending.
- **URL reading** currently fetches the given page with a 10s timeout and strips HTML; robots.txt, multi-page following, Readability, and crawl limits are not implemented yet.
- **PDF/DOCX/image parsing** is not connected; uploads are stored and the source fails with a plain message telling the owner to paste the text. This keeps the "not configured" rule: no fake facts.
- **Fact extraction and embeddings are real provider calls** behind env vars. Without `ANTHROPIC_API_KEY`, `EMBEDDINGS_API_KEY`, `EXTRACT_MODEL`, or `EMBEDDINGS_MODEL`, a source fails with "AI is not configured".
- **Review deck bulk action** is "Confirm high confidence" across all pending facts (confidence >= 0.9), not per source. The per-source menu is noted as a follow-up.
- **Onboarding with "Just ask me questions"** routes to Knowledge because the Interview screen arrives in Phase 2.

## 2026-12-19, Phase 2
- **`answer.retrieve` lives in `convex/retrieval.ts`** as an internal action (doc 03 lists an internal query), because embedding and `ctx.vectorSearch` need an action context. Citations in the doc name the old module; logic is unchanged.
- **`sandbox.ask`, `sandbox.runCases`, and `interview.answer` are public actions.** They read the caller with `getAuthUserId(ctx)`, then pass the user id to internal `prepare` queries that run `requireBotAccessForUser`, because internal queries called from actions lose caller identity.
- **Internal helper mutations/queries live in `answerInternal.ts`, `sandboxInternal.ts`, and `interviewInternal.ts`** to avoid self-referential TypeScript type inference failures in Convex actions that call `internal.*` of their own module.
- **When a sandbox question fails because AI keys are missing**, the error is written as a plain bot message in the thread and the workspace `setup.tested` flag is not set. No fake answer is shown.
- **Tests for new Convex modules use `npx convex dev --once --typecheck=disable` first** when generated types for a new module do not exist yet, then a normal deploy to typecheck.
- **Sandbox test cases and interview answers were verified through tests and screenshots, not live model calls**, because B3 keys are missing.

- **Prompt data fencing uses `convex/lib/promptWrap.ts`.** It strips nested opening and closing tags with the same name before wrapping text in `<customer_message>`, `<facts>`, `<source>`, or `<owner_answer>`, so injected closing tags cannot break out of the data block. Source titles are sanitized separately.

## 2026-12-19, Phase 3
- **Widget session is created by `POST /widget/session` (HTTP action) only.** It checks `Origin` against `bot.widget.allowedDomains` before calling `internal.widgetInternal.createSession`. Public widget reads and writes use the opaque session token (`ws_` + 24 random bytes, 30-day expiry) and never expose the workspace or auth.
- **The widget pauses whenever the conversation is `handoff` or `owner`.** `widget.send` stores the customer message and increments the owner unread count, but does not call the model. `handBack` sets `open` so the bot resumes. This matches "takeover pauses the bot; hand back resumes it".
- **When AI keys are missing on a widget message, the widget escalates with the plain handoff line.** It does not show "AI is not configured" to customers. The conversation becomes `handoff`, the question is recorded in Unanswered, owners get an in-app notification, and a handoff email is attempted if Resend is configured.
- **Added optional schema fields/indexes:** `bots.widget.showSources` (the customizer toggle) and `conversations.by_workspace_lastMessage` (paginated Inbox ordering). All existing documents remain valid.
- **Reply-and-learn creates the fact from any owner reply while the toggle is on** (except resolved chats), not only when the status string is still `handoff`, because takeover changes the status to `owner` first.
- **Unanswered grouping merges identical normalized text until B3 embeddings exist.** Similar-question merging via embedding similarity (> 0.88) is noted as a follow-up when keys are set.
- **`handoffEmail.sendHandoffEmail` is best-effort.** Missing `RESEND_API_KEY` or `SITE_URL` returns `{sent:false, reason:"Email is not configured."}`; in-app notifications still work.

## 2026-12-19, UI redesign pass

- **Icon library changed from Phosphor to Hugeicons** (`@hugeicons/react` + `@hugeicons/core-free-icons`). Reason: owner wants a new, more beautiful icon family with a thin stroke; Hugeicons' stroke style matches the light Geist type. Wrapped in `src/components/icons.tsx` so call sites keep the same names.
- **Metrics library: Nivo** (`@nivo/core`, `@nivo/line`, `@nivo/bar`, `@nivo/pie`, `@nivo/tooltip`) trialed on Overview before migrating `ChartKit.tsx`. Reason: owner wants beautiful but functional metric visuals; Nivo gives more control than Recharts. Recharts stays as fallback until the trial passes.
- **Decorative UI: Aceternity components vendored** into `src/components/decor/` (copy-paste, no npm package). Reason: owner wants a UI library for visuals instead of hand-drawn elements. Curated to monochrome-safe pieces only; no gradients or glass on content surfaces.
- **Folder tiles no longer use the 5 spec-defined inline SVG illustrations.** Reason: owner asked to replace them with a library's folder/illustration set. Folder tiles now use Hugeicons folder icons with source-group tinted backgrounds.
- **Compact density tokens added** (smaller card padding, tighter grid gaps, smaller icon bubbles) for the "smaller cards, rich but not exhausting" direction.

- **Icon library changed from Hugeicons to @withicons/react (soft3d style)**. Reason: owner wants real-life, colored 3D icons instead of outline strokes. Wrapped in `src/components/icons.tsx` so call sites keep the same names; missing icons aliased (Info→InfoCircle, Instagram→Camera, Browser→AppWindow, ChartLineUp→ChartLine, CurrencyNgn→DollarSign, Flask→FlaskConical, Lightning→Zap, Plugs→Plug, SealCheck→BadgeCheck, Smiley→Smile, Warning→AlertTriangle, X→Close). Phosphor removed from Knowledge sidebar.
