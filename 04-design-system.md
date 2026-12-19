# 04. Design system

Parley should feel like a premium Apple-style product: calm, spacious, tactile, quiet. Futuristic quality comes from layout, depth, and motion, not from color effects.

## 1. Reference descriptions (authoritative)
**Reference A: dark dashboard.** Near-black rounded app frame. Left sidebar is darker than the main canvas. Top of sidebar: a workspace switcher (logo mark, name, chevrons) in a soft rounded container. Below: search with a `/` key hint, then nav rows with thin outline icons; the active row sits in a slightly lighter rounded pill. A divider, then a folder list with small colored folder glyphs and disclosure triangles, then "Create folder". At the bottom of the sidebar: a dismissible upgrade card (icon tile, title, two muted lines, a full-width secondary button). Main area: breadcrumb-style page header with icon, a large greeting, stat cards (muted label, very large numeral, a soft illustration on the right half), a chart card (solid line with diagonal-hatch fill beneath it and a dashed comparison line), and a row of document cards (folder illustration, avatar stack with count, title, muted description, Share and Edit actions). Surfaces are layered tonal grays with hairline edges and generous radii. Text hierarchy is white for titles, mid-gray for labels.

**Reference B: light knowledge base.** Soft white canvas, pale gray sidebar. Workspace switcher with initials tile, name, and "12 members". A search field with a ⌘K chip. Nav rows with outline icons and right-aligned count badges. A "Knowledge base" section header with a plus button and a tree of folders (disclosure arrows, colored folder glyphs, counts right-aligned, indented subfolders joined by a thin vertical guide line; selected row is a white raised pill with a hairline border). Header: breadcrumb "Knowledge Base › General Knowledge". Content: large "Folders" heading and large tactile folder tiles (3D-style illustrations, one selected with a pale tinted background, status chip such as "Updated 2h", avatar chips), each with a centered title and muted meta line. Below: "Recent Activity" feed with avatar initials, a sentence with the actor and the file name in bold, and an inset quoted comment block.

**What Parley takes from both:** tonal layering instead of borders, workspace switcher at top-left, search with key hint, nav with counts, a tree for knowledge, large numerals, restrained charts, an activity feed, soft rounded cards, and one dismissible usage card at the sidebar bottom.

## 2. Principles
1. **Tone before lines.** Separate surfaces with tonal steps and 1px hairlines at low opacity. Avoid heavy borders.
2. **One accent, used sparingly.** Primary buttons are solid ink (near-black in light, near-white in dark). The accent marks live status, the active nav indicator, focus rings, and the chart line.
3. **Big numerals, quiet labels.** Numbers carry weight; labels recede.
4. **Space is the luxury.** Generous padding. Never crowd a card.
5. **Depth from restrained shadow**, never from stacked drop shadows.
6. **Motion confirms actions.** Soft, short, staggered. No decorative idle motion.
7. **Illustrations only where they teach:** five source-type folder illustrations, empty states, the widget launcher. Nothing else.

## 3. Tokens (`src/styles/tokens.css`)
Use CSS variables; Tailwind reads them. Theme via `[data-theme="light"|"dark"]`, default follows `prefers-color-scheme`.

| Token | Light | Dark |
|---|---|---|
| `--bg-canvas` | `#FFFFFF` | `#111113` |
| `--bg-sidebar` | `#F6F6F7` | `#0B0B0C` |
| `--bg-surface` | `#FFFFFF` | `#18181B` |
| `--bg-surface-2` | `#F3F3F5` | `#202024` |
| `--bg-sunken` | `#EEEEF1` | `#0E0E10` |
| `--hairline` | `rgba(0,0,0,.07)` | `rgba(255,255,255,.07)` |
| `--text-1` | `#111113` | `#F4F4F5` |
| `--text-2` | `#5C5C66` | `#A1A1AA` |
| `--text-3` | `#8E8E99` | `#70707A` |
| `--ink` (primary button bg) | `#111113` | `#F4F4F5` |
| `--ink-text` | `#FFFFFF` | `#111113` |
| `--accent` | `#0E8F63` | `#46D39A` |
| `--accent-soft` | `rgba(14,143,99,.10)` | `rgba(70,211,154,.14)` |
| `--warn` | `#B7791F` | `#E3B04B` |
| `--danger` | `#C2410C` | `#F0805A` |
| `--info` | `#52525B` | `#A1A1AA` |

