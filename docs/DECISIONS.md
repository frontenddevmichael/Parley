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

- **Icon style changed to clay** (`@withicons/react/clay`). Owner prefers clay over skeuo and soft3d.
- **Box shadows removed** from app UI by setting `--sh-1`, `--sh-2`, `--sh-btn`, `--sh-ink`, `--sh-inset`, `--sh-header` to `none` in `src/styles/tokens.css` (both themes). Focus ring (`--sh-focus`) retained.

- **Icon style changed to solid (filled)** (`@withicons/react/solid`). Owner wants filled icons instead of outlines/3D.

## 2026-12-20, Phase 6 usage limits
- **All plan limits go through `convex/lib/limits.ts` (`checkLimit`)** so usage queries, bot creation, page crawling, and future team invites share one rule and one message style ("Your plan includes N … Upgrade in Billing to add more."). Missing plan rows fall back to free defaults.
- **URL crawling counts pages after a successful fetch** (`usage.pagesCrawled` increments in `extractSource`) and refuses a new crawl/refresh when the current month is at `limits.pages`. A failed fetch does not consume a page.
- **Bot cap is enforced at `bots.create`**: free plan allows 1 bot. Existing tests that need two bots upgrade their test workspace first.

## 2026-12-20, Phase 6 billing screen
- **Billing has no invoice table in v1.** Paystack emails receipts and the subscription webhook keeps plan and renewal data in sync, so the Invoices card is a clear empty state that explains this. A stored invoice list can be added later if Paystack invoices are pulled in.
- **Checkout buttons stay disabled as "Not configured"** when `billing.billingConfigured` is false or the plan's `checkoutReady` is false; only owners and admins can start checkout. `billing.startCheckout` returns `authorizationUrl` and the screen redirects to it.
- **Billing sits in the Analyze sidebar group** next to Payments, and appears in the breadcrumb, command palette and mobile More sheet.

## 2026-12-20, Phase 6 billing backend
- **Paystack subscription plan codes come from env at seed time** (`PAYSTACK_PLAN_STARTER`, `PAYSTACK_PLAN_GROWTH`) because seed is the only config write path and codes only exist after the human creates plans in Paystack (B6). `billing.current` exposes `checkoutReady` so the Billing screen can show "not ready" until codes and the platform key exist.
- **Subscription webhooks are platform-signed** (`PAYSTACK_SECRET_KEY`) and routed through `parsePaystackSubscriptionEvent`; owner payment links keep the `metadata.botId` workspace-key path. `charge.success` with workspace metadata activates the plan; `subscription.disable` moves `workspaces.plan` back to `free`; `invoice.payment_failed` sets `status: "past_due"` and keeps the plan during the grace period.
- **Plan sync is idempotent** via `billingInternal.applyWebhook`/`enforce`; repeated events do not duplicate ledger activity. Additive schema indexes `by_paystack_subscription` and `by_paystack_customer` were added to `subscriptions`.
- **G5 was approved by the human replying "proceed"** after the gate report; live Phase 5 checks stay pending on B5/B6.

## 2026-12-20, Phase 5 owner alerts
- **Owner WhatsApp alerts are template-only** through `WHATSAPP_OWNER_TEMPLATE` (and optional `WHATSAPP_OWNER_TEMPLATE_LANG`, default `en_US`) with body values `[workspace name, question, inbox link]`. A free-form message cannot start a business-initiated WhatsApp chat, so no template means no WhatsApp send.
- **Fallback order for handoff alerts:** in-app notification always (per `notify.inApp`), then WhatsApp template to opted-in owners/admins with a number, then email through `handoffEmail.sendHandoffEmail` when any opted-in owner did not get WhatsApp (missing template, missing keys/channel, or Meta error). Meta errors also write a `systemEvents` warning with scope `owner.alerts`.
- **Owner alert settings live on the Channels screen's "Your owner alerts" card** for now, because the full Settings screen arrives in Phase 6. `users.updateNotify` stores the per-user number and prefs.

## 2026-12-20, Phase 5 leads
- **Google Sheets sync uses a Google Apps Script web app webhook** (`https://script.google.com/macros/s/<id>/exec`), stored encrypted in `channelSecrets` with `ownerRef: "sheets"`. This avoids a Google OAuth client and service account for v1; the UI explains how to deploy the web app. `syncToSheet` POSTs `{ source: "parley", syncedAt, rows }` and sets `syncedToSheetAt` only after the webhook returns 2xx.
- **Lead rows include the conversation's first customer message, bot name, and conversation status**; the Leads table status column mirrors the inbox status chip (Needs you, You, Resolved, Open). `syncedToSheetAt` appears as a small "Synced" marker.
- **Lead capture stays in the existing `conversations.updateContact` and `widget.captureContact` paths**; the doc inventory's `leads.upsertFromConversation` was not added as a separate unused internal mutation.

