# HackCanton DevNet — operational notes

Endpoints and auth recipe: see `HACKATHON.md`.

## Identities

| Role | Party ID |
|---|---|
| Rob's wallet party (validator user) | `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668` |
| solum-operator | PENDING — `POST /v2/parties` denied (PERMISSION_DENIED) |
| solum-issuer-andes | PENDING |
| solum-alice / solum-bob / solum-carol | PENDING |
| solum-reg-cnbv / solum-reg-sfc | PENDING |

## Status log

- 2026-07-11: Wallet login OK (user `RobGT0`, primary party created). CC direct-transfer pre-approval enabled. cETH test-token request form submitted with the wallet party ID. Phase 1 done: `daml test` green.

## Findings (filled during access spike — 2026-07-11)

### Participant info
- **Version**: Canton 3.5.7 (`GET /v2/version` returns `{"version":"3.5.7","features":{...}}`)
- **OpenAPI**: Not served at `/docs/openapi` or any discoverable path on the JSON API gateway. Endpoints were discovered empirically from the Daml Ledger API v2 gRPC specification.

### Auth
- **Password grant**: Works. Keycloak endpoint: `https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token`
- **Client ID**: `web-app-ui-hackcanton-01-devnet`
- **Scope**: `openid daml_ledger_api offline_access`
- **Token TTL (access_token)**: 10,800 seconds (3 hours)
- **Refresh token**: `refresh_expires_in` = 0, but refresh still works (new TTL also 10800s). No `offline_access` perpetual support — tokens must be refreshed before expiry.

### User and rights
- **userId**: `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631`
- **Rights**: Only `CanActAs` for the wallet party. No `CanCreateParty` or `CanUploadDar` rights.
- **Username (Keycloak)**: `RobGT0`

### Party self-allocation — GO/NO-GO
- **JSON API** (`POST /v2/parties`): **DENIED** — HTTP 403, `PERMISSION_DENIED` ("A security-sensitive error has been received"). User lacks the required platform right (`CanCreateParty`).
- **gRPC CLI** (`daml ledger allocate-party`): **DENIED** — `StatusPermissionDenied`, operator request id `c97535216a66f5730459b04fd13cac64`. (Earlier TIMEOUT was specific to the Command Code build sandbox; from a normal shell the gRPC transport works — TLS + HTTP/2 200 on VersionService.)
- **Verdict**: **STOP — needs a platform support ticket**. User `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631` needs `CanCreateParty` right. Once granted, the 7-party bootstrap script (`scripts/devnet-spike.sh`) is ready to run.

### DAR upload — GO/NO-GO
- **JSON API** (`POST /v2/dars?vetAllPackages=true`): **DENIED** — same 403 PERMISSION_DENIED.
- **gRPC CLI** (`daml ledger upload-dar`): **DENIED** — `StatusPermissionDenied`, operator request id `235c3028c6952a48e84cb2bf2c6f6264`. Transport itself is fine from a normal shell.
- **Verdict**: **STOP — needs same `CanUploadDar` right**. Same ticket as party allocation.

### Wallet party ACS (read path)
- **ACS query** (`POST /v2/state/active-contracts` with `filter+filtersByParty+verbose`): **WORKS** — returned empty result (0 contracts for wallet party). The read path is functional. Shape: returns a JSON array of contracts with `contractId`, `templateId`, `createArguments`.
- **Packages query** (`GET /v2/packages`): **WORKS** — 108 packages installed on participant. Read-only endpoints function correctly with the bearer token.

### Command submission (write path)
- **`POST /v2/commands/submit-and-wait`**: Accepts JSON body with `commands`, `commandId`, `actAs`, `readAs`, `submissionId`. When `commands` is empty it returns `MISSING_FIELD`. The endpoint structure is confirmed; pending real template submission once DAR is uploaded.

### Token refresh
- **Works** — successful refresh to a new access token with TTL 10800s. No refresh rotation observed.

### go-daml evaluation
- **Version**: `github.com/noders-team/go-daml` v0.7.0 — compiles and links against Go 1.26.0.
- **Coverage**: Contains `SubmitAndWait`, `FindContractsByTemplate`, `AllocateParty`, `UploadDarFile` — full coverage of the needed operations.
- **Requires**: gRPC connectivity to ledger-api-grpc:443 (TLS) with bearer token metadata. **Verified reachable from a normal shell** (TLS 1.3 handshake + HTTP/2 200 on `com.daml.ledger.api.v2.VersionService`; PermissionDenied responses prove end-to-end gRPC works). The earlier GRPCIOTimeout was the Command Code build sandbox only.
- **Verdict**: go-daml is viable for Phase 3 command submission + ACS. Keep the JSON API v2 net/http fallback as planned.
- **Phase 3 strategy**: Build with go-daml for command submission + ACS. If gRPC times out in the Fly.io deployment environment too, implement jsonapi.go with net/http as pure fallback. Party allocation, DAR upload, and interface-filtered ACS use the JSON API v2 regardless (go-daml Admin API would need gRPC and separate admin credentials).

### Validator API
- `POST /api/validator/v0/register` at `https://validator-api-http.validator.hackcanton-01.devnet.naas.noders.services`: unavailable (connection refused or no route). Likely requires different auth or is not exposed externally.

### Scripts created
- `scripts/get-token.sh` — password grant + refresh, exports `ACCESS_TOKEN`, `REFRESH_TOKEN`, `EXPIRES_IN`
- `scripts/devnet-spike.py` — comprehensive API exploration script
- `scripts/e2e-devnet` — Python driver for the full 6-step own-token flow (party IDs and package ID are placeholders; ready to run once party allocation + DAR upload succeed)

## Official shared-node process (from Workshop #2, Jul 11)
- **DAR uploads**: tag `@mrlp8` in the HackCanton Telegram with the DAR file — no self-upload rights are granted to participants.
- **Party provisioning**: via the Wallet (one party per platform account); extra parties → ask `@mrlp8`.
- **Debugging**: grab the error/request id from API responses and search Grafana logs.
- **Local dev**: official Docker compose gives the full Canton stack locally (super validator, synchronizer, validator, wallets, UIs) — links in the platform materials tab.
- Wallet gateway for frontend integration: not running by default on the shared node; ask Kiryl if needed.
- **Implication for us**: every DAR revision needs a Telegram round-trip — batch model changes and request uploads sparingly (one upload now, one for the Phase 5 CIP-56 settlement DAR).

## Open actions
- [ ] Send `@mrlp8` the DAR (`.daml/dist/solum-canton-0.1.0.dar`) + request 7 demo parties with actAs for our user (message drafted)
- [ ] Stand up the official local Canton Docker stack for Phase 3 development (links in platform materials tab)
- [ ] Record 7 party IDs in this doc once provisioned
- [ ] Run `scripts/e2e-devnet` to execute the full flow, record all updateIds
