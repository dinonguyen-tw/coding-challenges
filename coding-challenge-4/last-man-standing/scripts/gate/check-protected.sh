#!/usr/bin/env bash
# R5: files changed since GATE_BASE must be allowed for AGENT_ROLE (default human = no limit).
set -uo pipefail
cd "$(dirname "$0")/../.."
role="${AGENT_ROLE:-human}"; base="${GATE_BASE:-HEAD}"
if ! git rev-parse --git-dir >/dev/null 2>&1; then echo "WARN not a git repo, skipped"; exit 0; fi
bad=0
while IFS= read -r f; do
  [ -z "$f" ] && continue
  msg="$(scripts/gate/paths.sh "$role" "$f")" || { echo "$msg"; bad=1; }
done < <( { git diff --name-only --relative "$base" -- . 2>/dev/null; git ls-files --others --exclude-standard; } | sort -u)
exit $bad
