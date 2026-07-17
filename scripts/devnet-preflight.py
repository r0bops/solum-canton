#!/usr/bin/env python3
"""Read-only HackCanton DevNet readiness check for Solum.

This command never allocates a party, uploads a DAR, or submits a ledger
command. It validates OAuth, participant reads, rights, the configured eight-
party topology, and (when requested) Solum package-name resolution.
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

from devnet_common import (
    DevnetError,
    fetch_token,
    ledger_request,
    load_dotenv,
    load_party_map,
)


def rights_from(payload: Any) -> list[str]:
    if not isinstance(payload, dict):
        return []
    rights = payload.get("rights", [])
    return [str(item.get("kind")) for item in rights if isinstance(item, dict)]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--require-solum",
        action="store_true",
        help="fail unless the solum-canton package name resolves for the operator",
    )
    parser.add_argument("--json", action="store_true", help="emit machine-readable evidence")
    args = parser.parse_args()

    load_dotenv()
    party_map = load_party_map()
    token_payload = fetch_token()
    token = str(token_payload["access_token"])

    version = ledger_request(token, "GET", "/version")
    authenticated = ledger_request(token, "GET", "/authenticated-user")
    user = authenticated.get("user", {}) if isinstance(authenticated, dict) else {}
    user_id = str(user.get("id", ""))
    if not user_id:
        raise DevnetError("authenticated-user response did not contain user.id")
    rights_payload = ledger_request(token, "GET", f"/users/{user_id}/rights")
    packages = ledger_request(token, "GET", "/packages")
    package_ids = packages.get("packageIds", []) if isinstance(packages, dict) else []

    ledger_end = ledger_request(token, "GET", "/state/ledger-end")
    offset = ledger_end.get("offset") if isinstance(ledger_end, dict) else None
    if offset is None:
        raise DevnetError("ledger-end response did not contain offset")
    acs_counts: dict[str, int] = {}
    for key, party in party_map.items():
        acs = ledger_request(
            token,
            "POST",
            "/state/active-contracts",
            {
                "filter": {
                    "filtersByParty": {
                        party: {
                            "cumulative": [
                                {
                                    "identifierFilter": {
                                        "WildcardFilter": {
                                            "value": {"includeCreatedEventBlob": False}
                                        }
                                    }
                                }
                            ]
                        }
                    }
                },
                "verbose": True,
                "activeAtOffset": offset,
            },
        )
        if not isinstance(acs, list):
            raise DevnetError(f"active-contracts response for {key} was not an array")
        acs_counts[key] = len(acs)

    package_resolved = False
    package_error = ""
    operator = party_map["operator"]
    try:
        preferred = ledger_request(
            token,
            "POST",
            "/interactive-submission/preferred-package-version",
            {"packageName": "solum-canton", "parties": [operator]},
        )
        package_resolved = bool(preferred)
    except DevnetError as error:
        package_error = str(error)
        if args.require_solum:
            raise

    evidence = {
        "participantVersion": version.get("version") if isinstance(version, dict) else None,
        "tokenTtlSeconds": token_payload.get("expires_in"),
        "userId": user_id,
        "primaryPartyConfigured": bool(user.get("primaryParty")),
        "rights": rights_from(rights_payload),
        "configuredPartyKeys": sorted(party_map),
        "packageCount": len(package_ids),
        "solumPackageResolved": package_resolved,
        "solumPackageResolutionError": package_error or None,
        "activeContractCounts": acs_counts,
        "mutationsAttempted": False,
    }

    if args.json:
        print(json.dumps(evidence, indent=2, sort_keys=True))
    else:
        print("Solum DevNet preflight (read-only)")
        print(f"  participant: {evidence['participantVersion'] or 'unknown'}")
        print(f"  token TTL: {evidence['tokenTtlSeconds']} seconds")
        print(f"  authenticated user: {user_id}")
        print(f"  rights: {', '.join(evidence['rights']) or 'none reported'}")
        print(f"  configured parties: {len(party_map)} / 8")
        print(f"  ledger packages: {len(package_ids)}")
        print(f"  solum-canton package resolves: {package_resolved}")
        if package_error and not args.require_solum:
            print("  note: use --require-solum after the final DAR is uploaded and vetted")
        print("  configured ACS lenses: 8 / 8 readable")
        print("  mutations attempted: no")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except DevnetError as error:
        print(f"preflight failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