## 2026-12-20, Phase 5 payments
- **Owner Paystack keys live in `channelSecrets` with `ownerRef: "paystack"`**, encrypted with `ENCRYPTION_KEY`. `payments.saveKey` is an action because it verifies the key with a real `GET /balance` call before storing it.
- **Owner payment webhooks route by `metadata.botId`.** `POST /webhooks/paystack` loads that bot's workspace key, decrypts it, and checks the HMAC-SHA512 `x-paystack-signature`. Events without bot metadata use the platform `PAYSTACK_SECRET_KEY` (subscriptions arrive in Phase 6).
- **`payments.createLink` posts the URL into the conversation** as an owner message ("Pay here: …") and schedules WhatsApp delivery, so both the inbox and the customer see the link. Paid webhooks add a system line "Payment received: ₦X." and `payment.paid` ledger activity; repeated success events are ignored.
- **Payments is in the Analyze sidebar group** because the screen has no other natural entry point in the v1 nav spec.

## 2026-12-20, Phase 5 catalog
- **Each product keeps one mirrored confirmed fact in `facts` (`category: "products"`, `origin: "manual"`) linked by `products.factId`.** Upsert updates the same fact's statement (clearing its embedding so it re-embeds) or creates it when missing; remove deletes the product and its fact. Statement format: `<name> costs ₦X. <description>` or `<name> is currently unavailable. <description>`.
- **Catalog prices are entered in Naira and stored as integer kobo**; the form accepts `2500` or `2500.50` and rejects other input. Product image upload uses Convex storage with a 5 MB image-only guard on the client.
- **Catalog responsive layout**: table on `sm` and up, stacked cards on phones. There is still no border; the table uses tonal spacing only.

## 2026-12-20, Phase 5 connect
- **Connect uses Meta Embedded Signup with a server-side code exchange.** The browser loads the Facebook JS SDK (`connect.facebook.net/en_US/sdk.js`) only on the Channels screen when config exists, runs `FB.login` with the config ID, reads `phone_number_id` from the `WA_EMBEDDED_SIGNUP` message event, and calls the `channels/whatsapp.connect` action; the action exchanges the code with `META_APP_SECRET` and stores the encrypted token.
- **Platform config for WhatsApp**: `META_APP_ID`, `META_APP_SECRET`, `META_APP_CONFIG_ID`, `META_VERIFY_TOKEN`, `ENCRYPTION_KEY` (optional `META_GRAPH_VERSION`). Missing names are returned by the `overview` query (never values); the card shows "Not configured" and Connect is disabled until they exist.
- **Connect status flow**: `markConnectPending` sets `pending`, failure writes `error` with a readable message and a `whatsapp.connect` system event, success writes `connected` with the phone number label and logs `channel.connected` activity. Reconnect updates the same channel and secret rows.
- **Disconnect keeps the channel row** with `status: "disconnected"` and deletes the `channelSecrets` row, so webhook ingest still ignores messages for the old phone number id and the inbox reports WhatsApp as not connected.

## 2026-12-20, Phase 5 sending
- **The 24-hour window is measured from `conversations.lastCustomerMessageAt`** (new optional schema field, set by WhatsApp ingest) instead of scanning messages. `isWithinServiceWindow` in `convex/lib/whatsapp.ts` is the single rule for both actions and the UI.
- **Outbound replies are stored first and sent by an internal action.** `conversations.ownerReply` and `answer.respond` store the transcript row, then schedule `channels.whatsappInternal.deliverMessage`; failures write a system line in the transcript and a `systemEvents` warn. A rejected token marks the channel `error` with a readable message. Scheduling is skipped under vitest so tests stay deterministic.
- **Meta HTTP calls live in `convex/channels/whatsappApi.ts`** (not a Convex module) so payload builders and `sendWhatsAppPayload` can be unit-tested with a mocked `fetch`. Template sends store the transcript line `[Template: <name>]`.
- **Inbox shows the window state from `conversations.get`.** When the window is closed the owner sees the reason and can send an approved template (name + language); interactive template management is not part of v1.

## 2026-12-19, Phase 5
- **WhatsApp signature verification and payload parsing live in `convex/lib/whatsapp.ts`** as pure helpers (Web Crypto HMAC-SHA256). `convex-test` does not exercise http routes, so the handler calls `internal.channels.whatsappInternal.ingestMessage`; tests cover the helpers and ingest mutation directly, and the live webhook still needs a Meta app (B5).
- **The WhatsApp webhook ignores messages for an unknown or disconnected `phone_number_id`** and writes a `systemEvents` warn with no customer text. The handler returns 503 "WhatsApp is not configured." when `META_APP_SECRET` / `META_VERIFY_TOKEN` are missing, and 401 when the signature does not match.
- **Non-text WhatsApp messages are stored as plain notes** (for example "[Customer sent an image]") until media handling arrives in Phase 7.
- **Inbound WhatsApp messages in `owner` or `handoff` conversations** are stored and increment `unreadForOwner` without scheduling `answer.respond`; the owner reply flow comes with sending in T5.2.
- **Scheduling `answer.respond` from the WhatsApp ingest mutation is skipped under Vitest** (`process.env.VITEST === "true"`), same convention as source ingestion, so scheduled work does not outlive a test.
- **Phase 4 code (`insights`, `digest`, `activity` rollback, `assistant`, palette search and their screens) was already in the repo and covered by `tests/phase4.test.ts`.** TASKS.md was not updated for it; Phase 4 is left noted as implemented but not gated, and work continues at Phase 5 per the build plan.

