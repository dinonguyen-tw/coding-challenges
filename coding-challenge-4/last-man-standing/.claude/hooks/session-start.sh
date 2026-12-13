#!/usr/bin/env bash
# SessionStart hook. Whatever this prints becomes context for Claude at the start of every session,
# so Claude knows where the project stands and what to do next without being told.
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
cd "$root" || exit 0
echo "## CC4 project status (SessionStart hook, $(date -u +%Y-%m-%dT%H:%MZ))"
if [ ! -d node_modules ]; then
  echo "SETUP NEEDED: dependencies are not installed. Use the /setup skill first (make install, make hooks, make selftest)."
  exit 0
fi
[ "$(git config core.hooksPath 2>/dev/null)" ] || echo "SETUP NEEDED: git hooks are not installed. Run: make hooks"
mkdir -p .gate
timeout 90 make -s gate > .gate/session-start.log 2>&1
node scripts/status.mjs
exit 0
