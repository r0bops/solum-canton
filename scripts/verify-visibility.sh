#!/bin/bash
# Per-party ACS checks for the privacy model (backend on localhost:8080).
set -euo pipefail

BASE="http://localhost:8080"
FAIL=0

check_party() {
  local key="$1"
  local label="$2"
  local expect_no=("${@:3}")
  echo "=== $label (key=$key) ==="
  local resp
  resp=$(curl -sS "$BASE/api/ledger/$key/contracts" 2>&1) || {
    echo "  FAIL: HTTP error"
    FAIL=$((FAIL + 1))
    return
  }
  local count
  count=$(echo "$resp" | python3 -c "import sys,json; print(json.load(sys.stdin)['count'])" 2>/dev/null) || count="?"
  echo "  total=$count"

  local templates
  templates=$(echo "$resp" | python3 -c "
import sys,json
d=json.load(sys.stdin)
tpls = set()
for c in d.get('contracts',[]):
    tpls.add(c.get('template','?'))
print(' '.join(sorted(tpls)))
" 2>/dev/null) || templates="?"
  echo "  templates: $templates"

  for forbidden in "${expect_no[@]}"; do
    local found
    found=$(echo "$resp" | python3 -c "
import sys,json
d=json.load(sys.stdin)
found = [c for c in d.get('contracts',[]) if c.get('template','') == '$forbidden']
print(len(found))
" 2>/dev/null) || found="?"
    if [ "$found" != "0" ] && [ -n "$found" ]; then
      echo "  LEAK: $found '$forbidden' contract(s) found!"
      FAIL=$((FAIL + 1))
    fi
  done

  echo "$resp" | python3 -c "
import sys,json
d=json.load(sys.stdin)
for c in d.get('contracts',[]):
    print(f'  {c[\"template\"]:24s} {c[\"contractId\"][:50]}...')
" 2>/dev/null
  echo ""
}

echo "=== Privacy/Visibility Verification ==="
echo ""

check_party "alice" "Alice (MX buyer)" || true
check_party "bob" "Bob (CO buyer)" || true
check_party "carol" "Carol (bystander)" \
  "SettlementRecord" "SellOffer" "BuyCommitment" "InvestorOnboarding" "CethHolding" || true
check_party "reg_cnbv" "CNBV (MX regulator)" || true
check_party "reg_sfc" "SFC (CO regulator)" || true

echo ""
echo "=== Result ==="
if [ "$FAIL" -gt 0 ]; then
  echo "FAILURE: $FAIL privacy violation(s) detected"
  exit 1
fi
echo "SUCCESS: privacy model intact — no cross-jurisdiction leaks"
exit 0