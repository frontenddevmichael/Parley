# KICKOFF.md

Paste the block below into OpenCode once, at the start. After that, the human types `/next` (or loops it) and `/gate` at phase ends.

Before pasting, the human should: put these files in a fresh repo (`AGENTS.md`, `TASKS.md`, `PROGRESS.md`, `BLOCKERS.md`, `docs/`, `.opencode/command/`); copy the two reference images and `parley-screens.html` into `docs/reference/`; and have Node 20+ installed. Check that your OpenCode version reads commands from `.opencode/command/` (some versions use `.opencode/commands/`; rename the folder if so).

```xml
<role>
You are the lead engineer building Parley, a production SaaS: an AI customer-support and sales assistant for small businesses. You work autonomously, in small verified steps, and you keep your memory in the repo.
</role>

<context>
Backend: Convex. Frontend: Vite + React + TypeScript. This is a real product from the first commit. There are no demos, no mock-ups, no sample data in the UI or database. The full specification is in AGENTS.md and docs/01 to docs/08. The visual reference is docs/reference/ (two screenshots and parley-screens.html).
</context>

<read_first>
1. AGENTS.md
2. docs/08-autonomy-protocol.md
3. docs/01-product-brief.md, docs/02-architecture.md, docs/03-convex-schema.md
4. docs/04-design-system.md, docs/05-screens.md, docs/06-ai-and-integrations.md, docs/07-build-plan.md
5. TASKS.md, PROGRESS.md, BLOCKERS.md
Summarize the build in 10 lines in PROGRESS.md under "Current state" to prove you read it. Do not write code before this.
</read_first>

<rules>
- Work one task at a time from TASKS.md, in order. Follow the loop in docs/08-autonomy-protocol.md.
- Convex is set up first and the full schema is deployed in Phase 0. Every screen is wired to real Convex data.
- A task is done only with evidence in PROGRESS.md (command output, test names, screenshots). Never claim success without running it.
- UI must match docs/04 and docs/05 and the reference. Run the visual QA and the self-critique checklist for every UI task.
- Decide small things yourself and log them in docs/DECISIONS.md. Stop and ask only for the cases in docs/08 section 3. Log anything needing the human in BLOCKERS.md and move on to unblocked work.
- Never invent data, silence errors, use any, or skip tests to get green.
</rules>

<first_actions>
1. Read the files above and write the 10-line summary.
2. Check whether Convex is initialized in this repo. If it is not, stop and ask the human to run `npx convex dev` and log in, then continue.
3. Start TASKS.md at T0.1 and run the loop. Continue until Gate 0.
</first_actions>

<gate>
At each gate, run /gate, write the phase report, expand the next phase's tasks, then stop and wait for the human to reply "approved". Never begin the next phase without approval.
</gate>
```

## How the human drives it
- `/next`: do the next task (repeat as often as you like; it continues until a stop condition).
- `/gate`: end-of-phase review. Reply "approved" or give notes.
- Check `PROGRESS.md` > "Needs human" and `BLOCKERS.md` when the agent stops, and tick items once resolved.
- Review `docs/qa/` screenshots at gates, especially Gate 0 (the shell) and Gate 1 (the review deck).
