#!/usr/bin/env bash
# Obtain HackCanton DevNet OAuth tokens.
#
# Source this file to retain the variables in the current shell:
#   source scripts/get-token.sh
#
# `--print-access-token` is intentionally explicit because bearer tokens are
# credentials. The refresh token is never printed by this helper. Sourcing the
# file does not change the caller's `set` options.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/load-env.sh
source "$REPO_ROOT/scripts/load-env.sh"

token_request() {
  if [[ "$DEVNET_USERNAME" == *@clients ]]; then
    local service_client="${DEVNET_USERNAME%@clients}"
    local service_secret="${CLIENT_SECRET:-$DEVNET_PASSWORD}"
    local audience="${AUTH0_AUDIENCE:-}"
    if [[ -z "$audience" ]]; then
      printf 'AUTH0_AUDIENCE is required for client_credentials.\n' >&2
      return 1
    fi
    curl --fail-with-body --silent --show-error "$KEYCLOAK_TOKEN_URL" \
      -H 'Content-Type: application/x-www-form-urlencoded' \
      --data-urlencode 'grant_type=client_credentials' \
      --data-urlencode "client_id=$service_client" \
      --data-urlencode "client_secret=$service_secret" \
      --data-urlencode "audience=$audience"
  else
    curl --fail-with-body --silent --show-error "$KEYCLOAK_TOKEN_URL" \
      -H 'Content-Type: application/x-www-form-urlencoded' \
      --data-urlencode 'grant_type=password' \
      --data-urlencode "client_id=$CLIENT_ID" \
      --data-urlencode "username=$DEVNET_USERNAME" \
      --data-urlencode "password=$DEVNET_PASSWORD" \
      --data-urlencode "scope=$SCOPE"
  fi
}

refresh_token() {
  local refresh="${1:-${REFRESH_TOKEN:-}}"
  [[ -n "$refresh" ]] || {
    printf 'No refresh token is available for this grant.\n' >&2
    return 1
  }
  curl --fail-with-body --silent --show-error "$KEYCLOAK_TOKEN_URL" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode 'grant_type=refresh_token' \
    --data-urlencode "client_id=$CLIENT_ID" \
    --data-urlencode "refresh_token=$refresh"
}

solum_get_token() {
  if ! load_env_file "$REPO_ROOT/.env"; then
    return 1
  fi
  KEYCLOAK_TOKEN_URL="${KEYCLOAK_TOKEN_URL:-https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token}"
  CLIENT_ID="${CLIENT_ID:-web-app-ui-hackcanton-01-devnet}"
  SCOPE="${OAUTH_SCOPE:-openid daml_ledger_api offline_access}"
  if [[ -z "${DEVNET_USERNAME:-}" ]]; then
    printf 'Set DEVNET_USERNAME in the environment or .env.\n' >&2
    return 1
  fi
  if [[ -z "${DEVNET_PASSWORD:-}" ]]; then
    printf 'Set DEVNET_PASSWORD in the environment or .env.\n' >&2
    return 1
  fi

  local response
  local -a fields=()
  if ! response="$(token_request)"; then
    return 1
  fi
  mapfile -t fields < <(
    python3 -c '
import json, sys
payload = json.load(sys.stdin)
token = payload.get("access_token")
expires = payload.get("expires_in")
if not isinstance(token, str) or not token or not isinstance(expires, int):
    raise SystemExit("token response is missing access_token or expires_in")
print(token)
print(payload.get("refresh_token") or "")
print(expires)
' <<<"$response"
  )
  unset response
  if (( ${#fields[@]} != 3 )); then
    printf 'Unable to parse the OAuth token response.\n' >&2
    return 1
  fi

  export ACCESS_TOKEN="${fields[0]}"
  export REFRESH_TOKEN="${fields[1]}"
  export EXPIRES_IN="${fields[2]}"

  if [[ "${1:-}" == "--print-access-token" ]]; then
    printf '%s\n' "$ACCESS_TOKEN"
  elif [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    printf 'Authentication succeeded; access token TTL is %s seconds.\n' "$EXPIRES_IN"
    printf 'Source this script to export ACCESS_TOKEN in your current shell.\n'
  fi
}

solum_get_token "$@"
SOLUM_TOKEN_STATUS=$?
if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then
  return "$SOLUM_TOKEN_STATUS"
fi
exit "$SOLUM_TOKEN_STATUS"
