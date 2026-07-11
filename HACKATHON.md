# HackCanton Season #2 — Build Rules & Constraints

Reference for building this project. Only the info that affects what/how we build.

## Timeline (hard deadlines)
- Build period: **Jul 4 – Jul 26, 2026**
- **Submission deadline: Jul 26, 2026 — 23:59 UTC**
- Judging: Jul 27 – Aug 2 (async, on-platform) · Winners: Aug 5

## Core requirements (must-haves)
- Built on **Canton Network** with meaningful ledger use (DAML contracts, Canton nodes, or Canton APIs) — a UI that only displays balances does NOT qualify.
- **Public GitHub repo** with a README describing the project (and any token integration).
- **Incremental git commit history** across the build period — a single final-day commit dump is grounds for disqualification (cETH challenge rule; treat as general practice).
- Working prototype/live demo, or **demo video ≤ 5 min** (≤ 3 min for CBTC/cETH bounty challenges).
- Pitch materials: problem → solution → how Canton is used → target users/GTM → metrics/validation.
- Team: 1–5 members; composition frozen at submission.
- Original work started during the hackathon; pre-existing code must be disclosed and hackathon work clearly identifiable. Open-source libs/APIs are fine.
- Platform requirements: ≥ **1,000 Mana burned** (needs ~10 days of daily platform activity), completed project profile, **non-empty project journal** (daily entries recommended — visible to mentors and judges).
- Track selection at submission; may submit to **up to 2 tracks**.

## Tracks (pick up to 2)
1. **RWA & Business Workflows** — end-to-end workflow (create → update → transfer/fulfill → audit), role-based UI (issuer/holder/observer), 1-page business brief, pilot plan.
2. **Financial Applications** (DeFi, exchanges, prediction markets) — MVP product, economic flows/incentives, network activity, GTM outline.
3. **Investment Infrastructure** (funds, DAOs, governance) — role-based workflows, transparency/auditability.
4. **Data, Analytics & Dashboards** — on-chain/ecosystem data viz, defined personas, decision-support story.
5. **Open Track** — anything on Canton; smaller prize pool.

AI integration is encouraged across all tracks where it adds real value.

## Judging criteria (build toward these)
- **MVP / technical execution** — working prototype, code quality, Canton integration depth
- **Problem & value** — clear problem, why it matters, why now
- **GTM** — plausible distribution and audience fit
- **ICP** — specific target user and pain point
- **Validation** — interviews, tests, metrics, success criteria
- **Pitch clarity** — concise problem → solution → why us

Bounty challenges (CBTC/cETH) score 1–5 on: ecosystem impact (real, recurring on-chain activity), originality (gap-filling, 0/1), maturity (share of core flow working end-to-end, demo uptime), demand/traction (test txs, simulated volume, waitlist/community pull), path to mainnet (weeks to launch, GTM plan).

## Sponsor bounties (optional)
- **CBTC challenge (BitSafe)** — financial product on CBTC (first BTC-backed asset on Canton, trades on 5+ venues). 50k CC pool (30/15/5). Ideas: prediction markets, market-making bots, analytics, lending, structured products.
- **cETH challenge (onRails)** — app where cETH drives a state change. cETH is 1:1 wrapped ETH, **CIP-56 compliant** (Canton Token Standard, same as USDCx — composes atomically with other CIP-56 assets). 50k CC pool (25/15/10). Extra requirement: completed builder feedback form. Integration docs: https://www.ceth.network/integration · devnet tokens: https://forms.gle/qY1Eq4AxuTFrxf49A

## Hackathon DevNet endpoints
| Service | URL |
|---|---|
| Wallet | https://wallet.validator.hackcanton-01.devnet.naas.noders.services |
| CNS | https://cns.validator.hackcanton-01.devnet.naas.noders.services |
| gRPC Ledger API | ledger-api-grpc.participant.hackcanton-01.devnet.naas.noders.services:443 |
| JSON Ledger API | https://ledger-api-json.participant.hackcanton-01.devnet.naas.noders.services:443 |
| Validator/Scan API | https://validator-api-http.validator.hackcanton-01.devnet.naas.noders.services:443 |
| Logs (Grafana) | https://grafana.participant.hackcanton-01.devnet.naas.noders.services |

Auth: OIDC password grant against Keycloak.
```bash
curl -sS 'https://keycloak.naas.noders.services/realms/noders-appsfactory/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode 'grant_type=password' \
  --data-urlencode 'client_id=web-app-ui-hackcanton-01-devnet' \
  --data-urlencode 'username=<YOUR_EMAIL>' \
  --data-urlencode 'password=<YOUR_PASSWORD>' \
  --data-urlencode 'scope=openid daml_ledger_api offline_access'
```
Audience: `https://hackcanton-01.devnet.naas.noders.services`

Note: testnet / local Canton nodes are eligible for judging; mainnet (Global Synchronizer) is encouraged, and required for Featured App status.

## Key dev resources
- Canton 101: canton-101.vercel.app · Quickstart scaffold: github.com/digital-asset/cn-quickstart
- Docs: docs.canton.network · docs.digitalasset.com/build/3.5 (JSON Ledger API, smart contracts)
- DAML: docs.daml.com/canton/tutorials/getting_started · dev guide: github.com/JohnLilic/canton-dev-guide
- Clients: dazl-client (Python, good for AI pipelines) · go-daml / go-wallet-daml (Noders) · splice-wallet-kernel (dApp kit) · JSON Ledger API (any language)
- AI tooling: Ginie (canton.ginie.xyz, English → DAML → deploy) · DAML Studio (damlstudio.tenzro.network) · Build-on-Canton MCP (github.com/Jatinp26/Build-on-Canton-MCP)
- Explorers/data: ccview.io (+ indexing API docs.ccview.io) · docs.modo.link
- Partner APIs: Temple Digital Group (trading engine) · Bron (developer.bron.org)

## Useful DAML patterns (from Canton Dev Guide)
AccessControl (role-based permissions) · Escrow · Multisig · Vesting · Timelock · Voting

## Disqualification risks (avoid)
- Plagiarism / misrepresenting work or team
- Failing the Canton integration requirement
- Undisclosed pre-existing code
- Final-day commit dump instead of incremental history
- AI-assisted work is allowed but must be transparent; team owns all submitted code

## IP
All IP stays with the team — organizers claim no rights.
