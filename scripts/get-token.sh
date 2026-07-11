#!/bin/bash
# HackCanton DevNet — Keycloak password grant + token refresh
# Usage: source scripts/get-token.sh   (exports TOKEN + REFRESH_TOKEN + EXPIRES_IN)
#        scripts/get-token.sh --print   (print them)
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CREDFILE="$REPO_ROOT/.env"
if [ -f "$CREDFILE" ]; then
  export $(cat "$CREDFILE" | xargs)
fi

: "${DEVNET_USERNAME:?not set}"
: "${DEVNET_PASSWORD:?not set}"

TOKEN_URL="https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token"
CLIENT_ID="web-app-ui-hackcanton-01-devnet"
SCOPE="openid daml_ledger_api offline_access"

get_token() {
  curl -sS "$TOKEN_URL" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode 'grant_type=password' \
    --data-urlencode "client_id=$CLIENT_ID" \
    --data-urlencode "username=$DEVNET_USERNAME" \
    --data-urlencode "password=$DEVNET_PASSWORD" \
    --data-urlencode "scope=$SCOPE"
}

refresh_token() {
  local rt="${1:-$REFRESH_TOKEN}"
  curl -sS "$TOKEN_URL" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode 'grant_type=refresh_token' \
    --data-urlencode "client_id=$CLIENT_ID" \
    --data-urlencode "refresh_token=$rt"
}

RESP="$(get_token)"

export ACCESS_TOKEN="$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")"
export REFRESH_TOKEN="$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['refresh_token'])")"
export EXPIRES_IN="$(echo "$RESP" | python3 -c "import sys,json; print(json.load(sys.stdin)['expires_in'])")"

if [ "${1:-}" = "--print" ]; then
  echo "ACCESS_TOKEN=${ACCESS_TOKEN}"
  echo "REFRESH_TOKEN=${REFRESH_TOKEN}"
  echo "EXPIRES_IN=${EXPIRES_IN}"
fi
