# 08. Autonomy protocol

You work mostly unattended. This protocol tells you what to decide yourself, when to stop, and how to prove your work. Your memory between sessions is the repo: `TASKS.md`, `PROGRESS.md`, `BLOCKERS.md`, `docs/DECISIONS.md`. Re-read them at the start of every session; never rely on what you "remember".

## 1. The loop (run by `/next`)
1. Read `AGENTS.md`, `PROGRESS.md` (Current state), and `TASKS.md`.
2. Pick the **first unchecked task** whose dependencies are done and which is not listed in `BLOCKERS.md`.
3. Write a plan of at most 5 lines under "Working on" in `PROGRESS.md`. No approval needed inside a phase.
4. Read the relevant spec sections (docs 03, 04, 05, 06) and the files you will touch **before editing**.
5. Implement the task and nothing else. One task per loop. No drive-by refactors.
6. Run the task's **Verify** commands. Fix failures. Run `npm run check` (typecheck, lint, tests).
7. UI tasks: run `npm run qa:shots` (see section 5), look at every screenshot, and run the self-critique checklist (section 6). Fix what fails.
8. Commit (`feat(scope): summary`, one task per commit).
9. Update `TASKS.md` (check the box), `PROGRESS.md` (evidence), and `docs/DECISIONS.md` if you made a non-trivial choice.
10. Continue with the next task. Stop only when a stop condition in section 3 applies, the phase gate is reached, or your context is getting heavy. If heavy: finish and commit the current task, update `PROGRESS.md`, and end with "Context full. Run /next to continue."

## 2. Decide yourself (do not ask)
Naming, file structure, component composition, copy within the voice rules, spacing and layout details consistent with docs 04 and 05, library choices inside the declared stack, test design, error messages, index choices, and how to split a task into commits. Record anything a future reader would question in `DECISIONS.md` (one or two lines: decision, reason).

## 3. Stop and ask (write the question in `PROGRESS.md` under "Needs human", then stop)
- Credentials, API keys, OAuth apps, domain or account setup, anything that costs money.
- Two specs contradict each other and you cannot resolve it by the principles in doc 04.
- A **schema change** after Gate 0 that renames or removes a field or table (additive optional fields are fine; log them).
- Any action on a production deployment, deleting data, or force-pushing.
- A task fails its Verify after **3 distinct fix attempts**. Write what you tried and the exact error to `BLOCKERS.md`, mark the task blocked, and move to the next unblocked task rather than stopping.

## 4. Blockers without stalling
If a task needs something only the human can provide:
1. Build everything that does not depend on it, with real code paths that read credentials from environment variables.
2. When the credential is absent, the product shows its designed "Connect" or "Not configured" state with plain instructions. It never fakes success, returns canned data, or silently skips.
3. Log the blocker in `BLOCKERS.md` (what, where it's needed, exact steps for the human, which tasks it blocks).
4. Continue with unblocked tasks. Re-check `BLOCKERS.md` at the start of each loop; if the human has marked one resolved, resume the blocked task first.

## 5. Evidence (a task is not done without it)
Paste into `PROGRESS.md` under the task: the Verify commands run with trimmed output (last 15 lines is enough), test names that now pass, and for UI the screenshot paths. "It should work" is not evidence. A task whose evidence is missing is unchecked, even if you believe the code is right.

**Visual QA.** `npm run qa:shots` uses Playwright against the running dev app and the real dev Convex deployment. It signs in through the dev-only test login (section 7), visits the routes listed in `qa/routes.json`, and saves PNGs to `docs/qa/<task-id>/<route>-<theme>-<viewport>.png` for: light and dark, 1440×900 and 390×844. It creates real data by driving the UI (for example adding a source) where a screen needs data. Compare against `docs/reference/parley-screens.html` (open it in the browser and screenshot the matching frame) and the specs in docs 04 and 05.

## 6. UI self-critique checklist (answer each in one line in `PROGRESS.md`)
1. Hierarchy: is there one obvious primary thing on the screen?
2. Does the layout match the ASCII layout and component list in doc 05?
3. Tokens only: no hardcoded colors, radii, or font sizes outside `tokens.css`.
4. Spacing: generous, consistent with the 4px scale; nothing cramped, nothing floating.
5. Both themes correct, including hover, focus, disabled, and selected states.
6. Mobile 390px: no horizontal scroll, 44px touch targets, bottom bar clear.
7. All four states exist: loading skeleton, empty, error, populated.
8. Copy follows doc 04 section 9. No placeholder text.
9. Keyboard: tab order, focus ring, shortcuts where specified.
10. Would this look at home next to Reference A and B in doc 04? If not, say what is off and fix it.

## 7. Dev-only test login
`convex/devAuth.ts` exposes a mutation that creates a session for `QA_TEST_EMAIL`. It must: require `process.env.ALLOW_TEST_LOGIN === "true"`, refuse to run when `CONVEX_DEPLOYMENT` does not start with `dev:`, and never be set in production. Add a test that proves it throws when the flag is absent. Playwright stores the resulting session as `storageState`.

## 8. Phase gates
At the end of each phase (the `Gate` task in `TASKS.md`), run `/gate`:
1. Run all Verify and acceptance criteria for the phase from `07-build-plan.md`.
2. Write the **Phase report** in `PROGRESS.md`: what was built; acceptance criteria with pass/fail and evidence; screenshots index; deviations from the docs; known issues; schema changes (additive only); `BLOCKERS.md` summary.
3. Expand the next phase's tasks in `TASKS.md` into the detailed format (files, Verify, done-means) and list any spec questions.
4. **Stop.** Write "Gate N ready for review" and wait. The human replies "approved" (optionally with notes). On approval, apply notes first, then continue with the next phase.
Never start the next phase without approval.

## 9. Guardrails for long sessions
- Read before you edit. Never edit a file you have not opened this session.
- Run typecheck after each group of file edits, not only at the end.
- Do not batch tasks. Do not "fix up" unrelated files. Do not rename things the docs name.
- Do not mark anything done on the basis of reading the code. Run it.
- Never silence an error to get a green check (`@ts-ignore`, empty `catch`, skipped tests, `any`). Fix it or log a blocker.
- If you notice a doc is wrong or incomplete, fix the doc in the same commit and note it in `DECISIONS.md`.
- Keep `PROGRESS.md` "Current state" under 60 lines. Move older entries to `docs/progress-archive.md`.
- Never put secrets, tokens, or customer data into commits, logs, screenshots, or progress notes.
