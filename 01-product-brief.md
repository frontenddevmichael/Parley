# 01. Product brief: Parley

## One-liner
Parley is a no-code AI assistant for small businesses that have no help docs. It learns from the owner's website, files, and a short interview, then answers customers on a website widget, WhatsApp, and Instagram DMs. When it is unsure, it asks the owner once and remembers the answer.

## Unique factor: Learn from the owner
Most builders require upfront configuration. Parley makes setup a conversation, and every unanswered question becomes permanent knowledge. The bot improves from real conversations instead of from setup work. This is what serves businesses with no docs.

## Users
- **Owner:** runs a small business (fashion, food, beauty, services, small e-commerce), mostly Nigerian, mostly on a phone. Not technical.
- **Agency:** manages bots for several clients under its own brand.
- **Customer:** a shopper asking a question on the widget, WhatsApp, or Instagram. Never signs in.

## Vocabulary (use these exact words in code and UI)
| Term | Meaning |
|---|---|
| Workspace | A business account. Agencies own many client workspaces. |
| Bot | One assistant with its own knowledge, personality, and channels. A workspace has one or more. |
| Source | Where knowledge came from: website, document, image, pasted text, interview, or learned from the owner. |
| Fact | One atomic statement the bot may use ("Delivery in Lagos is ₦2,500"). Has status: pending, confirmed, rejected, conflict, stale. |
| Review deck | The swipeable stack where the owner confirms, edits, or rejects pending facts. |
| Ledger | The activity timeline of everything the bot learned or changed, with source and actor. |
| Handoff | The bot cannot answer, so it asks the owner. |
| Unanswered | A customer question the bot could not answer. Answering it creates a fact. |
| Sandbox | The private test chat where the owner plays customer. |
| Proactivity Dial | Setting: Answer only, Suggest, or Sell. |
| Freshness Check | Detects stale or conflicting facts and asks the owner to fix them. |
| Audience Sense | Detects visitor type and adapts tone and calls to action. |
| Revenue recovery | Estimated sales saved by answering, or lost by not answering. Always labelled "estimated". |
| Agency mode | White-label multi-workspace management. |

## Feature inventory
| ID | Feature | Phase |
|---|---|---|
| F01 | Auth (Google, email code), workspaces, roles | 0 |
| F02 | Bot creation and bot list | 1 |
| F03 | Sources: URL crawl, PDF/DOCX, images (OCR), pasted text | 1 |
| F04 | Fact extraction and Knowledge screen | 1 |
| F05 | Review deck | 1 |
| F06 | Interview onboarding (gap-filling) | 2 |
| F07 | Sandbox with answer inspector, regression cases | 2 |
| F08 | Answering pipeline (grounded, cited, escalating) | 2 |
| F09 | Website widget and customizer | 3 |
| F10 | Conversations inbox, takeover, handback | 3 |
| F11 | Unanswered inbox and learning loop | 3 |
| F12 | Overview dashboard, Insights, weekly digest | 4 |
| F13 | Freshness Check and conflict resolution | 4 |
| F14 | Ledger (activity log) with rollback | 4 |
| F15 | Notifications (in-app, email, WhatsApp to owner) | 4 |
| F16 | Ask Parley (workspace assistant) | 4 |
| F17 | WhatsApp channel | 5 |
| F18 | Products catalog and Paystack payment links | 5 |
| F19 | Leads list, export, Google Sheets sync | 5 |
| F20 | Billing (Paystack subscriptions), usage limits | 6 |
| F21 | Agency mode, white-label, client reports | 6 |
| F22 | Instagram DMs | 7 |
| F23 | Voice notes in, local languages (English, Pidgin, Yoruba, Hausa, Igbo) | 7 |
| F24 | Template gallery by business type | 7 |
| F25 | Audience Sense and Proactivity Dial behaviours | 3 (basic), 7 (full) |

## Core flows
**Owner onboarding.** Sign up → name the business → add sources (URL, files, paste) and/or start the interview → review deck → sandbox test → install widget and/or connect WhatsApp → live.

**Customer conversation.** Question arrives → bot retrieves confirmed facts → answers with a source chip, or escalates → on escalation it collects name and contact, notifies the owner, and tells the customer someone will follow up → owner answers once → answer is saved as a confirmed fact (owner can untick "Remember this answer").

**Ongoing.** Weekly digest (top questions, unanswered, estimated missed sales). Freshness Check flags stale sources. Owner can take over any chat and hand it back.

## Success metrics
Setup under 15 minutes (median). Over 70% of questions resolved without handoff at 30 days. 10 beta businesses live by end of Phase 3. Weekly owner retention above 50%.

## Non-goals (v1)
Voice calls, native owner apps (the web app is a responsive PWA), enterprise SSO, multi-language dashboard UI (the dashboard is English; the bot speaks the customer's language).

## Audience facts that shape design
Owners use phones in daylight and on patchy connections. Naira (₦) is the currency, stored in kobo. WhatsApp is the main channel. Many businesses have no website. The first-run experience must work with only an interview.
