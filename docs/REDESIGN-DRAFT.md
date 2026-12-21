# Redesign draft (2026-12-21)

A draft, not yet built. Scope: Billing, Team, Clients, Templates, every bot feature except Knowledge (Interview, Sandbox, Review, Personality, Rules, Catalog, Widget, Channels), the top-nav screens except Overview (Inbox, Unanswered, Insights) and the notifications popover.

**Status:** P0 and most of P1 are implemented (P0: Review inside the shell, Channels copy, Inbox single empty state, Billing consolidated current plan, notifications popover anchored with motion and an empty state. P1: Templates search + compact cards + one create action, Rules hours disclosure with a weekday shortcut, Personality sample-reply preview + segmented proactivity. Sandbox was reviewed and already has the inspector and test-case panel this draft asks for, so it was left as is). P2 remains proposals.

Rules applied throughout: **HCI best practices** (recognition over recall, visible system status, one primary action per region, forgiving errors, keyboard paths), **visuals over text** (meters, chips, icons, previews instead of paragraphs), **minimal but not under-telling** (every removed word is replaced by a visual or a tooltip that still explains), **compact but not choked** (one idea per card, 14px body, 12px captions, 24px card gaps).

---

## Foundations shared by every screen

1. **One page header pattern:** breadcrumb (xl+), 24px title, one 14px subtitle that says *what this screen is for*, and the page-level action on the right. No screen gets two titles.
2. **One primary action per screen**, rendered dark (`--ink`). Secondary actions are surface buttons or icon buttons; destructive ones are text buttons in `--danger`.
3. **Numbers become meters.** Any "x of y" gets a donut or segmented bar in the same visual language as the sidebar usage card. A bare number stays only when there is no total.
4. **Empty states get an icon, one headline, at most one sentence, and one action.** No empty state explains a third thing.
5. **Status is a chip, not a sentence.** `Draft`, `Live`, `Not configured`, `Open` are chips with a dot; explanations become a tooltip or one muted line.
6. **Forms are rows, not walls.** Label above a 40px field, one field per row on mobile, 2–3 per row on desktop, and the Save action sits in a sticky footer when a page has more than one section.
7. **Motion is the existing blur-fade:** route content fades once (`BlurFade` keyed by pathname), staggered children use `Stagger`/`Reveal` at 0.03–0.06s. No motion on data updates, only on mount and on disclosure.
8. **Warnings are human.** Environment variable names never appear in customer-facing copy; the UI says what is missing and who can fix it.

---

## Billing

**Now:** current-plan card with three 1px usage lines, an invoices card with a large empty state, and three tall plan cards (one per plan) with checklists and "Not configured" buttons.

**Problems:** the current plan is stated three times (header, card, plan grid chip); usage lines have no scale; plan cards are mostly checklist; the only primary action is disabled without a next step.

**Redesign:**
- Header strip: `Free plan · ₦0/month`, renewal date, and a `Manage plan` button (Paystack portal) on the right.
- Usage as three compact meters (donut + `x of y` + reset date), the same donut as the sidebar. Conversations, pages crawled, bots.
- Plans as one comparison table on desktop (3 plan columns × feature rows) with the current plan column tinted and one CTA per column; stacked cards on mobile.
- Invoices: a 3-column table (date, amount, status chip) with a download icon; empty = one muted line with a receipt icon, not a 200px card.

## Team

**Now:** invite card (email, role select, big button), members card, pending-invites card.

**Problems:** seats are plain text; the invite row is the tallest thing on the page; there is no visible way to change or remove a member once invited.

**Redesign:**
- Header: `Team`, subtitle, and `1 of 2 seats` as a tiny meter on the right.
- Invite as one compact row: email input (flex-1) + role select + dark icon button (`+ Invite`), with the 7-day expiry as a tooltip.
- Member rows: initials avatar, name + email, role chip, and a `…` menu (change role / remove). Owner row pinned first with a lock chip.
- Pending invites as slim rows with a `Revoke` text button; no separate card when empty.

## Clients

