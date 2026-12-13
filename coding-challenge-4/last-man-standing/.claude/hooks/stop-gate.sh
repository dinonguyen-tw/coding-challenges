#!/usr/bin/env bash
# Stop and SubagentStop hook. Blocks "done" while the gate is red. Thin wrapper over `make gate`.
# Only active while a rule change is in progress or src/ has uncommitted edits.
# Never blocks: reviewer/normalize/human roles, or after scripts/wf.sh asked for a human (.claude/state/human-needed).
# spec-test role: static gate only (its tests are supposed to fail).
# After MAX_STOP_BLOCKS blocks in a row the agent may stop, so the workflow (not the agent) decides what is next.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$root" || exit 0
input="$(cat)"
[ -f .claude/state/human-needed ] && exit 0
role="$(.claude/hooks/role.sh "$input")"
case "$role" in reviewer|normalize|human) exit 0 ;; esac
[ -d node_modules ] || exit 0
# Only guard real work: a rule change in progress, or uncommitted edits in src/. Questions and reading never block.
[ -f .claude/state/current ] || [ -n "$(git status --porcelain -- src 2>/dev/null)" ] || exit 0
counter=".gate/stop-blocks"
mkdir -p .gate
target=gate; [ "$role" = spec-test ] && target=gate-static
if out="$(make -s "$target" 2>&1)"; then echo 0 > "$counter"; exit 0; fi
n=$(( $(cat "$counter" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$counter"
if [ "$n" -gt "${MAX_STOP_BLOCKS:-3}" ]; then echo 0 > "$counter"; exit 0; fi
{ echo "The gate is RED, you are not done (attempt $n, role $role). Fix src/ and stop again:"; echo "$out" | grep -E '^(FAIL|  )' | head -25; } >&2
exit 2
