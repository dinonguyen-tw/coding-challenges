---
name: gate-triage
description: Read a red make gate output for CC4 and decide what to fix and who fixes it. Use when the gate is red outside a rule change, or a static step (lint, literals, protected, ac-coverage) fails.
---

# Gate triage

Run `make gate`. Each line is one step. Act on the first red step only, then run the gate again.

| Red step | Meaning | Who fixes it |
| --- | --- | --- |
| lint, typecheck | code does not compile or breaks a lint rule (R2: no clock) | coder: fix `src/` |
| literals | `src/` holds a value that is in the data folder (R1), or a date literal (R2) | coder: read the value from data |
| protected | a file outside the role's paths changed since the base (R5) | revert that file; only a human changes tests, data, scripts |
| ac-coverage | an AC has no test, or a test ID is not in `spec/ac.yaml` (R6) | spec-test: map the ID |
| tests | grouped by AC: `FAIL AC-05: 3 test(s). e.g. [ID] symptom` | coder via the `rule-change` skill |

Rules:
- Never edit a test, `data/`, `scripts/` or `spec/ac.yaml` to turn the gate green.
- `make test-visible` shows the full output of visible tests. Holdout tests stay hidden on purpose.
- If a failing test looks wrong, say which ID and why, and let the user decide.
- Fixing more than one small thing in `src/` belongs in the `rule-change` skill, so it gets tests, review and a changelog entry.
