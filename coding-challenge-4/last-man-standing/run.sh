#!/usr/bin/env bash
# Usage: ./run.sh [data_dir] [--recheck] < orders.jsonl > quotes.jsonl
#   data_dir: default ./data, else ../data (the challenge folder, when run from the team folder).
#   --recheck: orders about to be rejected for a messy address are read again by address-llm/ (rules, then Ollama).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
data=()
if [ $# -gt 0 ] && [[ "$1" != --* ]]; then data=("$1"); shift; fi
if [ ! -f "$here/dist/main.js" ] || [ -n "$(find "$here/src" -newer "$here/dist/main.js" -name '*.ts' 2>/dev/null | head -1)" ]; then
  # A fresh clone has no dependencies yet: install them first. All output goes to stderr, stdout carries quotes only.
  if [ ! -x "$here/node_modules/.bin/tsc" ]; then (cd "$here" && npm ci --no-audit --no-fund) >&2; fi
  (cd "$here" && node_modules/.bin/tsc -p tsconfig.build.json) >&2
fi
if [[ " $* " == *" --recheck "* || "${CC4_ADDRESS_RECHECK:-}" == "1" ]]; then
  if [ ! -f "$here/address-llm/dist/index.js" ] || [ -n "$(find "$here/address-llm/src" -newer "$here/address-llm/dist/index.js" -name '*.ts' 2>/dev/null | head -1)" ]; then
    (cd "$here" && npx tsc -p address-llm/tsconfig.json) >&2
  fi
fi
exec node "$here/dist/main.js" ${data[@]+"${data[@]}"} "$@"