Source-group tints (folders, chips; muted, never saturated): website `#6B7FA8`, documents `#A88B6B`, interview `#8C7AA8`, learned `#0E8F63`, conflicts `#B7791F`. Dark mode lifts each ~12% lightness.

**Radius** (use `corner-shape: squircle` where supported, else border-radius): `--r-xs 8`, `--r-sm 12`, `--r-md 16`, `--r-lg 22`, `--r-xl 28`. Cards `lg`, inputs and buttons `sm`/`md`, sheets `xl`, avatars full.

**Elevation** (borderless cards use these): 
- `--sh-1`: `0 1px 2px rgba(0,0,0,.04), 0 1px 1px rgba(0,0,0,.03)` (dark: `0 1px 0 rgba(255,255,255,.04) inset`)
- `--sh-2`: `0 8px 24px rgba(0,0,0,.07)` (dark: `0 8px 24px rgba(0,0,0,.45)`)
- Raised selected row: `--sh-1` plus 1px hairline.

**Spacing:** 4px base. Page gutter 32 (desktop), 20 (mobile). Card padding 24 (desktop), 18 (mobile). Section gap 32.

## 4. Typography
Family: **Geist** (Google Fonts) for everything, fallback `-apple-system, "SF Pro Text", system-ui, sans-serif`. Tabular numerals (`font-variant-numeric: tabular-nums`) for all figures. No monospace labels. No all-caps labels.

| Role | Size / line | Weight | Tracking |
|---|---|---|---|
| Display (greeting, empty states) | 34 / 40 | 600 | -0.02em |
| Title (page heading) | 24 / 30 | 600 | -0.015em |
| Heading (card title) | 17 / 24 | 600 | -0.01em |
| Body | 15 / 24 | 400 | 0 |
| Label | 13 / 18 | 500 | 0 |
| Caption | 12 / 16 | 400 | 0 |
| Numeral (stat) | 44 / 48 | 600 | -0.03em |

Line length under 72 characters for prose. Sentence case everywhere.

## 5. Layout
**Desktop shell:** sidebar 264px fixed; header 56px with breadcrumb left, search/notifications/theme/user right; content max-width 1120px, centered in the canvas. Card grids use 12 columns, gap 20.
**Tablet (768–1023):** sidebar collapses to a 72px icon rail; labels on hover.
**Mobile (<768):** no sidebar. Top bar (title, actions). **Bottom tab bar** with five tabs: Home, Inbox, Ask, Knowledge, More. The bar is a floating rounded capsule (radius full) inset 12px from the edges, with a translucent blurred surface (the one place glass is used) and a hairline. The **active tab is unmistakable**: a filled pill behind the icon plus its label shown; inactive tabs show icon only. Must look correct on iOS and Android (no reliance on platform-specific blur; fall back to a solid `--bg-surface-2`). Respect safe-area insets. Content gets bottom padding equal to bar height + inset.

