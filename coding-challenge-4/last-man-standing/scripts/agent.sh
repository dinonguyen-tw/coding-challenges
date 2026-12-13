#!/usr/bin/env bash
# Agent-agnostic call of one role, in a fresh session. Usage: scripts/agent.sh <role> <task-file> <log-file>
# Default: Claude Code loads the role from .claude/agents/<role>.md (claude -p --agent <role>).
# Other CLI: set AGENT_CMD; it gets one prompt = role body (frontmatter stripped) + task, as its last argument.
#   AGENT_CMD="codex exec --full-auto"      AGENT_CMD="scripts/mock-agent.sh" (selftest)
set -euo pipefail
role="$1"; task="$2"; log="$3"
cd "$(dirname "$0")/.."
export AGENT_ROLE="$role"
if [ -z "${AGENT_CMD:-}" ]; then
  claude -p --agent "$role" --permission-mode acceptEdits "$(cat "$task")" > "$log" 2>&1
else
  prompt="$(awk 'BEGIN{f=0} /^---$/ && f<2 {f++; next} f>=2' ".claude/agents/$role.md"; echo; echo '---'; echo '# Task'; cat "$task")"
  # shellcheck disable=SC2086
  $AGENT_CMD "$prompt" > "$log" 2>&1
fi
