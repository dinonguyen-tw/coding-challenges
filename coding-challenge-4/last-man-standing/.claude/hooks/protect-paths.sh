#!/usr/bin/env bash
# PreToolUse hook (Edit|Write|MultiEdit|NotebookEdit). Thin wrapper over scripts/gate/paths.sh.
# Exit 2 = block the edit and show the reason to the agent.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
input="$(cat)"
file="$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const i=JSON.parse(s).tool_input||{};process.stdout.write(i.file_path||i.notebook_path||"")})')"
[ -z "$file" ] && exit 0
rel="$(node -e 'const p=require("path");process.stdout.write(p.relative(process.argv[1],p.resolve(process.argv[1],process.argv[2])))' "$root" "$file")"
case "$rel" in ../*) echo "R5: edit outside the project ($rel)" >&2; exit 2 ;; esac
role="$("$root/.claude/hooks/role.sh" "$input")"
if ! msg="$("$root/scripts/gate/paths.sh" "$role" "$rel")"; then echo "$msg" >&2; exit 2; fi
exit 0
