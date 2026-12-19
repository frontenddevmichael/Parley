# 05. Screens

Every screen reads and writes real Convex data. Every screen has: loading (skeleton shaped like the final layout), empty, error, and populated states, in light and dark, on desktop and mobile. Tokens and components are from `04-design-system.md`.

## 1. Route map
| Route | Screen | Phase |
|---|---|---|
| `/` | Marketing landing (signed out) | 7 |
| `/login` | Sign in or sign up | 0 |
| `/onboarding` | Business name, first bot, template | 1 |
| `/app` | Overview | 4 |
| `/app/ask` | Ask Parley | 4 |
| `/app/inbox`, `/app/inbox/:conversationId` | Conversations | 3 |
| `/app/unanswered` | Unanswered questions | 3 |
| `/app/insights` | Insights and digest | 4 |
| `/app/leads` | Leads | 5 |
| `/app/payments` | Payment links and orders | 5 |
| `/app/bots` | Bots list | 1 |
| `/app/bots/:botId/knowledge` (+ `/g/:group`, `/f/:factId`) | Knowledge | 1 |
| `/app/bots/:botId/sources/new` | Add sources | 1 |
| `/app/bots/:botId/review` | Review deck | 1 |
| `/app/bots/:botId/interview` | Interview | 2 |
| `/app/bots/:botId/sandbox` | Sandbox | 2 |
| `/app/bots/:botId/personality`, `/rules`, `/catalog` | Bot settings | 2, 3, 5 |
| `/app/bots/:botId/widget` | Widget customizer | 3 |
| `/app/bots/:botId/channels` | Channels | 3, 5, 7 |
| `/app/activity` | Ledger | 4 |
| `/app/team`, `/app/billing`, `/app/settings` | Account | 6 |
| `/app/clients` | Agency client workspaces | 6 |
| `/r/:token` | Public client report | 6 |

## 2. App shell
```
┌──────────────┬──────────────────────────────────────────────┐
│ ▣ Workspace ⌃│ ▤ Breadcrumb              ⌘K   🔔  ◐  (avatar)│
│ 🔍 Search ⌘K │──────────────────────────────────────────────│
│ Overview     │                                              │
│ Ask Parley   │          content (max 1120px)                │
│ Inbox     3  │                                              │
│ Unanswered 5 │                                              │
│ Insights     │                                              │
│ Leads        │                                              │
│ ─────────    │                                              │
│ BOTS      +  │                                              │
│ ▾ Maison Ola │                                              │
│    Knowledge │                                              │
│    Review 12 │                                              │
│    Sandbox   │                                              │
│    Widget    │                                              │
│    Channels  │                                              │
│ ┌──────────┐ │                                              │
│ │Usage card│ │                                              │
│ └──────────┘ │                                              │
│ Settings     │                                              │
└──────────────┴──────────────────────────────────────────────┘
```
Counts come from live queries (`notifications.unreadCount`, `facts.reviewQueue` count, `unanswered.list` open count). Bot tree items beyond Knowledge, Review, Sandbox, Widget, Channels (Personality, Rules, Catalog) sit under a "Settings" sub-group inside the bot. On mobile, the shell is the bottom tab bar (Home, Inbox, Ask, Knowledge, More); "More" opens a sheet with the rest of the nav, the bot switcher, and settings.

## 3. Screens in detail

### Login `/login`
Centered 400px card on a quiet canvas. Title "Sign in to Parley". Buttons: "Continue with Google" (secondary), then an email field and "Email me a code" (ink). Code entry: six single-digit cells with auto-advance and paste support. Errors inline ("That code has expired. Request a new one."). After first sign-in → `/onboarding`; otherwise → last workspace.

### Onboarding `/onboarding`
Three steps in a single centered card with a thin progress bar. (1) "What's your business called?" plus business type chips from `templates` (fashion, food, beauty, services, retail, other). (2) "How should Parley learn about it?" three large option tiles: Add my website, Upload files, Just ask me questions (interview). Multi-select allowed. (3) Creates workspace and bot (`workspaces.create`, `bots.create`, `bots.applyTemplate`) and routes to the first chosen path. Nothing is faked: the first bot row exists after step 3.

