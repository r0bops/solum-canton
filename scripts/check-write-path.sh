#!/bin/bash
# Test read/write paths against the wallet party
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

export $(cat .env | xargs)
source scripts/get-token.sh

JSON_API="https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services"
WP="4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668"
AUTH="Authorization: Bearer $ACCESS_TOKEN"

echo "=== ACS read (wallet party) ==="
curl -sS -X POST "$JSON_API/v2/state/active-contracts" \
  -H "$AUTH" -H 'Content-Type: application/json' \
  -d "{\"filterByParty\":\"$WP\"}" | python3 -c "
import sys, json
d = json.load(sys.stdin)
cs = d.get('activeContracts', [])
print(f'{len(cs)} active contracts')
for c in cs[:3]:
    print(f\"  {c.get('contractId','?')}  {c.get('templateId','?')}\")
"

echo ""
echo "=== Try command submission (InvestorOnboarding create) ==="
# Need package id - check what packages are present
echo "--- packages ---"
curl -sS "$JSON_API/v2/packages" -H "$AUTH" | python3 -c "
import sys, json
d = json.load(sys.stdin)
ps = d.get('packageIds', d.get('packages', []))
print(f'{len(ps)} packages')
for p in ps[:5]:
    print(f'  {p}')
"

echo ""
echo "=== Validator API: POST /api/validator/v0/register ==="
VALIDATOR="https://validator-api-http.validator.hackcanton-01.devnet.naas.noders.services"
curl -sS "$VALIDATOR/api/validator/v0/register" -H "$AUTH" | python3 -m json.tool 2>/dev/null || echo "Validator API unavailable"
