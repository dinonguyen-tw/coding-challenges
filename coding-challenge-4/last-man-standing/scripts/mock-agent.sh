#!/usr/bin/env bash
# Fake agent for scripts/selftest.sh. Behaviour by AGENT_ROLE; MOCK_CODER=fix|noop, MOCK_REVIEW=pass|fail.
set -euo pipefail
cd "$(dirname "$0")/.."
id="$(sed -n 's/^Change id: \([^ ]*\).*/\1/p' <<< "$1" | head -1)"
case "$AGENT_ROLE" in
  normalize)
    echo 'Here is the request: {"id":"mock","rule":"Orders get a flag module","effective_from":null,"examples":[],"affected_acs":["AC-01"],"new_ac":null,"affected_modules":["src/flag.ts"],"data_changes":"none","open_questions":[]}' ;;
  spec-test)
    mkdir -p tests/rc
    cat > "tests/rc/$id.test.ts" <<EOF
import { existsSync } from "node:fs";
import { expect, it } from "vitest";

it("[RC-$id-1] the flag module exists", () => {
  expect(existsSync("src/flag.ts")).toBe(true);
});
EOF
    node -e '
      const fs=require("fs"),Y=require("yaml");const p="spec/ac.yaml";const d=Y.parse(fs.readFileSync(p,"utf8"));
      d.acs[0].tests.push(process.argv[1]);fs.writeFileSync(p,Y.stringify(d));' "RC-$id-1"
    echo "wrote RC-$id-1" ;;
  coder)
    if [ "${MOCK_CODER:-fix}" = fix ]; then echo 'export const flag = true;' > src/flag.ts; echo "added src/flag.ts"; else echo "did nothing"; fi ;;
  reviewer)
    if [ "${MOCK_REVIEW:-pass}" = pass ]; then echo '{"pass": true, "issues": []}'; else echo '{"pass": false, "issues": [{"rule":"R1","file":"src/flag.ts","line":1,"problem":"mock","fix":"mock"}]}'; fi ;;
esac
