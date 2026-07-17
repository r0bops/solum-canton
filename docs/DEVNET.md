# HackCanton DevNet — runbook and access record

This document has two purposes:

1. provide the current runbook for the LP-secondary Daml model; and
2. preserve the shared-node access findings observed on **July 11, 2026**.

The historical findings are evidence of what worked that day, not proof that the final DAR, party topology, or live cETH integration is currently deployed.

## Current integration boundary

- The market, portfolio, and settlement-studio routes are a role-aware **closed browser simulation**. Their persisted updates are not Canton transactions.
- `daml/Solum/*.daml` is the executable ledger model. It uses `Solum.Ceth` test contracts, not the live onRails CIP-56 instrument.
- `backend/` is a Go integration harness for a configured Canton JSON Ledger API. `/app/canton` can reach it through the fixed-command `/api/canton` server proxy when explicitly enabled; arbitrary browser market fixtures are never passed off as ledger contracts.
- `scripts/e2e-devnet` drives that Go API, collects ledger update IDs, and verifies per-party ACS results. It refuses `LEDGER_MODE=local` unless `--allow-local` is passed.
- Live DevNet execution remains blocked until the final DAR and the full party topology are provisioned and the authenticated user has the required rights.

## Final Daml workflow

The harness performs six steps:

1. create and accept `FundInterestProposal` and `CethMintProposal`, and create the buyer's expiring `InvestorCredential`;
2. exercise `FundInterest.CreateDirectedOffer` to create one-buyer `DirectedOffer`;
3. exercise `CethHolding.ReserveCeth` to create `CethReservation`;
4. exercise `DirectedOffer.AcceptOffer`, consuming the reservation into `CommittedCeth` and creating `TransferRequest`;
5. exercise `TransferRequest.ApproveTransfer` to create `ApprovedTransfer`; and
6. exercise `ApprovedTransfer.SettleAtomically` to deliver units, pay test cETH, create the full `SettlementRecord`, and emit price-free `RegulatorSettlementReceipt` contracts.

The Daml model also contains rejection and cancellation paths. Those restore locked fund units and test cETH in the same transaction; they are covered by `Solum.Test` rather than the scripted happy-path harness.

## Required party topology

DevNet mode loads these exact keys from `config/parties.json`:

| Key | Purpose | Local allocation hint |
|---|---|---|
| `operator` | Solum workflow operator and settlement controller | `solum-operator` |
| `fund_manager` | GP/register authority and transfer approver | `solum-fund-manager` |
| `seller` | Selling limited partner | `solum-seller` |
| `buyer` | Named buyer and cETH owner | `solum-buyer` |
| `uninvolved_lp` | Negative privacy-control participant | `solum-uninvolved-lp` |
| `reg_seller` | Seller-jurisdiction receipt observer (`US-CA`) | `solum-reg-us-ca` |
| `reg_buyer` | Buyer-jurisdiction receipt observer (`UK-FCA`) | `solum-reg-uk-fca` |
| `ceth_registry` | Registry for the `Solum.Ceth` test instrument | `solum-test-ceth-registry` |

Copy the checked-in schema and replace every placeholder:

```bash
cp config/parties.example.json config/parties.json
```

The populated file is deployment configuration. Do not commit it. Party IDs are not passwords, but publishing an operational topology unnecessarily expands the attack and privacy surface.

## Configure DevNet

```bash
cp .env.example .env
# edit .env and config/parties.json
source scripts/load-env.sh
load_env_file .env
```

Required connection settings in DevNet mode are `DEVNET_USERNAME`, `DEVNET_PASSWORD`, `KEYCLOAK_TOKEN_URL`, `CLIENT_ID`, `JSON_API_BASE`, and `PARTIES_FILE`. `DEMO_WRITE_TOKEN` is additionally required to enable the protected party, ACS, log, reset, and step routes; leaving it empty keeps that closed-simulation surface disabled. When present, it must contain at least 32 non-whitespace characters. It protects the harness HTTP API and is not a Canton bearer token.

`BIND_ADDRESS` defaults to `127.0.0.1`. Keep the API on loopback when using a local tunnel or reverse proxy. Local startup rejects a non-loopback bind unless a strong `DEMO_WRITE_TOKEN` is configured. Whenever the token is configured, it is enforced in local mode as well as DevNet. With no local token, sensitive reads remain loopback-only and every mutation additionally requires `X-Solum-Demo-Command: 1`; the checked-in harness clients add this non-simple header so cross-origin HTML forms cannot drive the local ledger.

The loader parses values literally and never executes `.env` content. Existing process environment values take precedence.

## Build and verify locally first

```bash
daml build
daml build --all
daml test --package-root daml-test
daml damlc lint daml/Solum/Ceth.daml
daml damlc lint daml/Solum/Main.daml
(cd daml-test && daml damlc lint daml/Solum/Test.daml)

cd backend
go mod verify
go test -race ./...
go vet ./...
```

For an end-to-end local-ledger smoke test, the pinned SDK can start a wall-clock sandbox and expose its JSON Ledger API in one command:

```bash
daml sandbox \
  --port 6865 \
  --json-api-port 7575 \
  --wall-clock-time
```

Then, from `backend/`, run. In local mode the Go service uploads the production DAR from `DAR_PATH` (the repository build artifact is discovered automatically) before allocating the eight parties:

```bash
LEDGER_MODE=local PORT=8080 go run ./cmd/solum
```

To expose the executable proof through Next.js without sending the harness token to the browser:

```bash
SOLUM_CANTON_DEMO_ENABLED=true \
SOLUM_API_BASE=http://127.0.0.1:8080 \
npm run dev
# open http://127.0.0.1:3000/app/canton
```

