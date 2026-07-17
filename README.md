# Solum

**Solid ground for private markets.** Privacy-preserving settlement infrastructure for LP secondaries on Canton Network: one named buyer, on-ledger GP consent, atomic delivery-versus-payment in cETH, and jurisdiction-scoped oversight.

HackCanton Season #2 — RWA & Business Workflows · Investment Infrastructure · cETH Ecosystem Challenge

*Solum* is Latin for ground. Each party receives only its parcel of a transaction; an uninvolved investor does not receive a redacted record—the trade is absent from that party’s ledger view.

## The problem

Limited partners typically commit capital to private funds for roughly ten years. A secondary sale can create liquidity, but seller intent is highly sensitive: broad distribution can widen the discount, unsettle co-investors, and expose confidential fund data. The operational workflow is also fragmented across email, legal documents, GP approvals, escrow, payment, transfer registers, and after-the-fact regulatory reporting.

Solum models that workflow as a private bilateral settlement rail:

- a seller carves out owned, unlocked fund units and directs terms to one qualified buyer;
- the buyer reserves the exact cETH consideration without transferring it early;
- the fund manager approves or rejects the transfer on-ledger;
- approved units and payment settle atomically; and
- each affected regulator receives a separate, price-free jurisdiction receipt while unrelated LPs receive nothing.

## Why Canton

| Conventional or public-chain workflow | Solum on Canton |
|---|---|
| Seller intent distributed through email or an order book | Directed contract visible only to its stakeholders |
| Privacy bolted on with encryption keys or ZK infrastructure | Sub-transaction privacy is native to the ledger model |
| GP approval stored as a document outside settlement | GP consent is an explicit ledger choice and prerequisite |
| Payment and register transfer occur separately | Both legs commit in one Daml transaction tree |
| Regulator receives exports or broad database access | Separate price-free receipts are disclosed only to the relevant jurisdiction observer |

The privacy property is verified in `Solum.Test`. The seller, buyer, fund manager, and Solum operator receive the full `SettlementRecord`; each assigned regulator receives only its own `RegulatorSettlementReceipt`; and an uninvolved LP receives no trade contract at all. This is Canton disclosure, not UI redaction.

## Daml workflow

1. **Establish eligible positions** — `FundInterestProposal.AcceptFundInterest` creates the seller's `FundInterest`; the operator and buyer jointly sign an expiring `InvestorCredential`; and the local harness accepts a `CethMintProposal` for test funds.
2. **Direct and lock the offer** — `FundInterest.CreateDirectedOffer` carves out the units immediately and creates a `DirectedOffer` for one named buyer. There is no listing or order book.
3. **Reserve payment** — the buyer exercises `CethHolding.ReserveCeth`, locking the exact consideration in a trade-bound `CethReservation`.
4. **Accept and request consent** — the buyer exercises `DirectedOffer.AcceptOffer` with its credential and matching reservation, creating a `TransferRequest` and non-unilaterally-releasable `CommittedCeth`.
5. **Record the GP decision** — `TransferRequest.ApproveTransfer` creates an `ApprovedTransfer`. Rejection creates a private `TransferRejection`; cancellation or rejection restores the fund units and spendable test cETH in the same transaction.
6. **Settle atomically** — the operator exercises `ApprovedTransfer.SettleAtomically`. Payment, delivery, the full `SettlementRecord`, and one price-free `RegulatorSettlementReceipt` per distinct affected regulator are consequences of the same Canton transaction.

Cancellation and rejection paths are first-class commands, not UI-only state changes. The test suite covers happy-path DvP, oversell prevention, insufficient cETH, releases, and per-party privacy.

## cETH integration status

cETH is the payment leg that drives the core state change. The local Daml package includes a deliberately simplified `CethHolding`/`CethReservation` instrument so every invariant and atomic transfer can run in the separate `daml-test` package without an external service.

The local instrument is a **test stand-in, not the live onRails token**. Production/DevNet integration still requires the real cETH CIP-56 allocation and transfer interfaces plus provisioned parties. The repository does not silently substitute the stand-in while claiming live cETH settlement.

## Product workspace

The Next.js application contains a complete role-aware product workspace plus an executable ledger-evidence route:

