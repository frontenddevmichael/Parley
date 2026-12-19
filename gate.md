---
description: Run the end-of-phase gate: verify acceptance criteria, write the phase report, expand next phase, then stop for approval
---
Follow `docs/08-autonomy-protocol.md` section 8.

1. Find the current phase's acceptance criteria in `docs/07-build-plan.md`.
2. Re-run every criterion yourself. Run `npm run check`, the Playwright tests, and `npm run qa:shots`. Do not rely on earlier evidence.
3. Write the **Phase report** in `PROGRESS.md`: what was built; each acceptance criterion marked pass or fail with evidence; a screenshot index (paths); deviations from the docs and why; known issues; additive schema changes; summary of `BLOCKERS.md`.
4. Expand the next phase in `TASKS.md` into the detailed task format (files, Verify, done-means). List any spec questions for the human.
5. Stop. Write "Gate N ready for review." Do not start the next phase until the human replies "approved".

Human notes, if any: $ARGUMENTS
