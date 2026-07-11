# Solum — Business Brief (1 page)

## Value statement

Private equity holders (crowdfunding investors, vested employees, angel investors) struggle with getting liquidity for their shares before an exit because any secondary trade forces them to expose their full position, identity, and cap table data to counterparties and regulators who don't need to see it. We solve it by building a secondary trading rail where trade terms and identity stay private by default and only the relevant regulator sees what applies to their jurisdiction, which means sellers can exit part or all of a position without revealing their stake to anyone beyond their direct counterparty and the applicable regulator.

## ICP (initial)

**Equity crowdfunding investors on LATAM platforms** — thousands of retail and semi-professional investors holding $1k–$50k positions in private companies, locked for 5–10 years with no exit mechanism at all. Beachhead partner profile: crowdfunding platforms (Arkangeles-type) whose investors already request informal transfers the platform must process manually.

The problem is global (the same pain exists for employees with vested equity and small angels everywhere); LATAM is the entry point because regulatory friction is most acute there (captación masiva exposure, UIAF/DIAN obligations), which makes compliance-as-a-feature something the market will pay for first — and because incumbent secondary venues (Forge, EquityZen) don't serve this check size or region.

## Who pays

1. **Platforms** (B2B2C): per-settlement fee + monthly rail fee to offer "secondary liquidity" as a product feature to their investor base — their differentiation against competing crowdfunding platforms.
2. **Sellers**: take-rate on settled volume (bps), priced against the alternative of a years-long lockup.
3. Later: **issuers** paying for live cap-table management (transfers auto-reconcile — no manual approvals or spreadsheets).

## Why Canton (and not a public chain)

- **Privacy is structural, not cryptographic**: non-stakeholders cannot see a position or trade *exists*. On public chains, even with encrypted balances (our previous eERC20 prototype), the transaction graph leaks ownership structure.
- **Regulator as observer party**: each jurisdiction's regulator gets real-time, scope-limited visibility with no decryption keys to manage — legally defensible disclosure by construction.
- **Atomic DvP in cETH/USDCx**: payment and delivery settle in one transaction; no escrow, no custody by the operator — which is the core of the non-custodial legal shield.
- **Distribution**: the institutions that would eventually custody or buy these assets are already on Canton.

## Why now

Equity crowdfunding cohorts from 2018–2022 are now 4–8 years into their lockups with no exits in sight; LATAM fintech regulation (Mexico's LRITF, Colombia's crowdfunding decrees) has created regulated primary issuance with **no compliant secondary venue** — the gap is structural and current.
