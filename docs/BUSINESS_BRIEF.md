# Solum — Business Brief

## Value statement

Private-fund LPs are commonly locked into ten-year vehicles. Selling a stake is possible, but today’s process leaks intent through broker outreach and email, separates GP consent from settlement, and leaves payment and register transfer days or weeks apart. Solum is a private bilateral settlement rail: one selected buyer receives the offer, the GP's decision is recorded on-ledger, cETH and fund units move atomically, and each relevant regulator receives only a price-free receipt for its own jurisdiction.

## Initial customer profile

**Institutional LP operations teams and specialist secondary intermediaries handling lower-mid-market fund interests.** The beachhead transaction is a pre-negotiated, single-buyer transfer where confidentiality matters more than broad price discovery and where the GP already has a transfer-consent right.

The four operating personas are:

- seller: endowment, family office, fund-of-funds, or treasury seeking liquidity;
- buyer: qualified secondary investor with a pre-cleared mandate and settlement assets;
- GP/administrator: manager responsible for eligibility and register consent; and
- regulator/compliance observer: authority or governed oversight identity scoped by jurisdiction.

## Who pays

1. **Secondary intermediaries and administrators:** annual platform/rail fee plus per-settlement fee for a controlled digital workflow.
2. **Sellers or buyers:** basis-point take rate on successfully settled volume, priced against legal, escrow, and operational reconciliation cost.
3. **Fund managers:** optional workflow/API fee for eligibility, consent, and register automation across transfers.

Solum is not a public exchange and does not require public inventory or an order book. Initial distribution is through funds, administrators, and intermediaries that already originate bilateral transfers.

## Why Canton

- **Privacy is structural:** uninvolved investors do not receive the transaction, rather than receiving an encrypted or redacted shared record.
- **Consent is part of the asset workflow:** transfer cannot reach settlement before the assigned GP approves it.
- **Atomic DvP:** the fund interest and cETH payment commit in one transaction tree; neither leg can settle alone.
- **Scoped oversight:** counterparties, the GP, and the Solum operator receive the full settlement record; regulators receive separate contracts that omit fund identity, price, payment amount, consent reference, and rejection reason.
- **Institutional distribution:** Canton is designed for regulated financial workflows and composable institutional assets.

## Why now

Private-market AUM has grown while distributions and exits remain uneven, increasing demand for LP liquidity. At the same time, Canton and CIP-56 assets make it practical to combine governed privacy, consent, delivery, payment, and audit in one institutional workflow. The remaining commercial risk is not technical privacy; it is validating integration appetite, legal treatment, and willingness to adopt a digital transfer register with real design partners.

## Product and integration boundary

The public Next.js workspace is a persistent, role-aware closed simulation for demonstrating the product journey. The Daml package is the executable ledger specification and proves authorization, asset conservation, cancellation/rejection recovery, atomic DvP, and per-party disclosure. The Go service is a separate API-only Canton integration harness. Live onRails/CIP-56 cETH and provisioned DevNet parties remain integration gates; the local `Solum.Ceth` contracts are explicitly a test instrument.

## Validation targets

- three administrator/intermediary discovery interviews;
- one design-partner letter of intent;
- 100 Canton-harness settlements with zero invariant or privacy-scope failures;
- measured Canton settlement latency/cost; and
- legal/compliance review of the observer-party and tokenized fund-interest model.