- `/` — editorial landing page matching the supplied Solum design;
- `/app` — role dashboard;
- `/app/market` and `/app/market/[assetId]` — permitted fund directory and bilateral offer builder;
- `/app/portfolio` — participant holdings, locks, settlement changes, and CSV export;
- `/app/transactions` and `/app/transactions/[transactionId]` — five participant actions, a separate privacy test harness, receipts, and an exact-party inspector;
- `/app/compliance` — scoped GP queue, observer records, routes, and enforced simulation policies;
- `/app/activity` — participant-scoped, searchable activity with JSON export; and
- `/app/canton` — an optional server-proxied executable Daml flow with real ledger update IDs and per-party ACS verification.

The browser simulation uses structured ledger-shaped updates, fixed-scale cETH arithmetic, inventory and cash reservations, collision-resistant IDs, versioned/validated persistence, origin-wide command serialization, scoped GP and regulator identities, and guarded state transitions. It intentionally uses one jurisdiction route per browser trade so the role switcher stays legible; the Daml workflow supports distinct seller and buyer regulators and emits a receipt for each. The browser is always labeled **Closed simulation** and never claims that its actions are live Canton writes.

The separate Go service under `backend/` is the Canton integration harness. It exposes a six-step scripted flow against a configured local ledger or DevNet participant. The market, portfolio, and settlement-studio routes remain an explicitly labeled multi-asset browser simulation. When `SOLUM_CANTON_DEMO_ENABLED=true`, `/app/canton` reaches the Go harness through a same-origin, server-only proxy; the browser never receives the harness bearer token. See [DevNet operational notes](docs/DEVNET.md) for the exact boundary and prerequisites.

## Repository layout

```text
app/                         Next.js App Router pages, metadata, errors, health check
app/api/canton/              Fixed-command server proxy to the Go/Canton harness
components/                  Landing and multi-route product UI
lib/product.ts               Typed domain fixtures and exact arithmetic helpers
lib/product-state.ts         Versioned runtime validation and persistence schema
lib/ledger-adapter.ts        Invariant-checking closed-simulation command boundary
lib/participant-query.ts     Exact-party contract query and privacy verification
daml/Solum/Main.daml         LP interest, directed offer, GP consent, atomic DvP
daml/Solum/Ceth.daml         Local cETH holding/reservation stand-in
daml-test/daml/Solum/Test.daml
                             Workflow, failure-path, and privacy scenarios
backend/                     Go Canton integration harness and HTTP API
config/parties.example.json  Required DevNet party-key topology
docs/BUSINESS_BRIEF.md       ICP, business model, and why Canton
docs/PILOT_PLAN.md           Staged pilot and live integration gates
docs/DEVNET.md               Local-ledger and DevNet runbook with access findings
docs/SUBMISSION_CHECKLIST.md External hackathon evidence and submission gates
scripts/devnet-preflight.py  Read-only auth, rights, package, and ACS diagnostics
scripts/e2e-devnet           Drives and verifies the Go harness end to end
tests/landing.spec.ts        Responsive, accessibility, privacy, and workflow E2E tests
```

## Run locally

```bash
npm ci
npm run dev
# http://localhost:3000
```

Production verification:

```bash
npm run lint
npx tsc --noEmit
npm run build
npm run test:e2e
```

Daml and Go verification:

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

The checked-in GitHub workflow automates the web, browser, Go, and support-script checks. The Daml SDK is pinned to a snapshot build, so its production/test builds and lint commands remain explicit local/release checks instead of an unreliable hosted-runner download.

The production Docker image serves the Next.js product on port `3000`; `/api/health` is its health endpoint. The Go integration harness is a separate process and defaults to `127.0.0.1:8080`; non-loopback exposure must be explicit. To enable the executable browser proof, set the server-only `SOLUM_CANTON_DEMO_ENABLED=true` and `SOLUM_API_BASE`. If the harness requires `DEMO_WRITE_TOKEN`, give the same value to the Next.js server; it is never serialized to the client.

## DevNet path

DevNet requires valid OAuth credentials, all eight provisioned party IDs, an uploaded/vetted DAR, and permission for the authenticated user to act as the configured parties. Copy `.env.example` to `.env`, copy `config/parties.example.json` to `config/parties.json`, then follow `docs/DEVNET.md`. Never commit credentials or a populated deployment party file. The July 11 shared-node access check confirmed reads but did **not** establish party provisioning, DAR upload rights, or live CIP-56 settlement.

## Prior work disclosure

The original concept was prototyped as ArkChain on Avalanche using Solidity, encrypted ERC-20 balances, circom circuits, and verifier contracts. This repository contains a new Daml/Canton implementation and a product pivot to institutional LP fund secondaries. No Solidity or circom code is reused. The prior project is disclosed for market-validation context: https://github.com/ArkChain-Labs/ArkChain

## License

[MIT](LICENSE)
