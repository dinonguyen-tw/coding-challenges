# CLAUDE.md

@AGENTS.md

## Every session
The SessionStart hook runs the gate and prints `## CC4 project status` with a `NEXT STEP:` line.
Open your first reply with that status in one or two lines and propose the next step. Wait for the user before starting work.
If it says SETUP NEEDED: `make install && make hooks && make selftest`.

## Skills (`.claude/skills/`)
- `/next-ac [AC-0x]`: build the next acceptance criterion.
- `/rule-change <text> [live]`: any change to `src/`, including the judge's live rule (`live` = no questions, one-line updates).
- `/ai-log`: fill the human column and log AI mistakes.
- `cc4-domain`: rules and traps; loads when you work on pricing, dispatch, merger or distance.

## Subagents (`.claude/agents/`)
`normalize` → `spec-test` → `coder` (fresh each round) → `reviewer`. Only `/rule-change` calls them; `scripts/wf.sh` does every check, commit and reset in between.

## Hooks (`.claude/hooks/`, thin wrappers over `make` and `scripts/gate/`)
PreToolUse blocks edits outside the role's paths. Stop/SubagentStop block "done" while the gate is red during a change. SessionStart prints the status.

A red gate: fix `src/`, never tests or data. If a test looks wrong, name its ID and ask the user.
