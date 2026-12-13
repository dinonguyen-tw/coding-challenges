# Last Man Standing - Coding Challenge #4 (AI harness)

Quote engine, tests, gates and a Claude Code setup for CC4. The agent writes code; `make gate` decides when it is done.
The team README (template, diagram, merger date, scale answer) replaces this file before the deadline.

## Use it

1. Open Claude Code in this folder and trust it. The SessionStart hook prints the status and the next step.
2. First time: `make install && make hooks && make selftest`.
3. Run it: `./run.sh [data_dir] < orders.jsonl > quotes.jsonl`. Any rule change: `/rule-change <text>`.
4. Live demo: `/rule-change <judge's rule> live`.

## Map

| Path | What |
| --- | --- |
| `AGENTS.md` | instructions for any agent: goal, commands, roles, never-list, done |
| `CLAUDE.md` | Claude Code entry: imports AGENTS.md, session start, skills |
| `.claude/agents/` | subagents: normalize, spec-test, coder, reviewer |
| `.claude/skills/` | rule-change, ai-log, cc4-domain |
| `.claude/hooks/` | session-start (status), protect-paths (per role), stop-gate, role |
| `scripts/wf.sh` | every workflow step that must not be skipped: red commit, gate rounds, reset, review, record |
| `Makefile`, `scripts/gate/` | the gate (agents cannot read it) |
| `docs/rules.md`, `spec/ac.yaml` | rules in words; AC → test IDs |
| `docs/ai-plan.md`, `docs/ai-log.md`, `spec/CHANGELOG.md` | plan, evidence, rule history |
| `tests/` | worked examples, required tests, property tests on fake data, holdout |
| `src/` | the engine: `createEngine(dataDir).quote(order)`, one function per pipeline step |

## Limits

- Not yet run in a signed-in Claude Code session; `make selftest` checks the layout, hooks and workflow with simulated agents.
- If a test looks wrong, a human fixes it in a `test(red)` commit (as with RC-9, see docs/ai-log.md).