## 2026-12-20, Phase 6 team
- **Team logic lives in `convex/team.ts`** (the schema doc lists invite functions under `workspaces`, but TASKS.md names `convex/team.ts`; kept the task file path and left the old `workspaces` functions untouched).
- **Invites expire after 7 days.** Re-inviting a pending address reuses the same invite row with a new token and role, so it does not use a second seat. Pending (unexpired) invites count toward the plan member limit, and accepting an invite re-checks the limit.
- **Invite email is sent by `internal.handoffEmail.sendInviteEmail`** scheduled from `team.invite`, following the handoff email pattern. When `RESEND_API_KEY` or `SITE_URL` is missing, no email is scheduled; the response has `emailConfigured: false` and the screen shows a copyable `/invite/:token` link instead.
- **An invite only accepts the invited email address.** `acceptInvite` refuses a signed-in user whose email differs from the invite email, and refuses expired or already-accepted invites. Existing members accepting an invite are marked accepted without a duplicate membership.
- **One owner per workspace** in v1: owner role cannot be invited, changed or removed. Admins can invite editors/viewers, change them and remove them, but cannot invite/make/change/remove admins. Nobody can change their own role or remove themselves.
- **`/invite/:token` is a standalone route outside AppShell** with a sign-in prompt when signed out.

## 2026-12-20, Phase 6 agency
- **Client health is derived only from real data**: no live bot -> "Needs setup"; a live bot plus open unanswered questions -> "Needs attention"; otherwise -> "Healthy". No fake scores.
- **`agency.createClient` runs only in an agency workspace** (`kind: "agency"`) for owners/admins. The caller gets a direct `owner` membership in the new client workspace, which also puts the client in `workspaces.listMine` for them. Client workspaces start on Free with a fresh subscription and usage row, plus an optional first draft bot.
- **Business workspaces can create an agency workspace from `/app/clients`.** It is named `<workspace> Agency` and becomes the default workspace. This makes agency mode reachable from the UI without a separate settings screen.
- **Workspace switching uses the existing `workspaces.setDefault` + `workspaces.current` path.** The switcher lists all memberships and client workspaces, and its footer item opens `/app/clients`.

## 2026-12-21, Phase 6 branding and share links
- **White-label is allowed when the workspace plan allows `whiteLabel`, or when the workspace's agency workspace plan allows it.** Client workspaces stay on Free, so a Growth agency unlocks branding for its clients without changing their plan. `agency.setBranding` and the logo upload URL both enforce this gate plus admin/owner role.
- **Branding applies to the widget footer and shared reports.** The widget config now returns `branding` (`name`, `accent`, `logoUrl`, `customDomain`) or `null`; when present the brand accent overrides the widget accent and the footer shows the brand name instead of "Powered by Parley".
- **Share link tokens are 64 random hex characters (32 bytes)**, scoped to one workspace and an optional bot that must belong to that workspace, with optional expiry of 1–365 days. Links are created by owners/admins on the Clients grid ("Share report"); the public report page arrives in T6.7.
- **Settings lives at `/app/settings`** with Workspace (name, timezone, average order value), Appearance (theme), Notifications, white-label (or a locked Growth plan state with a Billing link), and Data. Data export downloads real workspace JSON (`workspaces.exportData`, admin/owner). Deletion is a recorded owner request (`workspaces.requestDeletion`, requires typing the workspace name) that writes a system event and activity row; it does not delete data automatically.

## 2026-12-21, Phase 6 public report
- **`agency.clientReport` is public by token and returns a strict safe shape.** Invalid, empty or expired tokens, and missing workspaces, return `null`; the page shows "This report link is not valid". The result has only `businessName`, `branding`, `period`, `stats` and `topQuestions`. It never returns workspace or bot ids, members, leads, tokens, visitor details, or message transcripts. Sandbox conversations are excluded.
- **Report period is the last 30 days**, shown as UTC date labels (`from`–`to`). Stats: conversations created in the period; `resolvedByBot`; `handedOff` for conversations not resolved by the bot that are in `handoff` or `owner` status; `resolutionRate` as a 0–1 share or `null`. Top questions are the five most frequent normalized customer questions with counts, computed from message roles and bot decision metadata only.
- **Report branding comes from the client workspace, then its agency workspace.** This lets a Growth agency brand reports for client workspaces that stay on the Free plan.
- **`/r/:token` sits outside AppShell with no app chrome and no sign-in**, so clients can open it from a plain link. The page uses the design tokens and follows the stored/system theme.

