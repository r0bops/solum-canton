# Solum

**Solid ground for private markets.** A private secondary market for private-company equity on Canton Network — jurisdiction-scoped regulatory visibility, atomic cETH settlement, no exposed cap table.

HackCanton Season #2 — Track 1 (RWA & Business Workflows), Track 3 (Investment Infrastructure) · cETH Ecosystem Challenge

*Solum* is Latin for ground: each party sees its own parcel of the ledger, and nothing else exists from its point of view.

---

## The problem

Shareholders in private companies worldwide have no way to sell their equity before an exit, because any secondary market that could support that trade forces them to expose their full position and identity to counterparties and regulators who should only see what's relevant to their jurisdiction. Today's options are a binary: total illiquidity, or liquidity at the cost of full exposure.

## Why Canton

The concept was previously prototyped on Avalanche with encrypted balances (eERC20), circom circuits, five on-chain verifiers, and an auditor decryption key — a ZK stack with a trusted-setup ceremony still pending. Canton makes that entire stack unnecessary:

| Previous implementation (Avalanche) | Solum on Canton |
|---|---|
| eERC20 encrypted balances + circom + 5 verifiers | **Nothing.** Sub-transaction privacy is native to the ledger |
| Trusted setup (pending, retroactive risk) | Does not exist as a problem |
| Auditor decryption key handed to regulator | Regulator is an **observer party** on relevant contracts |
| Transaction graph publicly visible (metadata leak) | Non-stakeholders can't see that a contract **exists** |
| Registrar whitelist contract | `VerifiedInvestor` credential template |
| Public order book | Directed offers + matching operator (no position leakage) |

The key property: an investor in the same company, same share class, same jurisdiction as a seller **cannot observe the seller's position, offer, or trade** — not the amount, not the counterparty, not even the fact a transaction occurred. Each jurisdiction's regulator sees exactly the contracts touching its jurisdiction, in real time, with no key management. Nobody — including regulators — ever holds the full cap table.

## The workflow (Track 1: create → update → transfer → audit)

1. **Create** — `IssuanceProposal` → `ShareHolding` (signatories: issuer + owner; observer: owner's regulator)
2. **Update** — `SplitHolding` to carve a slice; `SellOffer` visible only to the operator and the seller's regulator; `BuyCommitment` visible only to the operator and the buyer's regulator
3. **Transfer** — `MatchAndSettle`: **one atomic transaction** executes the payment leg (cETH buyer→seller), the delivery leg (shares seller→buyer, regulatory visibility moves to the buyer's jurisdiction), and the audit leg. No escrow, no bridge, no settlement risk.
4. **Audit** — `SettlementRecord` observed by both counterparties and **both** jurisdictions' regulators, and no one else.

## How cETH is used (cETH Challenge qualification)

cETH is the **payment leg of every DvP settlement** — it drives a state change in the core flow, it is not displayed as a balance:

- `BuyCommitment` references the buyer's `CethHolding`; `ExecuteBuy` exercises `TransferCeth`, archiving the buyer's position and creating a new one for the seller (plus change), **inside the same transaction** that moves the shares.
- Every secondary trade on the platform therefore settles in cETH → recurring, per-trade cETH transaction volume, which is exactly the activity the rubric scores.
- **This repo ships a simplified `CethHolding` mock** (`daml/Solum/Ceth.daml`) so the flow runs end-to-end on a local sandbox with `daml test`, no external dependencies. In production the mock is replaced by the real cETH instrument operated by onRails, which is **CIP-56 compliant** (Canton Token Standard) — the mock's `TransferCeth` choice maps 1:1 onto the token standard's transfer/allocation interfaces, so only the settlement code path changes, not the model. Integration guide: https://www.ceth.network/integration

## Repository layout

```
daml.yaml
daml/Solum/Main.daml    # KYC, holdings, offers, atomic DvP, audit records
daml/Solum/Ceth.daml    # cETH payment-leg mock (CIP-56 stand-in for sandbox)
daml/Solum/Test.daml    # end-to-end scenario + per-party privacy assertions
demo/index.html         # landing page + "privacy lens" demo (open in browser)
docs/BUSINESS_BRIEF.md  # 1-page brief: ICP, use case, who pays, why Canton
docs/PILOT_PLAN.md      # pilot steps + required integrations
```

## Quickstart

```bash
# 1. Install the Daml SDK (see daml.yaml for the pinned version)
curl -sSL https://get.daml.com/ | sh

# 2. Build and run the end-to-end test with privacy assertions
daml build
daml test

# 3. Interactive: sandbox + navigator
daml start

# 4. Landing + demo UI (no backend — simulated ledger, identical privacy rules)
open demo/index.html
```

## Devnet quickstart

```bash
cp .env.example .env   # fill OAuth + ledger endpoints
cd backend && source ../.env && go run -buildvcs=false ./cmd/solum
./scripts/e2e-live.sh
./scripts/verify-visibility.sh
```

Party IDs live in `config/parties.json`. See `docs/DEVNET.md` for auth modes and troubleshooting.

The test script `Solum.Test:fullFlow` is the fastest way to evaluate the project: it runs issuance → offer → commitment → atomic settlement, then **queries the ledger as each party** and asserts what each one can and cannot see (a third investor sees nothing; each regulator sees only its jurisdiction's slice).

## Team & infrastructure

The team operates production Canton Network infrastructure on the Global Synchronizer mainnet (`pathrocknetwork` validator), plus node infrastructure across multiple networks. Path to mainnet is an operational plan, not an aspiration — see `docs/PILOT_PLAN.md`.

## Prior work disclosure (per hackathon rules)

The concept was previously prototyped under the name ArkChain on Avalanche (Solidity + eERC20 + circom): https://github.com/ArkChain-Labs/ArkChain. That codebase shares **zero code** with this repository — Solidity/circom and Daml have no overlap — and the entire Canton implementation (all Daml templates, tests, demo UI, and documentation in this repo) was designed and built during the hackathon period. The Avalanche prototype serves only as market-validation context.

## License

MIT