**Now:** a full card with a folder icon, a four-line explanation, and `Create agency workspace`.

**Problems:** it explains a concept instead of showing it, and it looks like an error.

**Redesign:** keep the one-action empty state but compress it to icon + `Clients live in an agency workspace` + one line + primary button, plus a secondary `How agencies work` that opens a short help popover. When an agency exists: a grid of client workspace cards (name, plan chip, bots count, last activity) with a `New client` dashed card, and the workspace type as a chip in the header rather than a paragraph.

## Templates

**Now:** bot-name input, then six cards each with a category, four question chips and `Use template`.

**Problems:** dense and repetitive; no way to filter; six identical primary buttons.

**Redesign:**
- Slim sticky name field: `Bot name (optional)` inline with a search/filter row of category chips (All, Retail, Food, Beauty, Services…).
- Card: icon + name + one-line description + the first two questions with `+2 more` on hover/focus, then a quiet `Use template` that only goes dark on hover/focus-within.
- Selecting a card highlights it and shows one sticky footer action (`Create draft bot`), instead of six buttons.

## Bot features

### Interview
**Now:** question bubble, huge empty space, composer with Record and send, `Skip this topic`, Coverage panel listing topics as `Open`.

**Problems:** the question reads as a chat message but the input is a separate island; coverage is text-only; the empty space is the main visual.

**Redesign:** a real transcript (question, answer, next question) with the composer pinned at the bottom; a `Question 3 · Pricing` caption; Coverage as a progress rail (one segment per topic, filled as facts are confirmed, count `2/6`), clicking a topic jumps to it; Record as a mic icon inside the composer; `Skip` next to Send.

### Sandbox
**Now:** persona/language/channel selectors as chips, a large play area, Save as test case / Wrong?, and a right column with `Why this answer` and `Test cases`.

**Problems:** the inspector column is empty most of the time; the selectors look like tags; the send button is a gray square.

**Redesign:** chat on the left with streaming bubbles and source chips under each answer; the right column becomes a live inspector that fills as you ask (intent, persona detected, facts matched, decision) plus a test-case list with pass/fail dots and `Run all`; persona/language/channel become icon+value selects in one toolbar; `Save test case` / `Mark wrong` as a small toolbar under the last answer; dark circular send button.

### Review
**Now:** outside the app shell, a centered `Nothing to review` empty state.

**Problems:** the only bot screen without the shell/navigation; a dead end.

**Redesign:** render inside the shell (timeline stays visible). The deck becomes a focus mode: one fact card at a time (`3 of 12`), source snippet, and Confirm / Edit / Reject; keyboard `Y / N / E`; the empty state keeps the check icon with `Test in sandbox` and `Back to knowledge`.

### Personality
**Now:** one long card: tone chips, language chips, greeting/sign-off inputs, three proactivity cards, Save.

**Problems:** no feedback for what the choices do; proactivity is three text blocks; the card never ends.

**Redesign:** two columns on desktop: settings on the left (Tone segmented, Languages toggles with an `Auto-detect` note, greeting/sign-off as two inputs, Proactivity as a 3-stop control with a single line per stop), and a sticky `Sample reply` preview on the right that re-renders as tone/greeting change. Save in a sticky footer.

### Rules
**Now:** topics-to-avoid input, handoff triggers with quick-add chips, seven identical `Monday…Sunday` rows, after-hours message, Save.

**Problems:** the week list is seven closed rows of dead space; the two `Add` buttons are plain text; nothing summarizes what the bot will do.

**Redesign:** avoid-topics and handoff keywords become chip collections (type + Enter, `×` to remove, suggestions as ghost chips). Business hours collapse to a summary (`Mon–Fri 9:00–17:00`) that expands into a compact grid with time inputs and a `Closed` toggle per day, plus `Copy Monday to weekdays`. After-hours message as a 3-row textarea. Sticky Save.

### Catalog
**Now:** `Add product` in the header and again in the empty card, with two sentences of explanation.

**Problems:** duplicate primary action; text-heavy empty state.

