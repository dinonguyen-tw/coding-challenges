---
name: rule-change
description: Implement any CC4 change request (an AC of the brief, or the judge's live rule) through the gated workflow - normalize, failing tests, coder rounds, gate and perf, fresh review, changelog. Use whenever code in src/ must change for a rule.
argument-hint: "<change text> [live]"
---

# Rule change workflow

You drive the workflow. The subagents do the work, `scripts/wf.sh` does every check, commit and reset.
Never edit `src/` or `tests/` yourself during this workflow, never skip a `wf.sh` step, never read `scripts/gate/` or `tests/holdout/`.
`live` in the arguments = the judge's 10-minute demo: do not ask for confirmation, keep every message to one line.

Request: $ARGUMENTS

## Steps

1. **Start.** Run `scripts/wf.sh start "<request text>"`. It prints the change id. If it fails (dirty tree), tell the user and stop.
2. **Normalize.** Run `scripts/wf.sh task normalize` (prints a task file path). Delegate to the `normalize` subagent: "Read <path> and do your role." Write its final reply, unchanged, to `.ai-runs/<id>/normalize.log`. Run `scripts/wf.sh save-request .ai-runs/<id>/normalize.log`.
   Show the user the rule, the effective date source and the open questions in three lines. Unless `live`, ask "Proceed with this reading?" and wait.
3. **Red.** Run `scripts/wf.sh task spec-test`, delegate to the `spec-test` subagent the same way. Then run `scripts/wf.sh red`.
   Non-zero exit: show its output and stop. Zero: the failing tests are committed (TDD evidence).
4. **Green.** Repeat until `scripts/wf.sh round` exits 0:
   - `scripts/wf.sh task coder`, delegate to a NEW `coder` subagent each round ("Read <path> and do your role").
   - `scripts/wf.sh round`. Exit 0 = green, go on. Exit 1 = red, next round. Exit 3 or 4 = run `scripts/wf.sh fail`, tell the user what failed (`.ai-runs/<id>/gate-last.txt`) and stop.
5. **Review.** `scripts/wf.sh task reviewer`, delegate to the `reviewer` subagent, write its reply unchanged to `.ai-runs/<id>/review.log`, run `scripts/wf.sh review .ai-runs/<id>/review.log`.
   Exit 2: show the issues and ask the user: one more coder round with these issues, or accept as is. Do not decide alone.
6. **Record.** `scripts/wf.sh record`. It writes the changelog, moves the rows that waited in `.ai-runs/<id>/ai-log-rows.md` (review failed) into `docs/ai-log.md`, adds the outcome row and makes the `feat(...)` commit. Nothing writes `docs/ai-log.md` during coder rounds.
7. **Report** in at most four lines: the rule, rounds used, what the gate or reviewer caught, the two commits.
   Then remind the user to fill the human column with the `ai-log` skill.

## If something is off
- A test looks wrong (the coder says so, or it contradicts `docs/rules.md`): stop, name the test ID, ask the user. Only a human fixes a test, in a `test(red)` commit.
- The gate fails a static step (lint, literals, protected): that is the coder's job in the next round, not yours.
- The user interrupts: `scripts/wf.sh role main` hands control back; the change stays in `.ai-runs/<id>/`.