## 2026-12-21, Phase 7 Instagram
- **Instagram webhooks share the Meta verification helpers.** `GET/POST /webhooks/instagram` uses `META_VERIFY_TOKEN` and `META_APP_SECRET` like WhatsApp. The parser accepts both `entry[].messaging[]` and `entry[].changes[]` (field `messages`) payload shapes, skips `is_echo` messages and non-message fields, maps attachments to `[Customer sent an attachment]`, and dedupes by message id.
- **Instagram connect uses Facebook Login for Business.** Config ID is `META_IG_CONFIG_ID` (falls back to `META_APP_CONFIG_ID`). The action exchanges the login code, then reads `instagram_business_account{id,username}` from `/me/accounts`. The channel keeps `kind: "instagram"`, `externalAccountId` = the Instagram professional account ID, display name `@username`, and the encrypted token in `channelSecrets`.
- **Instagram uses the same 24-hour service window helper** as WhatsApp. Out-of-window sends are refused before the Meta call; owner replies and bot answer delivery are blocked outside the window. Instagram has no template fallback in v1, so the Inbox shows only the closed-window notice.
- **Instagram sends text with `POST /{igAccountId}/messages` and a bearer token**, with a 1000-character limit. Error mapping covers code 10 / subcode 2534022 (window), token errors (401/190/102), unavailable user (551), and generic Meta detail.
- **Bot answers on Instagram are delivered by `instagramInternal.queueReply` → `deliverMessage`**, scheduled from `answer.respond`, the same pattern as WhatsApp. `conversations.get` returns a separate `instagram` window object so the Inbox does not treat Instagram as WhatsApp.

## 2026-12-21, Pricing deferred and OpenRouter models
- **Pricing page deferred.** The user asked to drop pricing for now and return to it later. T7.6 now covers the landing page only. No `/pricing` route or pricing link is added until the pricing task is picked up again.
- **OpenRouter chat models.** `OPENROUTER_API_KEY` is set on the dev deployment. The previously configured free model `nvidia/nemotron-3-ultra-550b-a55b:free` was degraded at the provider, so `ANSWER_MODEL` and `EXTRACT_MODEL` now use `nvidia/nemotron-3.5-lightning:free` (tested working). Free chat models have a 50 requests/day limit without paid credits.
- **Embeddings on OpenRouter.** No free embedding model is listed on OpenRouter right now, and the configured `nvidia/nemotron-3.5-embed-1b:free` is degraded. `text-embedding-3-small` works with the key in testing (1536 dimensions) but is a paid model, so live embeddings need a small OpenRouter credit balance or a separate embeddings key.

## 2026-12-21, Voice notes provider and media flow
- **Transcription uses Google Gemini** (`TRANSCRIBE_API_KEY`, `TRANSCRIBE_MODEL` default `gemini-3.5-flash-lite`) through the REST `generateContent` endpoint with inline audio. The dev deployment uses the same Gemini key as embeddings, set separately as `TRANSCRIBE_API_KEY`. If the key is missing, callers fail cleanly: WhatsApp/widget voice notes are stored with their audio and handed off plainly, and the interview shows a "not configured" error. No transcript is ever invented.
- **Audio limits are 5 MB and 120 seconds**, with accepted formats webm, ogg, mp3, mp4/m4a, wav, aac, flac, and amr. The widget records with MediaRecorder (ogg/webm/mp4 candidates) and uploads to Convex storage through `widget.createVoiceUpload`; `widget.sendVoice` validates the stored file's size and type.
- **WhatsApp voicenotes use Meta's media API**: inbound audio is downloaded with the channel token, stored in Convex storage, and linked on the customer message via `audioStorageId`; outbound owner voice notes upload to `/{phoneNumberId}/media` and send a `type: "audio"` payload with the returned media id.
- **Voice answers in the interview reuse the text extraction flow**: the transcript becomes the owner answer and the original audio stays on the interview turn for playback.

## 2026-12-21, Language evals and prompts
- **Eval sets live as test fixtures** in `convex/lib/languageEval.ts` (Pidgin, Yoruba, Hausa, Igbo; one answerable and one unknown case each). They are not product data. Scoring checks answerable/fact/language on decide, and grounding, required tokens, unseen Naira amounts, and plain escalation on answers.
- **Decide and answer prompts changed** to name Pidgin, Yoruba, Hausa and Igbo with example markers, to keep the customer language even when facts are English, and to refuse topics the facts do not mention. Live runner: `npx vite-node qa/language-eval.ts`.
- **First live run** (before prompt tuning, `nvidia/nemotron-3.5-lightning:free`) scored 1/8: pcm 1/2, yo 0/2, ha 0/2, ig 0/2 — the model misdetected languages and over-answered unknown cases. The post-change run is not measured yet: OpenRouter returned 429 `free-models-per-day` (50 free requests/day). Next steps: wait for the daily reset or add $10 OpenRouter credit, rerun the eval runner, and tune prompts further if Yoruba/Hausa/Igbo answerable cases still fail.