**Redesign:** one CTA. Empty state: small product illustration, `No products yet`, one line, `Add product` + `Import CSV` as secondary. With products: a table (thumbnail, name, price, availability toggle, `…`), inline editing, and search when there are more than ~8.

### Widget
**Now:** a tall settings column (accent, position, greeting, sources checkbox, logo, domains) and a static preview; `Draft` chip and a `Go live` button that is disabled, with a bullet "Before you go live" list.

**Problems:** the preview does not react; the requirements are a text list; the button gives no reason.

**Redesign:** sticky, interactive preview (click the bubble, type into the mock field) with a desktop/mobile toggle. Settings grouped under small section labels; accent swatches as round swatches with a ring on the selected one and a custom color input; domains as removable chips. Requirements become a checklist card whose rows turn to a check as each is satisfied, and `Go live` explains the first unmet item on hover.

### Channels
**Now:** three large channel cards (widget, WhatsApp, Instagram) and an owner-alerts card; warnings name `META_APP_CONFIG_ID` / `META_IG_CONFIG_ID`.

**Problems:** raw env-var names in customer copy; `Connect` is a text link; each card is mostly empty.

**Redesign:** channel rows: channel glyph, name, status chip, one-line description, and a real `Connect` button on the right (or `Settings` when connected); the setup note becomes `Setup needed by an admin` with a `Copy details` action for the admin. Owner alerts become a compact form (phone input + two switches + Save). Add an `Add channel` tile for future channels.

## Top nav

### Inbox
**Now:** two cards; left has segmented filters, search, channel select; both have empty text.

**Problems:** two empty states for one empty situation; toolbar is three stacked rows; `Unanswered questions` is an underlined link.

**Redesign:** one card, split on desktop: toolbar (tabs with counts, inline search, channel filter as an icon menu), list rows (initials avatar, name, snippet, time, unread dot, channel glyph), detail pane (header, transcript, composer). Empty = a single state across both panes with `Connect a channel` and `Test in sandbox`. Mobile: list only, detail as a sheet; `j/k` to move, `Enter` to open.

### Unanswered
**Now:** a big card with one centered line.

**Problems:** under-telling; no path forward.

**Redesign:** same list/detail language as Inbox, or a compact table (question, bot, age, `Answer` inline). Empty: question icon, `Nothing unanswered`, one line, and `Test in sandbox`. Header shows the open count.

### Insights
**Now:** weekly digest card, `Set your average order value` form card, six verbose stat cards, then charts.

**Problems:** configuration sits above the data; cards are label + number + caption; the digest is a sentence.

**Redesign:** sticky toolbar with the range segmented control and an export icon. A hero strip of three headline numbers with sparklines, then charts (conversations/resolutions, channel split, top questions) before any settings. AOV becomes an inline editable value in the revenue card (`₦12,500 ✎`) with a hint tooltip. The digest becomes one line (`Next digest Monday`) with `View last digest`.

## Notifications popover

**Now:** an unanchored floating card at the top-right with a title, `Mark all read`, and `No notifications yet.`

**Problems:** it looks detached from the bell; the empty state says nothing; no motion.

**Redesign:** anchored popover with a small caret under the bell, 360px wide, blur-fade in. Header: `Notifications` + a quiet `Mark all read` icon button. Rows: unread dot, icon, title, 2-line body, relative time; hover surface. Empty: bell icon, `You're all caught up`, and one hint (`Handoffs and invites show up here`). Close on outside click and Escape; on mobile it becomes a bottom sheet above the tab bar.

---

## Rollout order

| Priority | Work | Why first |
| --- | --- | --- |
| P0 (done) | Review inside the shell, Channels copy, Inbox unified empty state, Billing single source of truth, notifications popover | Inconsistency, leaked env names, duplicated states |
| P1 (done) | Templates grid, Rules chips + hours disclosure, Personality preview, Sandbox inspector | Highest text-to-visual gain |
| P2 | Catalog table, Widget interactive preview, Interview transcript, Insights reordering, Team/Clients polish | Larger builds, same direction |