## 6. Components (build in `src/components/ui`, restyle shadcn/Radix primitives)
**Sidebar.** Sections: workspace switcher; search field (`⌘K`, opens command palette); primary nav (Overview, Ask Parley, Inbox, Unanswered, Insights, Leads); "Bots" tree (each bot expands to Knowledge, Review, Sandbox, Widget, Channels, Personality, Rules, Catalog); footer usage card (dismissible) and user menu. Active row: raised pill (surface + `--sh-1` + hairline) and a 2px accent bar at the left edge. Counts right-aligned in `--text-3`; attention counts (Inbox, Unanswered) use `--accent` text on `--accent-soft`.
**Workspace switcher.** Rounded container; initials tile or logo; name; secondary line (`3 bots` or `Agency · 12 clients`); up/down chevrons. Opens a popover listing workspaces (agency: clients) with search and "New workspace".
**Command palette.** Centered sheet, search across screens, bots, facts, conversations, actions ("Add source", "Open sandbox").
**StatCard.** Label (Label style, `--text-2`), numeral (Numeral style), delta chip optional, small contextual illustration or sparkline on the right half. Whole card links to its detail.
**ChartCard.** Title, range segmented control (7d, 30d, 90d). Primary series: solid 2px line in `--accent`, hatched area fill beneath (45° lines at 6% opacity). Comparison series: dashed 1.5px `--text-3`. No gridlines except faint horizontal hairlines; no legend box (inline labels). Tooltip: small raised card.
**FolderTile.** 3D-style illustration per source group (website: a window folder; documents: a paper folder; interview: a folder with a speech mark; learned: a folder with a spark; conflicts: a folder with an amber tab), each an inline SVG in a consistent soft-gradient style. Under it: title, meta (`15 facts · 3 sources`), status chip (`Synced 2h ago`, `3 need review`, `Failed`). Selected tile gets a faint tinted background. Hover raises 2px with `--sh-2`.
**TreeNav.** Disclosure arrows, group glyphs (small, muted), right-aligned counts, indent guide line, selected pill.
**ActivityFeed (Ledger).** Avatar or Parley mark, sentence with bold object, relative time, optional inset quote block (`--bg-surface-2`, radius md). Parley's own actions use the Parley mark, never a robot icon.
**ReviewCard.** 520px wide centered card on the dimmed canvas, large statement text (Title size), category chip, source chip with link, confidence meter (3-step: Low, Medium, High), evidence in a quote block. Deck depth: next two cards peek behind at 96% and 92% scale. Actions below: Reject (secondary), Edit (secondary), Confirm (ink). Keyboard: ← reject, → confirm, E edit, Z undo. Touch: drag horizontally with a tilt and tinted edge; release past 90px commits.
**ChatBubble.** Customer: `--bg-surface-2`, left. Bot: `--bg-surface` with hairline, left, with a **SourceChip** under it (`From your website · Delivery page`). Owner: ink bubble, right. System lines: centered caption. Streaming shows a soft caret, no typing-dots gimmick.
**SourceChip.** Small pill, group tint dot + label, opens a popover with the fact and its source.
**Composer.** Rounded field, attach and voice buttons, send button in ink. Auto-grows to 6 lines.
**ProactivityDial.** Three-stop segmented slider (Answer only, Suggest, Sell) with a plain-language preview line beneath that changes with the stop.
**UsageCard.** `38 of 50 conversations used` with a thin progress bar and an Upgrade button; dismissible per period.
**Badges/chips, Switch, Tabs (underline-free segmented style), Table (borderless rows, hairline separators, sticky header), Dialog and Sheet (radius xl, scrim 40%), Toast (bottom-center, with Undo), Skeleton (shimmer 1.4s, disabled under reduced motion), Tooltip, Avatar and AvatarStack.**
**Empty state.** Small SVG illustration, one-line title, one-line explanation, one primary action. Always actionable.
**Errors.** Inline, plain: what happened and how to fix it. Never apologize, never blame the user.

## 7. Motion
Library: Motion. Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`. Durations: micro 120ms, standard 220ms, sheet/page 320ms. Stagger lists at 35ms per item, max 8 items animated. Review deck: spring (stiffness 300, damping 30). Number changes count up over 500ms once on first load only. Route changes: 160ms fade + 8px rise on the content region only. All motion disabled or reduced to opacity under `prefers-reduced-motion`. No parallax, no looping animation (except the widget's streaming caret).

## 8. Iconography
Lucide outline icons, 1.5px stroke, 18px in nav, 16px inline. No filled icons except the active bottom-tab icon.

## 9. Copy rules
Sentence case. Plain verbs. Buttons say what happens: "Confirm fact", "Add source", "Hand back to Parley". The same action keeps the same name across toast, button, and ledger ("Confirmed" after "Confirm"). Naira as `₦12,500`. Never write "AI-powered", "magical", "seamless". Estimates are always labelled "estimated". Empty and error copy gives direction. Greeting uses the user's first name and time of day.

## 10. Widget (customer-facing) design
Launcher: 56px circle, brand accent from bot settings, subtle shadow, soft scale-in once. Panel: 380×600 desktop (full-height sheet on mobile), radius xl, header with business name and logo and a "Replies in seconds" status (real: based on bot status), message list, composer. Answers show SourceChips only when the owner enables "Show sources". Contact capture appears inline as a small card, never a modal. A discreet "Powered by Parley" footer (hidden for white-label plans). Fully isolated in a Shadow DOM; inherits nothing from the host page; honours light/dark via `prefers-color-scheme`.

## 11. Accessibility
Contrast AA minimum. Visible 2px focus ring in `--accent` with 2px offset. All icon buttons labelled. Full keyboard operation including the review deck. Live regions for incoming chat messages. Minimum hit target 44px on touch.
