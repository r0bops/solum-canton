# DevNet operations

## Setup

1. Copy `.env.example` to `.env` and set your validator OAuth + ledger endpoints.
2. Set `PARTIES_FILE` to `config/parties.json` (party IDs must be allocated by the same auth principal that submits commands).
3. Start the backend from `backend/`:

```bash
source ../.env
go run -buildvcs=false ./cmd/solum
```

## Verification

```bash
./scripts/e2e-live.sh          # full 6-step settlement via localhost:8080
./scripts/verify-visibility.sh  # per-party ACS privacy checks
```

## Notes

- Auth0 M2M: set `DEVNET_USERNAME` to `client_id@clients` and `DEVNET_PASSWORD` to the client secret; audience `https://canton.network.global`.
- Keycloak password grant: set `DEVNET_USERNAME` / `DEVNET_PASSWORD` to a wallet user; `CLIENT_ID` is the UI client.
- Parties not allocated by your auth principal return 403 on `actAs` — allocate fresh demo parties under the same client instead of reusing pre-existing IDs.
- cETH registry env vars are optional until onRails integration is wired.