If `DEMO_WRITE_TOKEN` protects the Go harness, set the same server-only value for the Next.js process. Do not prefix the URL or token with `NEXT_PUBLIC_`.

In another shell from the repository root:

```bash
python3 scripts/e2e-devnet --allow-local
```

`POST /api/demo/reset` resets only the Go process's workflow session. It never archives or deletes contracts already committed to Canton, so repeated runs accumulate immutable ledger evidence.

A transport or HTTP response loss after ledger commit is an unknown outcome. Do not blindly reset or retry: first reconcile the current `tradeRef` through the scoped ACS queries, then decide whether the workflow can safely resume.

## Read-only DevNet preflight

After the parties are provisioned and the final DAR is uploaded/vetted:

```bash
python3 scripts/devnet-preflight.py --require-solum
```

The preflight authenticates, reads participant version/user rights/packages/ledger end, validates all eight configured party keys, proves all eight ACS lenses are readable, and resolves the `solum-canton` package name for the operator. It does **not** allocate parties, upload a DAR, or submit commands.

To obtain a token for manual diagnostics without executing `.env` as shell code:

```bash
source scripts/get-token.sh
# ACCESS_TOKEN, optional REFRESH_TOKEN, and EXPIRES_IN are now in this shell
```

Do not paste tokens into issues, logs, screenshots, or shell history.

## Run the DevNet harness

Start the API from `backend/`, overriding the root-relative party path:

```bash
source ../scripts/load-env.sh
load_env_file ../.env
PARTIES_FILE=../config/parties.json LEDGER_MODE=devnet go run ./cmd/solum
```

Then run the verifier from the repository root:

```bash
python3 scripts/e2e-devnet --output tmp/devnet-evidence.json
```

The verifier asserts that:

- all six steps return non-empty ledger update IDs;
- seller, buyer, fund manager, and operator receive the current full `SettlementRecord`;
- each configured regulator receives one current `RegulatorSettlementReceipt`, never the full record;
- regulator receipts omit fund ID/name, price/payment amount, cETH registry, consent reference, and rejection reason; and
- `uninvolved_lp` receives no contract carrying the current trade reference.

The evidence file contains no OAuth or write token. Review it before publishing because transaction and party-adjacent metadata may still be commercially sensitive.

## July 11 shared-node findings (historical)

### Identity and participant

- Wallet login succeeded for Keycloak user `RobGT0`.
- Validator user ID: `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631`.
- Wallet party observed at the time: `4bd0d569-91b4-40b5-a0c8-0f9f2ba40631::122003aa7c491e00a453145c4d2cd3dbf5db8908b4e663c9944baed57fd66effa668`.
- Canton participant reported version `3.5.7` from `GET /v2/version`.
- The JSON gateway did not expose a discoverable OpenAPI document at the paths tested.

### OAuth

- Password grant worked at `https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token`.
- Client ID: `web-app-ui-hackcanton-01-devnet`.
- Scope: `openid daml_ledger_api offline_access`.
- Access-token TTL was 10,800 seconds (three hours).
- The response reported `refresh_expires_in = 0`, while refresh still produced another 10,800-second access token. This was not treated as perpetual offline access.

### Rights and administration

- The user had `CanActAs` for the wallet party only; no `CanCreateParty` or `CanUploadDar` right was observed.
- `POST /v2/parties` returned HTTP 403 `PERMISSION_DENIED`.
- `daml ledger allocate-party` returned `StatusPermissionDenied`, request ID `c97535216a66f5730459b04fd13cac64`.
- `POST /v2/dars?vetAllPackages=true` and `daml ledger upload-dar` were denied; the latter returned request ID `235c3028c6952a48e84cb2bf2c6f6264`.
- These responses proved the API paths and gRPC transport were reachable, but they did not provision any final Solum party or upload the final DAR.

### Read and command paths

- The wallet-party active-contract query succeeded and returned zero contracts.
- `GET /v2/packages` succeeded and reported 108 installed package IDs.
- An empty submit request reached the command endpoint and returned `MISSING_FIELD`, confirming routing/authentication but not a valid Daml write.
- TLS 1.3 and HTTP/2 connectivity to the gRPC Ledger API was observed from a normal shell. An earlier timeout was isolated to a restricted build environment.
- The validator registration endpoint tested at the time was unavailable externally.

### Tooling decision

`github.com/noders-team/go-daml` v0.7.0 was evaluated and compiled during the spike. The current integration harness instead uses the JSON Ledger API v2 directly through a bounded, timeout-configured Go HTTP client; `go-daml` is not a repository dependency.

### Shared-node process reported in Workshop #2

On July 11, organizers said DAR uploads and additional party provisioning required coordination with `@mrlp8` in the HackCanton Telegram; participants did not receive self-upload rights. They recommended using Grafana request IDs for debugging and the official local Canton Docker stack for development. Reconfirm this process with organizers before relying on it, because shared-node operations may have changed.

## Remaining external blockers

- [ ] Obtain all eight final party IDs with the necessary `actAs`/`readAs` rights.
- [ ] Build the final DAR and have it uploaded and vetted on the target ledger.
- [ ] Confirm `solum-canton` package-name resolution for the operator.
- [ ] Run the read-only preflight and archive its non-secret output.
- [ ] Run the six-step harness and archive update IDs plus per-party ACS evidence.
- [ ] Replace `Solum.Ceth` with the real onRails CIP-56 allocation/transfer interface before claiming live cETH integration.

Canonical endpoint values remain in `HACKATHON.md`; `.env.example` mirrors them for the harness.
