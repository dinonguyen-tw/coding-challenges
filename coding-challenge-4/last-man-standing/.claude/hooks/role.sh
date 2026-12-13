#!/usr/bin/env bash
# Prints the active role. Order: AGENT_ROLE env (set by scripts/wf.sh for gate runs) > subagent name from the hook input > .claude/state/role > main.
# Usage: role.sh [hook-input-json]
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
if [ -n "${AGENT_ROLE:-}" ]; then echo "$AGENT_ROLE"; exit 0; fi
from_input="$(printf '%s' "${1:-}" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(j.agent_type||j.subagent_type||"")}catch{}})' 2>/dev/null)"
case "$from_input" in normalize|spec-test|coder|reviewer) echo "$from_input"; exit 0 ;; esac
cat "$root/.claude/state/role" 2>/dev/null || echo main
