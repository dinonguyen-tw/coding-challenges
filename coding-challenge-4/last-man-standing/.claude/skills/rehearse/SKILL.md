---
name: rehearse
description: Rehearse the 10-minute live rule change of the CC4 demo on a throwaway branch, time it, and log what the gate and reviewer caught. Use when the user wants to practise the demo or the live rule change.
argument-hint: "[sample number 1-6 | custom rule text]"
---

# Rehearse the live rule change

Target: from rule text to the `feat(...)` commit in under 7 minutes.

1. Pick the change: sample N from the table in `docs/ai-plan.md` section 5, or the text in `$ARGUMENTS`. Write it as the judge would: one short paragraph, a date, one example.
2. `scripts/rehearse.sh start "<label>"` creates a throwaway branch and starts the clock.
3. Run the `rule-change` skill with the text and `live`.
4. `scripts/rehearse.sh end` stops the clock, appends the result to `.ai-runs/rehearsals.md` and switches back to the original branch. The rehearsal branch is kept for the debrief.
5. Report in three lines: time, rounds, what was caught. Suggest one change to `docs/rules.md`, a role prompt or a gate that would have saved time. Do not apply it without a yes.
