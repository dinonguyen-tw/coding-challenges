# CLAUDE.md

@AGENTS.md

## How every session starts
A SessionStart hook runs the gate and prints `## CC4 project status` with a `NEXT STEP:` line.
Open your first reply with that status in one or two lines and propose the next step. Do not start work until the user agrees.

## Skills (in `.claude/skills/`, also callable as /name)
- `/setup`: first-time install, git hooks, selftest.
- `/status`: gate, AC progress, next step.
- `/next-ac [AC-0x]`: build the next acceptance criterion through the workflow.
- `/rule-change <text> [live]`: any change to `src/`, including the judge's live rule. `live` = no questions, one-line updates.
- `/gate-triage`: what a red gate means and who fixes it.
- `/ai-log`: fill the human column and log AI mistakes.
- `/rehearse [n]`: time a practice live rule change on a throwaway branch.
- `cc4-domain`: rules and traps, loaded when you work on pricing, dispatch, merger or distance.

## Subagents (in `.claude/agents/`)
`normalize` → `spec-test` → `coder` (fresh each round) → `reviewer`. Only the `rule-change` skill calls them, and `scripts/wf.sh` does every check, commit and reset between them.

## Hooks (in `.claude/hooks/`, all thin wrappers over `make` and `scripts/gate/`)
- PreToolUse: blocks edits outside the active role's paths.
- Stop and SubagentStop: block "done" while the gate is red, but only during a rule change or with uncommitted `src/` edits.
- SessionStart: the status above.

Any change to `src/` goes through `/rule-change`, even a one-liner, so it gets a test, a review and a changelog row.
