# Pilot Plan

## Gate 0 — Technical closure (hackathon through week 2)

Keep the browser product explicitly in **Closed simulation** until all live dependencies are proven. Complete the real cETH CIP-56 adapter, deploy and vet the LP-secondary DAR on an eligible Canton environment, provision the full operator/fund-manager/LP/regulator/registry topology, and connect the browser to authenticated Ledger API-backed commands and queries.

Exit criteria:

- Daml happy, cancel, rejection, insufficient-funds, oversell, and privacy tests all pass;
- DevNet authentication, the eight-party configuration, and DAR package-name resolution are reproducible from a clean environment;
- 100 scripted settlements complete with zero leaked contracts in adversarial per-party queries; and
- live cETH allocation/transfer identifiers are captured in the settlement evidence rather than represented by `Solum.Ceth` test contracts.

## Step 1 — Closed institutional simulation (weeks 2–6)

Run a fictional portfolio containing three fund interests with one seller, two pre-cleared buyers, three fund-manager identities, and jurisdiction-specific observer parties. Invite fund administrators and secondary-market operators to perform the role workflow in facilitated sessions.

Measure:

- time from directed offer to final settlement;
- GP decision turnaround and rejection/cancellation recovery;
- ledger latency, transaction cost, and cETH volume;
- privacy-query results for involved and uninvolved parties; and
- operator comprehension/error rate across the four role views.

Success requires 100 completed DvP flows, zero balance/inventory violations, zero unintended observer results, and three written design-partner evaluations.

## Step 2 — Administrator design-partner pilot (weeks 6–14)

Integrate one fund administrator or specialist secondary intermediary with a single test fund and an opt-in cohort of institutional test parties. The administrator remains the source of eligibility and register data. Solum receives only the fields required to create the Canton contracts.

Required integrations:

- administrator KYC/eligibility and fund-register API;
- real CIP-56 cETH allocation and transfer flow;
- controlled document/notice delivery for legal transfer materials;
- participant notification and operational exception handling;
- governed issuance and expiry of `InvestorCredential` contracts; and
- governed mapping between jurisdiction and `RegulatorSettlementReceipt` observer party.

Success requires at least ten end-to-end test transfers, reconciliation against the administrator register, a signed commercial pilot plan, and counsel’s written assessment of the modeled fund-interest and observer structure.

## Step 3 — Regulated production pilot (weeks 14–24)

After legal and operational approval, run a limited-value production pilot with transaction caps, manual four-eyes release, and incident rollback procedures. The regulator/compliance identity begins in shadow mode and is promoted only when its governance, data scope, retention, and operating ownership are agreed.

Mainnet readiness gates:

- audited Daml package and service adapter;
- production custody/participant architecture;
- monitoring for failed commands, expired credentials, stalled `CethReservation`/`CommittedCeth` locks, and scope anomalies;
- key rotation, access-control, and disaster-recovery runbooks;
- signed administrator, cETH, and legal agreements; and
- an explicit decision on whether the Global Synchronizer deployment meets the applicable regulatory and data-residency requirements.

No phase treats the local cETH stand-in or browser simulation as evidence of live token integration.
