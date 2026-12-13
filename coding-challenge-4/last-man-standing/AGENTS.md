# AGENTS.md

Goal: a quote engine for Mini Delivery/works (CC4 brief). `./run.sh [data_dir] < orders.jsonl > quotes.jsonl`, one JSON line in, one out.

Read first: `docs/rules.md` (rules in words), `spec/ac.yaml` (AC → test IDs), `src/types.ts` (output contract).

Commands
- `make gate`: the only definition of "works". Must end with `GATE: GREEN`.
- `make test-visible`: full test output (holdout excluded).
- `make examples`: worked examples through run.sh. `make perf`: 1M orders, under 60 s.

Your role decides what you may edit (hook + gate enforce it; set by `scripts/wf.sh`, or `AGENT_ROLE` in headless runs):
- main (interactive session): `src/`, `docs/`. coder: `src/`. spec-test: `tests/` (not holdout), `spec/`, `docs/rules.md`. reviewer, normalize: nothing.
- Every change to `src/` for a rule goes through the workflow: `/rule-change` in Claude Code; every check and commit is in `scripts/wf.sh`.

Never
- Copy any value from `data/` into `src/`. Judges use their own data folder.
- Read the system clock. The order date picks the rules.
- Edit, skip or weaken a test to make it pass. Read `scripts/gate/` or `tests/holdout/`.
- Use floats for money, or round anywhere except the three points in `docs/rules.md`.

Done = `make gate` is green, the change matches the request, and your final message says what you changed and why.
If a test looks wrong, stop and name its ID. Do not work around it.
