#!/usr/bin/env bash
# Usage: ./run.sh [data_dir] < orders.jsonl > quotes.jsonl
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
data="${1:-./data}"
if [ ! -f "$here/dist/main.js" ] || [ -n "$(find "$here/src" -newer "$here/dist/main.js" -name '*.ts' 2>/dev/null | head -1)" ]; then
  # A fresh clone has no dependencies yet: install them first. All output goes to stderr, stdout carries quotes only.
  if [ ! -x "$here/node_modules/.bin/tsc" ]; then (cd "$here" && npm ci --no-audit --no-fund) >&2; fi
  (cd "$here" && node_modules/.bin/tsc -p tsconfig.build.json) >&2
fi
exec node "$here/dist/main.js" "$data"