### Overview `/app`
```
Good morning, Amaka
┌ Setup (until done) ─────────────────────────────────────────┐
│ ✓ Add knowledge  ✓ Review facts  ○ Test in sandbox  ○ Go live │
└─────────────────────────────────────────────────────────────┘
┌ Conversations ┐ ┌ Resolved by Parley ┐ ┌ Waiting on you ┐ ┌ Estimated revenue recovered ┐
│   128         │ │   74%              │ │   6            │ │   ₦184,000                  │
└───────────────┘ └────────────────────┘ └────────────────┘ └─────────────────────────────┘
┌ Conversations over time ─────────────────────── 7d 30d 90d ┐
│  solid: conversations   dashed: resolved by Parley          │
└─────────────────────────────────────────────────────────────┘
┌ Needs you ──────────────────┐ ┌ Recent activity (Ledger) ────┐
│ handoffs + top unanswered   │ │ what Parley learned/changed  │
└─────────────────────────────┘ └──────────────────────────────┘
```
Data: `insights.overview`, `insights.chartSeries`, `conversations.list` (status handoff), `unanswered.list`, `activity.list` (limit 8), `workspaces.current` (setup flags). Setup card only shows while any flag is false; each step links to its screen. "Waiting on you" opens a merged list. Revenue card shows the "estimated" label and an info popover explaining the method. Zero-data state: stat cards show `0`, chart shows a flat baseline with the line "Conversations will appear here once your widget or WhatsApp is live."

### Ask Parley `/app/ask`
A centered conversation column (max 720px) with a composer pinned to the bottom. Suggestion chips above the composer, derived from state (e.g. "What did customers ask this week?", "Add a fact", "Why was the last handoff escalated?"). The assistant can propose actions rendered as **action cards** (e.g. "Add fact: Delivery is free above ₦20,000" with Apply and Dismiss). Nothing mutates until Apply. Applied actions are logged to the Ledger. Data: `assistant.thread`, `assistant.ask`, `assistant.applyAction`. The assistant tools are listed in doc 06.

### Inbox `/app/inbox`
Desktop three panes: list (340px) | transcript | context (320px).
- **List:** filter segmented control (All, Needs you, Open, Resolved), channel filter, search. Rows: avatar/initials, visitor label, preview, time, channel glyph, unread dot, status chip (`Needs you`, `Parley`, `You`). Realtime ordering by `lastMessageAt`.
- **Transcript:** bubbles per design system; bot messages carry SourceChips; escalation shown as a system line "Parley couldn't answer this and asked you." Header: visitor, channel, status, actions **Take over** / **Hand back to Parley** / **Resolve**.
- **Composer:** when status is `owner`, send is active; otherwise the composer shows "Parley is replying. Take over to reply yourself." with a Take over button. Sending posts via the conversation's channel.
- **Context panel:** visitor details and captured contact (editable), detected persona and language, facts used in the last answer (tap to open), lead status, payment links sent, "Create payment link".
- **Reply and learn:** when answering an escalated question, a checked toggle "Remember this answer" (default on) creates a confirmed fact.
Mobile: list screen → transcript screen (push), context in a bottom sheet.

### Unanswered `/app/unanswered`
List grouped by similar questions with a count badge ("Asked 4 times"). Each row expands inline: the question, example conversations, a text field for the answer, category select (auto-suggested), and buttons **Save answer** (ink) and **Dismiss**. Saving shows a toast "Added to knowledge" with Undo, and the row collapses. Bulk dismiss. Empty: "Nothing waiting. When Parley can't answer, it'll show up here."

### Insights `/app/insights`
Date range control. Tiles: conversations, resolution rate, handoffs, average first response, estimated recovered, estimated missed. Charts: conversations (solid) vs resolved (dashed); top questions (horizontal bars, answered vs unanswered); channel split; busiest hours (heat strip). Weekly digest card at top with the latest summary and "View previous digests". Every estimate has the method popover.

### Leads `/app/leads`
Borderless table: name, contact, bot, first message, date, status. Row click opens the conversation. Actions: Export CSV, Sync to Google Sheets (connect flow), search, filters. Empty: "Leads appear when a customer shares their contact."

