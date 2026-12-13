#!/usr/bin/env bash
# Usage: ./run.sh [data_dir] < orders.jsonl > quotes.jsonl
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
data="${1:-./data}"
if [ ! -f "$here/dist/main.js" ] || [ -n "$(find "$here/src" -newer "$here/dist/main.js" -name '*.ts' 2>/dev/null | head -1)" ]; then
  (cd "$here" && npx tsc -p tsconfig.build.json) >&2
fi
exec node "$here/dist/main.js" "$data"
