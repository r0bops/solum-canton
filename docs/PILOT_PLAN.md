# Pilot Plan

## Step 1 — Simulated cohort on Global Synchronizer (weeks 1–4 post-hackathon)

Deploy the Daml package to Canton mainnet via the Global Synchronizer (the team already operates a mainnet validator, `pathrocknetwork`). Run a closed simulation with one fictional issuer, 20–30 test investor parties hosted on our participant node, and scripted trade flows settling in cETH. Success criteria: 100+ settled DvP transactions, zero privacy-scope violations under adversarial querying, settlement latency and cost measured and published.

**Required integrations:** real cETH instrument via CIP-56 token standard interfaces (replacing the sandbox mock — onRails integration docs), participant node ledger API service for the web client.

## Step 2 — Design partner pilot with one crowdfunding platform (weeks 5–12)

Onboard one LATAM crowdfunding platform as design partner with a single real issuer and an opt-in cohort of 20–50 of its existing investors. The platform performs KYC (it already does, by law); Solum issues `VerifiedInvestor` credentials against the platform's KYC store. Regulator party is initially held in "shadow mode" — a scoped read-only view we demo to the platform's compliance/legal team, not yet to the regulator itself. Success criteria: ≥5 real secondary settlements, a signed letter of intent for commercial rollout, and validated willingness-to-pay on the per-settlement fee.

**Required integrations:** platform KYC webhook → onboarding proposals; fiat/stablecoin on-ramp for buyers who don't hold cETH (USDCx as alternative payment leg — same CIP-56 interfaces); email/notification service for offer/settlement events.

## Step 3 — Regulatory engagement (parallel, weeks 8–16)

Present the observer-party disclosure model to the design partner's regulator (SFC or CNBV depending on partner jurisdiction) as a governed alternative to ad-hoc reporting exports, with counsel. Deliverable: a written assessment of the model's compliance posture and a defined path to a regulator-held participant node or scoped read API. This is the explicitly flagged open risk from the hackathon: it is unvalidated today and is sequenced after — not before — demonstrating real usage.
