#!/usr/bin/env bash
# Safe, literal dotenv loader for repository scripts.
#
# This deliberately does not `source` or `eval` the dotenv file. Values are
# assigned literally, so command substitutions and shell metacharacters in a
# local .env file cannot execute code.

load_env_file() {
  local file="${1:?dotenv path is required}"
  local line key value quote

  [[ -f "$file" ]] || return 0

  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "${line:0:1}" == "#" ]] && continue

    if [[ "$line" == export[[:space:]]* ]]; then
      line="${line#export}"
      line="${line#"${line%%[![:space:]]*}"}"
    fi
    if [[ "$line" != *=* ]]; then
      printf 'Invalid dotenv line (expected KEY=VALUE): %s\n' "$line" >&2
      return 1
    fi

    key="${line%%=*}"
    value="${line#*=}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"

    if [[ ! "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      printf 'Invalid dotenv key: %s\n' "$key" >&2
      return 1
    fi

    if (( ${#value} >= 2 )); then
      quote="${value:0:1}"
      if [[ ( "$quote" == '"' || "$quote" == "'" ) && "${value: -1}" == "$quote" ]]; then
        value="${value:1:${#value}-2}"
      fi
    fi

    # Explicit process environment wins over .env defaults.
    if [[ ! -v "$key" ]]; then
      printf -v "$key" '%s' "$value"
      export "$key"
    fi
  done < "$file"
}
