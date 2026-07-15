package main

import (
	"embed"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"strings"
	"time"

	"solum-canton/backend/internal/auth"
	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/httpapi"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/parties"
	"solum-canton/backend/internal/workflow"
)

// demo UI is embedded next to this package (synced from repo-root demo/).
// Build: cd backend && go build -o solum ./cmd/solum
//
//go:embed all:demo
var demoContent embed.FS

func main() {
	cfg := config.Load()

	var tokenFn func() (string, error)
	var tokenProvider *auth.TokenProvider

	if cfg.Mode == config.ModeDevNet {
		tokenProvider = buildTokenProvider(cfg)
		tok, err := tokenProvider.GetToken()
		if err != nil {
			log.Fatalf("initial auth: %v", err)
		}
		log.Printf("auth OK, userId=%s", tokenProvider.UserID())
		tokenFn = func() (string, error) { return tokenProvider.GetToken() }
		_ = tok
	}

	cl := ledger.NewClient(cfg, tokenFn)
	if cfg.Mode == config.ModeLocal {
		cl.SetDarPath(".daml/dist/solum-canton-0.1.0.dar")
		cl.SetUserID("participant_admin")
	} else if tokenProvider != nil && tokenProvider.UserID() != "" {
		cl.SetUserID(tokenProvider.UserID())
	}

	if err := cl.WaitForSynchronizer(60 * time.Second); err != nil {
		log.Fatalf("synchronizer: %v", err)
	}
	log.Printf("synchronizer connected")

	partyMap, err := parties.Bootstrap(cfg, cl)
	if err != nil {
		log.Fatalf("bootstrap parties: %v", err)
	}
	log.Printf("parties ready: %d known", len(partyMap))
	for k, v := range partyMap {
		log.Printf("  %s → %s", k, truncate(v, 48))
	}

	pkgs, err := cl.ListPackages()
	if err != nil {
		log.Fatalf("list packages: %v", err)
	}
	var pkgID string
	for _, p := range pkgs {
		if strings.Contains(p, "4c35246a") || strings.HasPrefix(p, "54e87321") {
			pkgID = p
			break
		}
	}
	if pkgID == "" {
		log.Printf("WARNING: solum-canton package not found among %d packages (commands use #solum-canton name refs)", len(pkgs))
	} else {
		log.Printf("package: %s", pkgID)
		cfg.PackageID = pkgID
	}

	engine := workflow.NewEngine(cl, partyMap)
	engine.Reset(fmt.Sprintf("boot-%d", time.Now().UnixMilli()))

	demoFS, err := fs.Sub(demoContent, "demo")
	if err != nil {
		log.Fatalf("embed demo: %v", err)
	}

	server := httpapi.NewServer(cl, engine, cfg.Mode, demoFS)
	addr := fmt.Sprintf(":%d", cfg.Port)
	log.Printf("listening on %s (mode=%s) — demo + /api/* same origin", addr, cfg.Mode)
	if err := http.ListenAndServe(addr, server.Handler()); err != nil {
		log.Fatalf("http: %v", err)
	}
}

func buildTokenProvider(cfg *config.Config) *auth.TokenProvider {
	if strings.Contains(cfg.DevNetUsername, "@clients") {
		clientID := strings.TrimSuffix(cfg.DevNetUsername, "@clients")
		tp := auth.NewTokenProvider(auth.GrantClientCredentials, cfg.KeycloakTokenURL, clientID)
		tp.SetClientSecret(cfg.DevNetPassword)
		tp.SetAudience(cfg.Auth0Audience)
		return tp
	}
	tp := auth.NewTokenProvider(auth.GrantPassword, cfg.KeycloakTokenURL, cfg.ClientID)
	tp.SetUsername(cfg.DevNetUsername)
	tp.SetPassword(cfg.DevNetPassword)
	return tp
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}