## 2026-12-21, Template gallery
- **Templates create a draft bot through `convex/templates.ts`** instead of reusing `bots.create` + `bots.applyTemplate` from the client. The mutation checks editor authz and the plan bot limit, sets `templateKey` (so the interview uses the template's starter questions), applies `defaultRules` when a template has them, and writes the standard `bot.created` activity row. Applying opens the bot's interview so starter questions are answered next.
- **Templates screen lives at `/app/templates`** and is linked from the Essentials sidebar group, breadcrumb, command palette and mobile More sheet. Seeded templates only; no new template content was invented.

## 2026-12-21, Audience Sense and proactivity
- **Audience fields use a small stable set.** Personas are `visitor`, `browser`, `buyer`, `customer`, `upset`, `other`; the decide prompt defines each one. Free-form model labels are normalised (e.g. "price-sensitive" → `browser`), and unknown/other values fall back to deterministic intent cues and message-based persona inference. Language falls back to Pidgin/Yoruba/Hausa/Igbo/English cues only when decide is missing or says `other`; a concrete model value always wins.
- **Escalations keep the same flow but store the audience.** `resolveAudience` runs before rules/threshold checks and again after decide; every escalation and answer path persists `intent`, `persona` and `language` on both the bot message meta and the conversation, so Inbox Sense and Sandbox "Why this answer" read the same values. Escalation wording, unanswered logging and owner alerts are unchanged.
- **Proactivity stays one dial (`answer`, `suggest`, `sell`)** with shared rules in `convex/lib/audience.ts`; the answer prompt includes only the rule for the selected mode, and all modes keep the grounding/unseen-price rules. "Sell" offers a next step from facts only and never pressures or discounts.
- **Streaming OpenRouter calls also send `reasoning: { enabled: false }`**, matching the non-streaming decide/extract calls, so reasoning tokens do not consume answer output.

## 2026-12-21, PWA and install prompt
- **No Vite PWA plugin.** `public/sw.js` is a small hand-written service worker: it caches only same-origin GET files under `/assets/`, `/icons/` and `/manifest.webmanifest` (cache-first). It never intercepts navigations, Convex/API calls, non-GET requests or other origins, which keeps customer data and mutations network-only and avoids stale or corrupt offline state.
- **Registration is production-only** (`import.meta.env.PROD`) and runs after window load; a failed registration is ignored because the app still works without asset caching.
- **Install UI appears only from the browser's real `beforeinstallprompt` event** (or stays hidden on unsupported browsers / standalone mode). The banner lives in `AppShell` and uses a cached `useSyncExternalStore` snapshot; dismiss hides it for the browser session only. No custom iOS instructions or fake prompt are shown.
- **Icons are generated by `qa/gen-icons.mjs`** as monochrome white P on `#0c0c0c` at 192, 512, the same 512 with maskable padding, and a 180 apple-touch-icon; the manifest uses `start_url` `/app` and `display: standalone`.

## 2026-12-21, Performance and accessibility audit (T7.8)
- **Lighthouse mobile runs use the production build** served by `vite preview` on 127.0.0.1:4173. `qa/lighthouse.mjs` launches Chrome with remote debugging, signs in through the real test login using `localStorage`, then runs Lighthouse against that port so authenticated dashboard pages are measured. Raw JSON and summaries are kept under `docs/qa/T7.8/`.
- **Muted text token adjusted for WCAG AA**: `--text-3` is now `#6b6b78` (light) and `#8b8b96` (dark), which clears 4.5:1 on canvas/surface backgrounds at 14px while keeping the same visual hierarchy.
- **Charts keep one accessible description**: Nivo's generated SVGs default to `role="img"` without a name, so charts are wrapped in a labelled `role="img"` element with the inner chart hidden from assistive tech (Pie/Bar), or given Nivo's `ariaLabel`/hidden inner wrapper. This removes all Lighthouse `svg-img-alt` failures (accessibility 100).
- **Local Geist only**: removed the Google Fonts `<link>` tags from `index.html`; `@fontsource-variable/geist` already bundles the same font, so the page no longer blocks on a third-party stylesheet.
- **`public/robots.txt` added** (allow all) so the preview server no longer returns the SPA HTML for `/robots.txt` (SEO 100).

## 2026-12-21, Dashboard refresh (Overview and app shell)
- **Stat cards follow the reference image the human dropped**: quiet label row, inset raised panel (`--bg-surface-2`) holding a 36px tabular numeral with a duotone icon top-right, a 1px `--hairline` rule, then a 12px caption. This replaces doc 04 §6 StatCard's delta chip + sparkline: the `spark` prop was removed from `KpiCard` (and `Spark` from ChartKit) so every card renders one shape, which cost Insights its two sparklines. Card padding/content was left alone after the human said "leave the card as is".
- **Essential links are a tab row in the top header** — Overview, Inbox, Unanswered, Ask Parley, Insights with live counts, centered horizontally in their own row under the breadcrumb (the human asked for them "in the middle of the top nav"). The sidebar's Essentials group was removed so the same destinations are not listed twice; the sidebar now holds the bot tree (Templates moved under BOTS, `+` opens `/onboarding` instead of being disabled) plus Analyze and Account groups. The profile position at the top of the sidebar holds the Parley logo with the collapse/expand toggle beside it, and sign-out moved into a new header account menu (avatar → name, email, Sign out). The tab row is hidden below `md`, where the mobile bottom tab bar already covers navigation.
- **"Conversations over time" is a stacked bar chart, not a line chart** (human instruction): hatched segment = conversations, solid ink = resolved by Parley, so the legend swatch and the bar fill are the same pattern as doc 04 §5's hatch language. `ChartKit.TrendBars` replaced `NivoTrend.tsx` (deleted); `TrendChart` stays for Insights. Nivo only renders def types `linearGradient | patternDots | patternLines | patternSquares`, so the hatch is a `patternLines` def (`rotation: 45`, `spacing: 5`, ink at 34%) applied through `colors` with a `useId`-scoped id. The chart fills its card (`height` omitted → 100%) instead of leaving dead space.
- **The range control stays in the Overview page header**, not in the chart card as doc 04 §6 puts it: it scopes the stat cards as well as the chart, so it belongs above both.
- **New Overview sections use existing data only** — the Summary ledger, Top questions and Channels read `insights.overview` fields (`resolvedByBot`, `handoffs`, `unanswered`, `avgFirstResponseMs`, `estMissedKobo`, `topQuestions`, `channelSplit`, `series`); the redundant `insights.chartSeries` query was dropped and "Waiting on you" now uses `conversations.needsCount` + `unanswered.workspaceOpenCount` so the count is not capped by the 5-row preview list. `channelLabel`/`CHANNEL_FILLS` moved to `src/lib/channels.ts` and `formatDuration` to `src/lib/format.ts` so Overview and Insights share them. No backend changes.
- **`--hairline` is used for internal 1px divider rules** (inside the stat card, between Summary rows) even though `tokens.css` comments "chart grids only; never used as a UI border" — doc 04 principle 1 asks for 1px hairlines at low opacity. It is never used to outline a card or a control.

## 2026-12-21, Brand mark and Ask Parley dock
- **The Parley mark is two offset half-discs** taken from the brand sheet, drawn as inline SVG (`src/components/ui/Logo.tsx`) with the front disc in `currentColor` and the back at 40% opacity so one component works on light, dark and inverse surfaces. The sidebar PNG and the login "P" badge were replaced by it, and the PWA/favicon PNGs were regenerated from the same mark (`qa/gen-icons.mjs`).
- **Ask Parley is a dock, not a page** (human instruction): a collapsible bottom-right window in the app shell, opened from the header tab, the mobile Ask tab and the command palette. `/app/ask` redirects to `/app` so old links still work. It reuses the existing `assistant.*` functions; no backend change.
- **`--sh-dock` is the single elevation token for floating surfaces**; the rest of the design system stays shadow-free, and there are no stacked shadows.

## 2026-12-21, Brand loader system
- **One loader, three variants** (`src/components/ui/Loader.tsx`), inline SVG of the mark's two half-discs with `role="status"` and an `aria-label`: `swap` (default; the halves trade places, 1.2s, `cubic-bezier(.65,0,.35,1)`, holding for the first and last 15%), `fill` (outlined mark revealed from the bottom by `progress` 0–1, 300ms ease-out, `useId`-scoped clip path), `talk` (both halves in ink, pulsing in turn, 1.4s, right half delayed 0.7s).
- **`--ink-3` is the new neutral token** for the right half of the mark (#9a9aa3 light, #70707a dark); the left half is `--ink`. No hardcoded colors in the component.
- **Reduced motion**: the global reduced-motion reset would flatten the animations, so the loader overrides it with a gentle whole-mark pulse (`parley-pulse`, 1.6s); `fill` keeps updating its level without a transition.
- **`PageLoader`** (`src/components/ui/PageLoader.tsx`) renders a 64px swap mark only after 300ms (`useDelayedFlag`, `src/lib/useDelayedFlag.ts`) so fast loads never flash, and the "parley" wordmark fades in 600ms later. It is used for the app's first load (auth check) instead of the old skeleton.
- **Usage map** (no spinners; skeletons stay for lists, charts and tables): `talk` at 16 inside submitting buttons and as the sandbox typing indicator; `fill` at 32 on source rows bound to the real `sources.progress` (done/total); `swap` at 32 for processing or queued sources with no known total.
- Keyframes live in `src/styles/tokens.css`, global and token-driven. The `/dev/kit` Loader section shows every variant at 16/32/64 in both themes with a live fill slider. This checkout has no `docs/04-design-system.md`, so the spec lives here and in the component docblocks.

## 2026-12-21, Generated avatars
- **`boring-avatars` 2.0.4 (MIT) is the avatar library**: 28 KB, React-first, deterministic SVG from a name, no network call. A thin `src/components/ui/Avatar.tsx` pins the Parley monochrome palette (one per theme) so avatars read the same in light and dark, and is used on template cards, team members, the sidebar account card and the header account button. Real user images (Clerk `imageUrl`) can replace it later without changing call sites.

## 2026-12-21, Clerk identity (migration off Convex Auth)
- **Clerk identities map onto the existing `users` rows**, not new ones: `clerkId` is an optional field with a `by_clerk_id` index, and a first sign-in links by verified email when the clerkId is not stored yet. Workspaces, memberships and profiles keep their `users._id`, so nobody loses their workspace. Full plan: `docs/CLERK-MIGRATION.md`.
- **The issuer decides which provider an identity belongs to.** `convex/lib/identity.ts` checks `identity.issuer` against `CLERK_JWT_ISSUER_DOMAIN` before treating a token as Clerk; otherwise it defers to Convex Auth. Convex Auth's `getAuthUserId` parses `issuer|subject` from any token, so without this check a Clerk subject (`user_...`) was returned as a Convex users Id and `db.get` failed with "ID wasn't valid base32".
- **Both auth providers stay configured until cutover.** `auth.config.ts` lists the Convex Auth site URL and the Clerk issuer domain, so existing sessions keep working and rollback is a frontend revert. The users table is `authTables.users` spread plus `clerkId`, rather than a replacement, for the same reason.
- **Clerk owns the sign-in screen**: the custom email-code/Google/test-login form was replaced by Clerk's `<SignIn>` (social buttons and divider hidden). The dev "test account" button is gone, so QA scripts must sign in with a Clerk test user; `qa/clerk-login.mjs` is the working example. This is a deliberate trade-off: Clerk gives MFA, device trust and user management we would otherwise have to build.
- **The identity link is written by `users.syncClerk` from the client** (via the `Provisioned` gate) for now; a Clerk webhook with `CLERK_WEBHOOK_SECRET` is the production follow-up. The email fallback makes the read path work before the link is persisted.
- **Phone sign-in was removed from the Clerk instance at the owner's request** (email and username only). The Clerk `convex` JWT template (`aud: convex`) is required for Convex to accept the token and was created via the Backend API.

## 2026-12-22, Sidebar rebuilt from scratch (owner request)
- **Deleted `src/app/Sidebar.tsx` and rebuilt it** in `src/app/sidebar/` (`Sidebar.tsx`, `SidebarRow.tsx`, `motion.tsx`) instead of refactoring the old two-part rail + panel. The sidebar is now one column: 264px expanded, 72px collapsed, with `AppShell` keeping the same props.
- **The top tab bar owns Overview, Inbox, Bots and Insights**, so the sidebar no longer repeats them. It holds the workspace header, search (`⌘K`), Ask Parley, the Bots tree (active bot expands to its nine sections with the review count), Analyze (Ledger, Payments, Leads), Account (Billing, Team, Clients, Settings), the usage card and the profile row.
- **Motion drives collapse and expand.** A Motion spring-free tween (240ms, design-system ease) animates the column width; labels blur-fade out on collapse and stagger back in (35ms each, capped at 8) on expand. Every section enters once on mount with blur + fade + rise. `prefers-reduced-motion` drops all blur and movement (opacity only, no width tween).
- **Active rows** keep the raised pill, `--sh-tab` outline shadow and a 2px accent bar at the left edge; icons sit in a fixed 52px cell so they stay centred in the collapsed rail, where `title` shows the label on hover.

## 2026-12-22, Bot lab wizard + sidebar trimmed (owner request)
- **The bot setup is rebuilt as a "Bot lab" page** (`src/features/lab/BotLab.tsx`, route `/onboarding` kept so old links still work; `src/features/onboarding/` deleted). It is a full page, not a centered onboarding card: a stage rail (Identity, Sources, Build) on the left, a workbench panel in the middle with a "Stage 0N of 03 · Draft · not saved" readout, and a live "Specimen" preview on the right that shows the bot name, type, learning sources and where it will start. Same mutations as before (`workspaces.create`/`update`, `bots.create`, `bots.applyTemplate`) and the same landing route.
- **Ask Parley and Ledger are removed from the sidebar** (`Sidebar.tsx`); Analyze now holds Payments and Leads. The floating Ask Parley dock and the command palette entries are unchanged, and `Sidebar` no longer takes an `onAsk` prop.

## 2026-12-22, Bot builder replaces the Bot lab wizard (owner request)
- **Deleted `src/features/lab/` and built the builder from scratch** in `src/features/builder/` (`Builder.tsx`, `sections.tsx`, `Preview.tsx`, `controls.tsx`, `draft.ts`). Route `/onboarding` opens it; `/onboarding?bot=<id>` opens an existing bot in the same builder.
- **Start gate then full builder.** The gate only asks for the bot name and business type, then creates the draft bot (and the workspace on first use) so every control saves to a real bot from then on. The builder has six sections — Identity, Personality, Rules, Knowledge, Widget, Launch — with autosave (450ms debounce on text, immediate on chips/toggles) and a Saved / Saving… / Not saved indicator. Existing workspace names are no longer overwritten by a new bot.
- **Knowledge is editable in the builder**: website, file upload, pasted text and the interview link, plus the live source list with status. Launch reads real bot data (confirmed facts, review queue, allowed domains, sandbox conversation) before Go live.
- **Live preview is the same frame as the controls**: name, logo, accent, greeting, tone sample, proactivity sample, sign-off and launcher position update instantly. Sample lines are labelled as samples. The preview input calls `sandbox.ask` for a real answer and warns before asking when the message matches an avoid topic or escalate phrase (same rule match as `forcedEscalation`).
- **New backend function `bots.updateName`** (editor role, trim, ≤80 chars) with authz tests in `tests/authz.test.ts`, because a bot could only be named at create time before.

## 2026-12-22, Minimal visual-first builder (owner request)
- **Builder restyled to a borderless, backgroundless canvas.** The six-section rail is now quiet text with progress dots (no card, no numbers), sections sit straight on `--bg-canvas` with large editorial headings, and fields are hairline-underlined instead of boxed. Chips are plain text until chosen. Only needed structure keeps a line: day rows, proactivity radios, sources, checks, and the preview stage.
- **Preview is the hero.** The live chat is a single borderless stage (one soft `--sh-stage` shadow, added per theme) with a soft aura tinted by the bot's accent colour; it updates live as tone, accent, greeting, logo and position change. Launcher sits under the stage at its real side.
- **Focus on borderless fields** shows as a thicker ink underline via `.line-field:focus-visible`, not the square outline box.
- **Quick search removed from the sidebar** because the top bar already has the search button and ⌘K / `/` shortcuts; the `onSearch` prop was dropped.

## 2026-12-22, Sidebar delete and builder start gate copy
- **Sidebar active item no longer uses an outlined chip** (no surface fill, no `--sh-tab` ring). Active state is ink text with the thin left bar only.
- **Bot delete added to the sidebar (`bots.remove`)** for owners and admins (editors and viewers are refused). The trash button sits at the right of each bot row; it opens a confirm dialog that names the bot and warns that sources, facts, chats, widget and channels are removed permanently. If the deleted bot was open, the app returns to `/app`.
- **Delete is a hard delete with cascade**: conversations and messages (audio storage too), widget sessions, unanswered questions, leads, payment links, products, channels and their encrypted secrets, sandbox cases, interview messages, digests, insights, top questions, share links, conflicts, facts, sources, old bot activity, bot logo and the bot row; one `bot.deleted` activity row is kept. Added additive `by_bot` indexes on `facts`, `conflicts`, `widgetSessions`, `unansweredQuestions`, `paymentLinks`, `digests` and `shareLinks` for the cascade.
- **Start gate copy**: heading is now one line, "Give your bot a name"; the explanatory paragraph was removed.

## 2026-12-22, Eight bot screens restyled (owner request)
- **Interview, Sandbox, Review, Personality, Rules, Catalog, Widget and Channels now follow the minimal, visual-first builder style**: no panel backgrounds or shadows except the chat/preview stages and the code block; hairline-underlined fields; chips are transparent until chosen; large editorial headings. They share `BotPageHeader` (`src/components/BotPageHeader.tsx`) and the controls in `src/features/builder/controls.tsx` (`Toggle` and `TagInput` gained an optional `disabled`). No Convex queries, mutations, actions or copy/aria labels changed.
- **Chat and preview screens use the same stage as the builder preview**: a rounded `--sh-stage` surface with an accent-tinted aura behind it (Sandbox, Widget preview); Personality keeps its sample conversation stage.
- **Review deck is focus mode without cards**: thin ink progress bar, large statement text, border-left evidence quote, underline edit fields, and the same keyboard/swipe/undo logic. Only the empty state was viewed in QA because the test bot had no pending facts.
- **Catalog uses a hairline table on `sm` and up and a borderless stacked list on phones**; Widget settings and Channels use hairline-divided sections with status dots instead of filled pills. Verified with Playwright at 1440×900 light/dark and 390×844 light: no horizontal overflow and no console errors on all eight routes (empty states for Review, Catalog and Sandbox).
