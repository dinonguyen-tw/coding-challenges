# Last Man Standing - Coding Challenge #4 (AI harness)

Agent-agnostic harness for Coding Challenge #4: an engine stub, tests, gates and a rule-change workflow.
The agent writes code, and `make gate` decides when the work is done. See `docs/ai-plan.md` for the why.

## Use it

1. Copy this folder into your team folder `coding-challenge-4/<team>/`, together with `data/`, `examples/`, `load/`
   (or leave those one level up; the Makefile finds `../data`).
2. Open Claude Code in that folder and trust it. The SessionStart hook prints the status and the next step; if it says
   SETUP NEEDED, type `/setup` (= `make install && make hooks && make selftest`, expect `52 ok, 0 failed`).
3. Build the engine one AC at a time: `/next-ac`. Any other change: `/rule-change <text>`.
4. Live demo: `/rule-change <judge's rule> live`. Practise first with `/rehearse 1` … `/rehearse 6`.

Without Claude Code (CI, other agents): `scripts/rule-change.sh -y "<text>"`, with `AGENT_CMD="codex exec --full-auto"` to swap the agent.
Both paths run the same steps in `scripts/wf.sh`.

## Map

| Path | What |
| --- | --- |
| `AGENTS.md` | instructions for any agent (goal, commands, roles, never-list, done) |
| `CLAUDE.md` | Claude Code entry: imports AGENTS.md, session-start behaviour, skill map |
| `.claude/agents/` | subagents: normalize, spec-test, coder, reviewer |
| `.claude/skills/` | setup, status, next-ac, rule-change, gate-triage, ai-log, rehearse, cc4-domain |
| `.claude/hooks/` | session-start (status + next step), protect-paths (per role), stop-gate (Stop + SubagentStop), role |
| `.claude/settings.json` | permissions (deny-read on gate and holdout) and hook wiring |
| `docs/rules.md`, `spec/ac.yaml` | rules in words; AC → test IDs |
| `docs/ai-plan.md`, `docs/ai-log.md`, `spec/CHANGELOG.md` | plan, evidence, rule history |
| `Makefile`, `scripts/gate/` | the gate (deny-read for agents) |
| `scripts/wf.sh` | every deterministic workflow step: start, red commit, gate rounds, fail/reset, review, record |
| `scripts/rule-change.sh`, `scripts/agent.sh` | headless workflow; agent CLI wrapper (`claude -p --agent <role>` by default) |
| `scripts/status.mjs`, `scripts/rehearse.sh` | status + next step; rehearsal timer |
| `.githooks/` | pre-commit (static gate), commit-msg (full gate, red-commit rules) |
| `tests/` | worked examples, required tests, property tests, fake-data generator, holdout |
| `src/` | engine stub: `createEngine(dataDir).quote(order)` |

## Limits

- The Claude permission rules for Bash are best effort; the real protection is the hook, the gate's protected-path check and the review.
- Not yet run with a signed-in Claude Code: the layout follows Claude Code's conventions and the selftest checks it, but the first real session is the true test.
- The tests have only run against the stub. They compile and fail as expected; the first real engine may show a wrong test. Fix it as a human, in a `test(red)` commit.
