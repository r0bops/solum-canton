# HackCanton Season #2 — submission checklist

This file separates repository-verifiable work from external platform evidence. Check an item only after the evidence exists; do not infer completion from local code.

Submission deadline: **July 26, 2026 at 23:59 UTC**. Team composition is frozen at submission. Select no more than two hackathon tracks; bounty challenges are separate from track selection.

## Repository and build evidence

- [ ] Public GitHub repository is reachable without authentication.
- [ ] Commit history is incremental across the build period and contains no final-day code dump.
- [ ] README accurately distinguishes the Next.js multi-asset simulation, executable `/app/canton` harness, Daml ledger model, and live cETH integration status.
- [ ] `npm ci`, lint, TypeScript, production build, and Playwright tests pass from a clean clone.
- [ ] `daml build`, `daml build --all`, `daml test --package-root daml-test`, and `daml damlc lint` on both production sources and the test source pass with the pinned SDK.
- [ ] `go mod verify`, `go test -race ./...`, and `go vet ./...` pass under `backend/`.
- [ ] No credentials, access tokens, populated party maps, logs, or local state are committed.
- [ ] License and prior-work disclosure are present.

## Canton and cETH evidence

- [ ] Final DAR is uploaded and vetted on the demo ledger; record package ID/version and upload evidence.
- [ ] All eight demo parties are provisioned and the authenticated identity can act/read as required.
- [ ] `scripts/devnet-preflight.py` passes against the chosen participant.
- [ ] The Go harness runs all six ledger steps and records non-empty update IDs.
- [ ] Per-party ACS evidence shows no trade contract for `uninvolved_lp`.
- [ ] `/app/canton` is enabled for the demo environment and shows the same verified run/update IDs as the Go harness evidence.
- [ ] Each regulator sees `RegulatorSettlementReceipt`, never the full `SettlementRecord` or forbidden economic fields.
- [ ] Counterparty/GP/operator lenses see the full receipt according to the Daml stakeholder model.
- [ ] Real cETH CIP-56 integration is complete, or every demo/pitch surface clearly identifies `Solum.Ceth` as a test stand-in.
- [ ] cETH builder feedback form is submitted if entering the cETH challenge.

## Hackathon platform and pitch

- [ ] Project profile is complete, including selected tracks (maximum two).
- [ ] Project journal is non-empty and reflects daily/incremental work.
- [ ] At least 1,000 Mana has been burned; retain a screenshot or platform evidence.
- [ ] Team list is final (one to five members).
- [ ] Demo URL is reachable from a clean browser and its `/api/health` endpoint is healthy.
- [ ] Demo video is recorded and linked: at most five minutes generally, at most three minutes for the cETH bounty.
- [ ] Pitch covers problem, solution, meaningful Canton usage, target users/GTM, validation, and path to mainnet.
- [ ] Business brief and pilot plan are linked from the submission.

## Final honesty check

- [ ] No browser-generated update ID is described as a Canton transaction ID.
- [ ] No `Solum.Ceth` balance is described as live onRails cETH.
- [ ] No regulator view is described as redaction from a globally shared record.
- [ ] No claim says that nobody has a full-market view without qualifying the Solum operator's workflow visibility.
- [ ] External items above were manually verified; they cannot be established by repository tests alone.
