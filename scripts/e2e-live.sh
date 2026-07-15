#!/bin/bash
# Full 6-step settlement flow against the local backend (localhost:8080).
set -euo pipefail

BASE="http://localhost:8080"
PASS=0
FAIL=0
UPDATE_IDS=()

step() {
  local n="$1"
  local name="$2"
  echo "--- Step $n: $name ---"
  local resp
  resp=$(curl -sS -X POST "$BASE/api/steps/$n/run" 2>&1) || {
    echo "  FAIL (HTTP error)"
    FAIL=$((FAIL + 1))
    return 1
  }
  local uid
  uid=$(echo "$resp" | python3 -c "import sys,json; print(json.load(sys.stdin).get('updateId','ERROR'))" 2>/dev/null) || uid="PARSE_ERROR"
  echo "  updateId=$uid"
  UPDATE_IDS+=("$uid")

  if [ "$n" -eq 6 ]; then
    local scid
    scid=$(echo "$resp" | python3 -c "
import sys,json
d = json.load(sys.stdin)
for c in d.get('createdContracts', []):
    if c.get('templateId','').endswith(':SettlementRecord'):
        print(c['contractId'])
        break
else:
    print('NO_SETTLEMENT')
" 2>/dev/null) || scid="PARSE_ERROR"
    if [ "$scid" != "NO_SETTLEMENT" ] && [ -n "$scid" ]; then
      echo "  settlementCid=$scid"
      UPDATE_IDS+=("settlement:$scid")
    else
      echo "  FAIL: no SettlementRecord in step 6"
      FAIL=$((FAIL + 1))
      return 1
    fi
  fi

  echo "  OK"
  PASS=$((PASS + 1))
  return 0
}

echo "=== Solum e2e-live ==="
echo ""

echo "--- Reset ---"
curl -sS -X POST "$BASE/api/demo/reset" | python3 -m json.tool 2>/dev/null || {
  echo "FAIL: reset failed — is backend running?"
  exit 1
}
echo ""

step 1 "Onboard investors" || exit 1
step 2 "Issue shares" || exit 1
step 3 "Fund the buyer" || exit 1
step 4 "List a slice" || exit 1
step 5 "Commit funds" || exit 1
step 6 "Atomic settlement" || exit 1

echo ""
echo "=== Result ==="
echo "Passed: $PASS/6"
echo "Failed: $FAIL"
echo ""
echo "Update IDs:"
for uid in "${UPDATE_IDS[@]}"; do
  echo "  $uid"
done

if [ "$FAIL" -gt 0 ]; then
  echo ""
  echo "FAILURE: $FAIL step(s) failed"
  exit 1
fi

echo ""
echo "SUCCESS: all 6 steps completed"
exit 0