# Solum — multi-stage build producing a static Go binary with embedded demo UI.
# Build from repo root: docker build -t solum .

# ── stage 1: Go binary ─────────────────────────────────────────────────────
FROM golang:1.25-bookworm AS gobuild
WORKDIR /src
COPY backend/go.mod backend/go.sum ./backend/
WORKDIR /src/backend
RUN go mod download
WORKDIR /src
COPY backend ./backend
COPY demo ./demo
# Embed path is backend/cmd/solum/demo (keep in sync with repo-root demo/)
RUN mkdir -p backend/cmd/solum/demo && cp demo/index.html demo/app.js backend/cmd/solum/demo/
WORKDIR /src/backend
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/solum ./cmd/solum

# ── stage 2: runtime (static binary, no libc) ──────────────────────────────
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=gobuild /out/solum /app/solum
ENV PORT=8080
ENV LEDGER_MODE=local
EXPOSE 8080
USER nonroot:nonroot
ENTRYPOINT ["/app/solum"]
