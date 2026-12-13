# AI plan

How the team works with AI on CC4. The agent writes code; scripts decide when it is done.
The setup is agent-agnostic: every rule is enforced by `make` and `scripts/`, and Claude Code hooks are thin wrappers over the same scripts.

## 1. Roles

| Role | Runs as | May edit | Output |
| --- | --- | --- | --- |
| normalize | fresh session | nothing | `request.json`: rule, effective date source, examples in/out, affected ACs and modules |
| spec-test | fresh session | `tests/` (not holdout), `spec/`, `docs/rules.md` | failing tests, AC mapping → **red commit** |
| coder | fresh session per round | `src/` only | the smallest change that turns the gate green |
| reviewer | fresh session, never saw the work | nothing | `{pass, issues[]}` against a fixed checklist |
| human | the team | anything | holdout tests, data, confirming the normalized request, the "human" column in ai-log |

There is no orchestrator agent and no perf agent. The `rule-change` skill follows fixed steps and every check, commit and reset is in `scripts/wf.sh`; perf is a gate.

## 2. Gates (what "done" means)

`make gate` = lint → typecheck → literal guard → protected paths → AC coverage → all tests (visible + holdout + property on fake data).

| ID | Rule | Checked by |
| --- | --- | --- |
| R1 | no value from `data/` in `src/` | `guard-literals.mjs` + property tests on generated data folders |
| R2 | no clock | eslint rule + date-literal guard |
| R3 | whole-number money, three roundings | property tests (integers, total % 1000 = 0) + reviewer |
| R4 | one dated-board lookup, date picks the rule set | reviewer + fake data with shifted dates |
| R5 | each role edits only its paths | Claude PreToolUse hook + `check-protected.sh` in the gate + commit-msg hook |
| R6 | every AC has tests, every test has an AC | `ac-coverage.mjs` against `spec/ac.yaml` |
| AC-09 | 1M orders < 60 s | `make perf` (in rule-change after green, and in CI) |

The agents are told the rules but not how they are checked. `scripts/gate/`, `tests/holdout/` and `.gate/` are deny-read.
Gate output is filtered to rule ID + symptom + one example: no test code, no expected values.

Where the gate runs: git pre-commit (static part), git commit-msg (full gate; `test(red):` commits must fail a test and touch only tests/spec), Claude Stop hook (blocks "done" while red, max 3 times), CI.

## 3. Workflow for any change

```
request (AC or judge's rule)
  └─ 0 normalize ── request.json ── human confirms (skip with -y in the live demo)
      └─ 1 spec-test ── failing tests ── gate-static green + gate red ── commit "test(red): ..."
          └─ 2 coder ── make gate ── max 3 rounds, early stop if the same failure repeats
          │     └─ still red: save to branch rc-failed/<id>, reset to last green, call a human
          └─ 3 perf (if load file present)
              └─ 4 reviewer (fresh) ── {pass, issues[]} ── fail: stop, changes left for a human
                  └─ 5 changelog row + ai-log row ── commit "feat(<id>): ..."
```

Run in Claude Code: `/rule-change <text>` (the main session delegates to the subagents in `.claude/agents/`).
Run headless: `scripts/rule-change.sh -y "<text>"`; swap the agent with `AGENT_CMD`.
Both call the same `scripts/wf.sh` steps. Transcripts of every step: `.ai-runs/<id>/`.

Every Claude Code session starts with the SessionStart hook: gate run, AC progress, open changes, and one NEXT STEP.

## 4. Build order for the 10 ACs

One `rule-change` per AC, in this order (each builds on the last): AC-04 → AC-01 → AC-02 → AC-03 → AC-05 → AC-08 → AC-06 → AC-07 → AC-10 → AC-09.
After each green run, a human reads the diff and fills the "human" column in `docs/ai-log.md`.

## 5. Rehearsal for the live rule change (10 minutes)

Target: request typed → green feat commit in under 7 minutes. Time each run and keep the log.

| # | Sample change | Touches | Watch for |
| --- | --- | --- | --- |
| 1 | From a date in the data, no pickup on Sundays | AC-05 dispatch | date read from data, older orders unchanged |
| 2 | New lane `ISLAND` for depots listed in a new data key, own fees | AC-01, AC-02 | lane table stays data-driven |
| 3 | Fuel cap changes from a new board date | AC-03 | dated lookup reused, not a second one |
| 4 | Third vehicle `van` for distances in a band | AC-10, AC-05 | hub rule for the new vehicle |
| 5 | New name prefix (e.g. "Đặc khu") | AC-01 | one normaliser, no second copy |
| 6 | Duplicates expire after N days of order date | AC-08 | still no clock |

For each: write the judge-style text on a card, run `scripts/rule-change.sh -y`, note time, rounds, what the gate caught, and what the reviewer flagged.

## 6. What we show at the demo

1. This plan (one slide) and `AGENTS.md`.
2. One gate catching an agent mistake (from `docs/ai-log.md`).
3. The live rule change through `rule-change.sh`: red commit → green → review → changelog.