### Payments `/app/payments`
Tabs: Links, Settings. Links table: customer, product, amount, status (`Pending`, `Paid`), created. Settings: connect Paystack (paste secret key; stored encrypted; verified by a test call), callback info. Empty states link to Catalog.

### Bots `/app/bots`
Grid of bot cards: name, status chip (Live, Draft, Paused), channels as small glyphs, facts count, "Waiting on you" count, **Open**, **Sandbox**. "New bot" tile. Card style follows Reference A's document cards.

### Knowledge `/app/bots/:botId/knowledge`
```
Knowledge base › Maison Ola                       [ Add source ] [ Review 12 ]
Folders
┌ Website ──┐ ┌ Documents ┐ ┌ Interview ┐ ┌ Learned from you ┐ ┌ Conflicts ┐
│ illust.   │ │ illust.   │ │ illust.   │ │ illust.          │ │ illust.   │
│ Website   │ │ Documents │ │ Interview │ │ Learned          │ │ Conflicts │
│ 24 facts·2│ │ 9 facts·1 │ │ 31 facts  │ │ 7 facts          │ │ 2 open    │
│ Synced 2h │ │ Synced 1d │ │           │ │                  │ │           │
└───────────┘ └───────────┘ └───────────┘ └──────────────────┘ └───────────┘
Recent activity (Ledger, this bot)
```
Left of the page content, the sidebar's TreeNav mirrors the groups with counts. Opening a group (`/g/:group`) shows its **sources** (title, URL, status, last synced, Refresh, Remove) above a **fact list**: statement, category chip, status, source chip; search; filters (status, category); inline edit; multi-select to reject or restore. A fact detail (`/f/:factId`) opens as a right-side sheet with statement, evidence, history, and "Where this was used" (recent answers citing it). Source failure shows an inline error row with a fix hint and **Try again**. The Conflicts group lists pairs side by side with "Use this one" on each, "Both are right (edit)", and "Neither".

### Add sources `/app/bots/:botId/sources/new`
Single page with three tabs: **Website** (URL field, page-limit note from plan, Crawl), **Files** (drop zone for PDF, DOCX, JPG/PNG; shows per-file progress), **Paste text** (title and text). After submit, route to Knowledge with the new source row showing a live progress bar (`done/total`). On completion the Review button count updates and a toast links to the deck.

### Review deck `/app/bots/:botId/review`
Full-screen focus mode: dimmed canvas, header with "12 of 34", a progress hairline, Close. Cards in the order: conflicts, pricing, returns, delivery, hours, the rest; within each, lowest confidence first. Controls and keyboard per the ReviewCard spec. **Edit** opens the card in an inline editor (statement text field plus category select) with Save and Cancel. A top-right menu offers "Confirm all high-confidence from this source" (confirmation dialog states the count). Finished state: large check illustration, "34 facts reviewed", buttons **Test in sandbox** and **Back to knowledge**. Data: `facts.reviewQueue`, `facts.confirm|reject|edit`. Undo restores the previous status via `facts.restore`.

### Interview `/app/bots/:botId/interview`
A conversation column. Parley asks one question at a time with 2 to 4 quick-reply chips plus free text, voice note, and attach (price list photo, PDF). Owner answers become confirmed facts immediately and appear as a subtle line under the answer ("Saved: Delivery in Lagos is ₦2,500"), clickable to edit. A right-side (desktop) or top (mobile) progress panel shows category coverage (Pricing, Delivery, Returns, Hours, Location, Contact) with filled states. Parley asks only about gaps given existing facts. "Skip this topic" and "Finish for now" are always available. Data: `interview.thread`, `interview.answer`.

