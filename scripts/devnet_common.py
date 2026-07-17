#!/usr/bin/env python3
"""Shared, dependency-free helpers for Solum DevNet diagnostics.

Dotenv values are parsed as literal strings. No line is evaluated as Python or
shell code, and the process environment takes precedence over local defaults.
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_TOKEN_URL = (
    "https://keycloak.naas.noders.services/realms/"
    "noders-appsfactory/protocol/openid-connect/token"
)
DEFAULT_CLIENT_ID = "web-app-ui-hackcanton-01-devnet"
DEFAULT_JSON_API = (
    "https://ledger-api-json.participant."
    "hackcanton-01.devnet.naas.noders.services/v2"
)
MAX_RESPONSE_BYTES = 32 << 20
ENV_KEY = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


class DevnetError(RuntimeError):
    """Expected configuration, OAuth, or Ledger API failure."""


def load_dotenv(path: Path = REPO_ROOT / ".env") -> None:
    """Load a small dotenv subset without evaluating its contents."""

    if not path.exists():
        return
    for number, original in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = original.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            raise DevnetError(f"{path}:{number}: expected KEY=VALUE")
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if not ENV_KEY.fullmatch(key):
            raise DevnetError(f"{path}:{number}: invalid key {key!r}")
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        os.environ.setdefault(key, value)


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise DevnetError(f"required environment variable {name} is not set")
    return value


def json_api_base() -> str:
    base = os.environ.get("JSON_API_BASE", DEFAULT_JSON_API).strip().rstrip("/")
    if not base.endswith("/v2"):
        base += "/v2"
    if not base.startswith("https://") and os.environ.get("LEDGER_MODE") == "devnet":
        raise DevnetError("DevNet JSON_API_BASE must use HTTPS")
    return base


def fetch_token() -> dict[str, Any]:
    username = require_env("DEVNET_USERNAME")
    password = require_env("DEVNET_PASSWORD")
    token_url = os.environ.get("KEYCLOAK_TOKEN_URL", DEFAULT_TOKEN_URL)
    client_id = os.environ.get("CLIENT_ID", DEFAULT_CLIENT_ID)

    if username.endswith("@clients"):
        audience = require_env("AUTH0_AUDIENCE")
        values = {
            "grant_type": "client_credentials",
            "client_id": username.removesuffix("@clients"),
            "client_secret": os.environ.get("CLIENT_SECRET", password),
            "audience": audience,
        }
    else:
        values = {
            "grant_type": "password",
            "client_id": client_id,
            "username": username,
            "password": password,
            "scope": os.environ.get(
                "OAUTH_SCOPE", "openid daml_ledger_api offline_access"
            ),
        }

    payload = request_json(
        "POST",
        token_url,
        form=values,
        expected_statuses={200},
    )
    if not isinstance(payload, dict) or not payload.get("access_token"):
        raise DevnetError("OAuth response did not contain access_token")
    return payload


def request_json(
    method: str,
    url: str,
    *,
    token: str | None = None,
    body: Any | None = None,
    form: dict[str, str] | None = None,
    expected_statuses: set[int] | None = None,
) -> Any:
    if body is not None and form is not None:
        raise ValueError("body and form are mutually exclusive")
    headers = {"Accept": "application/json"}
    data: bytes | None = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    elif form is not None:
        data = urllib.parse.urlencode(form).encode("utf-8")
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    if token:
        headers["Authorization"] = f"Bearer {token}"

    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
            status = response.status
    except urllib.error.HTTPError as error:
        raw = error.read(4096)
        detail = raw.decode("utf-8", errors="replace").strip()
        raise DevnetError(f"{method} {url} returned HTTP {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise DevnetError(f"{method} {url} failed: {error.reason}") from error

    if len(raw) > MAX_RESPONSE_BYTES:
        raise DevnetError(f"{method} {url} response exceeded {MAX_RESPONSE_BYTES} bytes")
    if expected_statuses is not None and status not in expected_statuses:
        raise DevnetError(f"{method} {url} returned unexpected HTTP {status}")
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError as error:
        raise DevnetError(f"{method} {url} returned invalid JSON") from error


def ledger_request(token: str, method: str, path: str, body: Any | None = None) -> Any:
    return request_json(
        method,
        json_api_base() + "/" + path.lstrip("/"),
        token=token,
        body=body,
    )


def load_party_map(path: Path | None = None) -> dict[str, str]:
    configured = path or Path(os.environ.get("PARTIES_FILE", "config/parties.json"))
    if not configured.is_absolute():
        configured = REPO_ROOT / configured
    try:
        payload = json.loads(configured.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise DevnetError(
            f"party file not found: {configured}; copy config/parties.example.json first"
        ) from error
    except json.JSONDecodeError as error:
        raise DevnetError(f"invalid party JSON in {configured}: {error}") from error

    entries = payload.get("parties") if isinstance(payload, dict) else None
    if not isinstance(entries, list):
        raise DevnetError(f"{configured} must contain a parties array")
    result: dict[str, str] = {}
    seen_ids: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            raise DevnetError(f"{configured} contains a non-object party entry")
        key = str(entry.get("key", "")).strip()
        party_id = str(entry.get("id", "")).strip()
        if not key or not party_id or party_id.startswith("REPLACE_"):
            raise DevnetError(f"{configured} has an unconfigured party entry for {key or '?'}")
        if key in result or party_id in seen_ids:
            raise DevnetError(f"{configured} contains a duplicate party key or ID")
        result[key] = party_id
        seen_ids.add(party_id)

    required = {
        "operator",
        "fund_manager",
        "seller",
        "buyer",
        "uninvolved_lp",
        "reg_seller",
        "reg_buyer",
        "ceth_registry",
    }
    missing = sorted(required - result.keys())
    if missing:
        raise DevnetError(f"{configured} is missing party keys: {', '.join(missing)}")
    return result
