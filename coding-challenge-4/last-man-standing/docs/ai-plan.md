# AI plan

The agent writes the code; scripts decide when it is done. Every rule is enforced by `make` and `scripts/`, and the Claude Code hooks only call them.

## Roles

| Role | May edit | Output |
| --- | --- | --- |
| normalize | nothing | `request.json`: rule, effective date source, examples, affected ACs |
| spec-test | `tests/` (not holdout), `spec/`, `docs/rules.md` | failing tests → `test(red)` commit |
| coder (fresh each round) | `src/` | smallest change that turns the gate green |
| reviewer (fresh session) | nothing | `{pass, issues[]}` against a fixed checklist |
| human | anything | holdout tests, data, confirming the request, the ai-log human column |

## Gates

`make gate` = lint → typecheck → literal guard → protected paths → AC coverage → all tests (visible, holdout, property tests on generated data).
Rules: R1 no data values in `src/`, R2 no clock, R3 whole-number money and three roundings, R4 one dated-board lookup, R5 each role edits only its paths, R6 every AC has tests. `make perf` (AC-09) runs after each green round.
Agents see the rules, not the checks: `scripts/gate/`, `tests/holdout/` and `.gate/` are deny-read, and gate output is reduced to rule ID + symptom + one example.

## Workflow (`/rule-change`)

normalize → human confirms → spec-test → `wf.sh red` → coder + `wf.sh round` (max 3, early stop on a repeated failure, then reset to the last green commit) → reviewer → `wf.sh record` (changelog + ai-log + `feat` commit).
Build order for the ACs: AC-04 → 01 → 02 → 03 → 05 → 08 → 06 → 07 → 10 → 09 (`/next-ac`).

## Rehearsal for the live rule change

Target: rule text → `feat` commit in under 7 minutes, on a throwaway branch, with `/rule-change <text> live`. Samples:
no pickup on Sundays from a data date (AC-05) · a new `ISLAND` lane from a data key (AC-01/02) · a fuel cap change on a new board (AC-03) · a third vehicle by distance band (AC-10) · a new name prefix (AC-01) · duplicates expire after N days (AC-08).
Note the time, rounds, and what the gate or reviewer caught.

## At the demo

This page, `AGENTS.md`, one gate catching an AI mistake from `docs/ai-log.md`, then the live rule change: red commit → green → review → changelog.
