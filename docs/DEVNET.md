# HackCanton DevNet — operational notes

Endpoints and auth recipe: see `HACKATHON.md`.

## Identities

| Role | Party ID |
|---|---|
| Rob's wallet party (validator user, cETH on-ramp) | `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668` |
| solum-operator | _pending allocation (Phase 2)_ |
| solum-issuer-andes | _pending_ |
| solum-alice / solum-bob / solum-carol | _pending_ |
| solum-reg-cnbv / solum-reg-sfc | _pending_ |

## Status log

- 2026-07-11: Wallet login OK (user onboarded, party created). CC direct-transfer pre-approval enabled. cETH test-token request form submitted with the wallet party ID.

## Findings (filled during the access spike)

- Participant version: Canton 3.5.7 (`GET /v2/version`); OpenAPI at `/docs/openapi`.
- Token TTL / refresh behavior: _TBD_
- Party self-allocation (`POST /v2/parties` with own userId): _TBD_
- DAR upload rights: _TBD_
- go-daml coverage verdict: _TBD_