### Sandbox `/app/bots/:botId/sandbox`
```
┌ Test chat ──────────────────────────┐ ┌ Why this answer ─────────────┐
│ persona ▾  language ▾  channel ▾    │ │ Decision: Answered           │
│  customer / bot bubbles             │ │ Facts used (tap to open)     │
│                                     │ │ Top match score  0.81        │
│ [composer]                          │ │ Persona: price-sensitive     │
│                                     │ │ Latency 1.4s · tokens        │
│ Reset   Save as test case   Wrong?  │ │ Not enough information? →    │
└─────────────────────────────────────┘ └──────────────────────────────┘
Test cases (regression)   [Run all]   pass/fail rows
```
**Wrong?** opens options: "Edit the fact used", "Add a missing fact" (inline form that creates a confirmed fact and re-asks), "This shouldn't be answered" (adds a rule). Saved test cases re-run with **Run all** and show pass/fail with diffs. Completing a first sandbox exchange sets `setup.tested`. Sandbox conversations are flagged `channel: "sandbox"` and never count toward usage or insights.

### Personality, Rules, Catalog
**Personality:** tone (four segmented choices with a live example line), languages (multi-select chips), greeting, sign-off, **Proactivity Dial** with preview. **Rules:** avoid topics (tag input), escalate on (tag input with suggestions), business hours editor (week grid), after-hours message. **Catalog:** product table with inline add/edit (name, price, availability, description, image); saved products mirror to confirmed facts; import from pasted list is a stretch task in Phase 5.

### Widget customizer `/app/bots/:botId/widget`
Left column settings: accent color (palette plus hex), logo upload, position, greeting, show sources toggle, allowed domains (tag input, required before going live). Right: live preview of launcher and panel with a device toggle (desktop, phone), wired to the same saved config. **Install** card: the one-line snippet with Copy and a **Check installation** button (uses `widget.heartbeat` data: shows "Seen on yourshop.ng 4 minutes ago" or "Not detected yet"). Going live requires at least one confirmed fact and one allowed domain; the UI explains whichever is missing.

### Channels `/app/bots/:botId/channels`
Three cards: Website widget (status from heartbeat), WhatsApp (Connect → Meta embedded signup; states: Not connected, Pending approval, Connected with number, Error with fix hint), Instagram (same pattern). Each card shows last activity and a Disconnect action.

### Ledger `/app/activity`
Full-width feed with filters (bot, actor, action type) and date grouping (Today, Yesterday, This week). Entries with `before/after` show **Roll back** (only for fact edits and status changes), confirmation dialog states exactly what will change. Parley's actions use the Parley mark.

### Team, Billing, Settings
**Team:** member table, invite by email with role select, pending invites, remove. **Billing:** current plan card, usage bars (conversations, pages, bots), plan comparison, Paystack checkout, invoices list. **Settings:** workspace name, time zone, average order value (feeds revenue estimates, with explanatory text), notification preferences (email, WhatsApp alerts, in-app), theme, export and delete data.

### Agency `/app/clients`
Client workspace grid (name, bots, conversations this month, health chip), "Add client workspace", per-client "Open" (switches workspace context) and "Share report" (creates a `shareLinks` token). White-label settings (name, logo, accent, custom domain) live in Settings and apply to the widget footer and public report. Public report `/r/:token`: read-only page with the client's logo, period stats, top questions, and resolved vs handed-off, no navigation chrome.

### Notifications
Bell popover (desktop) and a Home-tab banner (mobile): list from `notifications.list`, grouped by day, each row links to its `href`, "Mark all read".

### Widget (customer) 
See design system section 10. Flow: open → greeting → customer types → streamed answer with optional SourceChips → if escalated: "I'll check with the team. What's the best way to reach you?" inline contact card (name, phone or email) → confirmation line → later owner replies appear live in the same thread. Returns visitors resume their conversation via the session token in `localStorage`.

## 4. Cross-cutting UI behaviours
- **Optimistic UI** for confirm/reject/edit and owner replies; rollback with a toast on failure.
- **Connection banner** when Convex is disconnected: slim bar at the top, "Reconnecting…", actions queue.
- **Toasts** always offer Undo for destructive-ish actions.
- **Deep links** everywhere: notification hrefs, ledger entries, activity targets.
- **Permissions in the UI:** viewers see read-only controls (disabled with tooltip "Ask an admin"). Never hide a control that exists for others without explanation.
- **Locale:** `en-NG` formatting for dates and numbers; Africa/Lagos default time zone.
