# AI log

Evidence for "Working with AI" (brief 3.1): what we gave the assistant, what it did, what we did, how we checked it.
`scripts/wf.sh` appends one row per change; a human fills the "human" column before the commit is pushed.

## Instruction files given to the assistant

| File | Purpose |
| --- | --- |
| `AGENTS.md` | goal, commands, forbidden paths, definition of done (every agent reads it) |
| `CLAUDE.md` | Claude Code entry: imports AGENTS.md, session start, skill map |
| `.claude/agents/*.md` | subagents: normalize, spec-test, coder, reviewer |
| `.claude/skills/*/SKILL.md` | workflow and knowledge skills (rule-change, next-ac, cc4-domain, ...) |
| `docs/rules.md`, `spec/ac.yaml` | domain rules in words, AC → test IDs |
| `.claude/settings.json`, `.claude/hooks/` | permissions (deny-read on gate and holdout) and hooks |

## Runs

| Date | Change | Rule | Agent | Outcome | Human | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-13 | rc-20261213-110945 | Lane is derived from the two addresses after every name goes through one normalise functio | claude | green in 4 round(s), review pass | TODO human: what you changed or checked | gate green (.ai-runs/rc-20261213-110945) |
| 2026-12-13 | rc-20261213-110945 | Lane is derived from the two addresses after every name goes through one normalise functio | claude | review failed | TODO human: what you changed or checked | 8 issue(s) (.ai-runs/rc-20261213-110945) |

## Mistakes the AI made and how we caught them

Keep at least one; the brief asks for it. Name the gate or test that caught it.

| # | What the AI did | Caught by | Fix | Commit |
| --- | --- | --- | --- | --- |
| 1 | _example: hardcoded the merger date in `src/temporal.ts`_ | _`make gate` → R2 date literal / PROP tests on fake data_ | _read `effective_from` from mapping.csv_ | _abc1234_ |
