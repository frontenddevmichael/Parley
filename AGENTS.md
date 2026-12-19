# AGENTS.md: Parley

You are building **Parley**, a production SaaS product. Not a demo, not a prototype, not a mock-up. Every screen you build is wired to a real Convex backend from the first commit.

## Read order (do this before writing code)
1. `AGENTS.md` (this file)
2. `docs/01-product-brief.md`: what Parley is, vocabulary, feature IDs
3. `docs/02-architecture.md`: stack, repo layout, setup order, security
4. `docs/03-convex-schema.md`: the complete data model and function inventory
5. `docs/04-design-system.md`: tokens, type, components, motion, both themes
6. `docs/05-screens.md`: every screen, state, and interaction
7. `docs/06-ai-and-integrations.md`: answering pipeline, ingestion, widget, WhatsApp, Paystack
8. `docs/07-build-plan.md`: phases, tasks, acceptance criteria. Work in this order.
9. `docs/08-autonomy-protocol.md`: how you work unattended, when to stop, how to prove work. **Binding.**
10. `TASKS.md` (your queue), `PROGRESS.md` (your memory), `BLOCKERS.md`, `docs/DECISIONS.md`. Re-read at the start of every session. Work happens through the `/next` and `/gate` commands in `.opencode/command/`.

Reference images live in `docs/reference/` (if present). Their written descriptions are in `04-design-system.md` section 1. Treat the descriptions as authoritative.

## Non-negotiables

1. **Real product only.** No mock data, no hardcoded sample businesses, no lorem ipsum, no fake chart numbers, no "TODO: connect backend". If a screen has no data, it shows its designed empty state. Allowed static seeds: `plans`, `templates` (business-type starter questions), and constants. Nothing else.
2. **Convex first, always.** Phase 0 sets up Convex (deployment, auth, full schema, authz helpers) before any UI beyond the shell. For every feature: schema → functions → tests → UI bound to those functions.
3. **Follow the interface specs exactly.** `05-screens.md` defines layout, components, states, and copy. If a spec is ambiguous, choose the option closest to the design principles in `04-design-system.md` and note the decision in `docs/DECISIONS.md`. Do not invent new visual styles.
4. **Light and dark themes are both first-class.** A component is not done until it is correct in both, and on a 390px-wide phone.
5. **Security by default.** Every public Convex function validates args with `v.*`, authenticates, and authorizes through the helpers in `convex/lib/authz.ts`. Secrets live only in Convex environment variables. Tokens for customer channels are encrypted at rest (see architecture).
6. **Grounded answers only.** The bot answers from confirmed facts. Never weaken the grounding rules in `06-ai-and-integrations.md` to make a demo look smarter.
7. **Clean-room.** This product is independent of any earlier chatbot-builder project. Do not copy code, assets, palettes, prompts, copy, or names from anywhere. If you recognise something as borrowed, rewrite it.
8. **Do not stop at "looks fine".** Each phase ends only when its acceptance criteria in `07-build-plan.md` pass.

## Working loop for every feature
1. Re-read the relevant sections of docs 03, 05, and 06.
2. Schema change (if any) → deploy with `npx convex dev`.
3. Write Convex functions with validators and indexes. Add `convex-test` tests for authz and core logic.
4. Build UI components from the design system; bind to Convex via `useQuery`/`useMutation`/`useAction`.
5. Implement all states: loading (skeleton), empty, error, success, offline/disconnected.
6. Verify in light, dark, desktop, and mobile. Check keyboard navigation and focus.
7. Run `npm run check` (typecheck, lint, tests). Commit with a conventional message (`feat(knowledge): review deck`).

## Definition of done
- Works against the real Convex dev deployment with real data created through the UI.
- No `any`, no unused code, no console noise, no dead routes.
- All user-facing strings follow the copy rules in `04-design-system.md` section 9.
- Queries use indexes (never `.filter()` on unbounded tables). Pagination on lists.
- Authz tests exist for every new public function.
- Accessible: focus rings, labels, contrast AA, reduced-motion respected.

## Forbidden
- Placeholder or sample data in the UI or database.
- Purple/blue gradient washes, glassmorphism on content surfaces, emoji as icons, rainbow folder colors, heavy borders, drop-shadow stacks, tracked-out all-caps labels.
- Generic template layouts that ignore `05-screens.md`.
- Calling external APIs from queries/mutations (use actions).
- Storing secrets in the repo, the client bundle, or the database in plaintext.
- Adding dependencies without a reason noted in `docs/DECISIONS.md`.

## Stack summary
Vite + React + TypeScript (strict), React Router, Tailwind CSS with CSS-variable tokens, shadcn/ui (Radix) restyled to the design system, Motion for animation, Recharts for charts, Convex (database, functions, file storage, vector search, scheduler, HTTP actions), Convex Auth, Vercel for the frontend.

## Required environment variables (Convex deployment unless noted)
`ANTHROPIC_API_KEY`, `EMBEDDINGS_API_KEY` (OpenAI-compatible), `ANSWER_MODEL`, `EXTRACT_MODEL`, `ENCRYPTION_KEY` (32-byte base64), `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_RESEND_KEY`, `SITE_URL`, `PAYSTACK_SECRET_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `RESEND_API_KEY`. Frontend (`.env.local`): `VITE_CONVEX_URL`. Maintain `.env.example` with every key and a one-line comment. Never log secret values.

## Commands
`npm run dev` (Vite + `npx convex dev` together), `npm run check`, `npm run test`, `npm run build`, `npm run build:widget`.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
