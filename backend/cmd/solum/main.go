package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"solum-canton/backend/internal/auth"
	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/httpapi"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/parties"
	"solum-canton/backend/internal/workflow"
)

const maxDARBytes = 64 << 20

func main() {
	cfg := config.Load()

	var tokenFn func() (string, error)
	var tokenProvider *auth.TokenProvider
	if cfg.Mode == config.ModeDevNet {
		tokenProvider = buildTokenProvider(cfg)
		if _, err := tokenProvider.GetToken(); err != nil {
			log.Fatalf("initial auth: %v", err)
		}
		if tokenProvider.UserID() == "" {
			log.Fatal("initial auth: access token does not contain a usable sub claim")
		}
		log.Printf("auth OK, userId=%s", tokenProvider.UserID())
		tokenFn = tokenProvider.GetToken
	}

	cl := ledger.NewClient(cfg, tokenFn)
	if cfg.Mode == config.ModeLocal {
		cl.SetUserID("participant_admin")
	} else {
		cl.SetUserID(tokenProvider.UserID())
	}

	// Wait for synchronizer (sandbox boots async)
	if err := cl.WaitForSynchronizer(60 * time.Second); err != nil {
		log.Fatalf("synchronizer: %v", err)
	}
	log.Printf("synchronizer connected")
	if err := bootstrapDAR(cfg.Mode, cfg.DARPath, cl); err != nil {
		log.Fatalf("local DAR bootstrap: %v", err)
	}
	if cfg.Mode == config.ModeLocal {
		log.Printf("local DAR uploaded: %s", cfg.DARPath)
	}

	// Bootstrap parties
	partyMap, err := parties.Bootstrap(cfg, cl)
	if err != nil {
		log.Fatalf("bootstrap parties: %v", err)
	}
	log.Printf("parties ready: %d known", len(partyMap))
	for k, v := range partyMap {
		log.Printf("  %s → %s", k, truncate(v, 48))
	}

	// Confirm package service availability. Commands resolve the Solum package
	// by the stable #solum-canton package-name reference.
	pkgs, err := cl.ListPackages()
	if err != nil {
		log.Fatalf("list packages: %v", err)
	}
	log.Printf("ledger package service ready: %d package IDs; Solum commands use #solum-canton name references", len(pkgs))

	// Create workflow engine
	engine := workflow.NewEngine(cl, partyMap)
	engine.ResetSession(fmt.Sprintf("boot-%d", time.Now().UTC().UnixNano()))

	// API-only HTTP server. The product UI is the separate Next.js app; keeping
	// this process API-only avoids presenting a second, divergent simulation.
	server := httpapi.NewServer(cl, engine, cfg)
	addr := net.JoinHostPort(cfg.BindAddress, strconv.Itoa(cfg.Port))
	log.Printf("listening on %s (mode=%s) — API available under /api/*", addr, cfg.Mode)
	httpServer := &http.Server{
		Addr:              addr,
		Handler:           server.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      125 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	serverErrors := make(chan error, 1)
	go func() {
		serverErrors <- httpServer.ListenAndServe()
	}()

	shutdownCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	select {
	case err := <-serverErrors:
		if err != nil && err != http.ErrServerClosed {
			log.Fatalf("http: %v", err)
		}
	case <-shutdownCtx.Done():
		log.Printf("shutting down")
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := httpServer.Shutdown(ctx); err != nil {
			log.Printf("http shutdown: %v", err)
		}
	}
}

func bootstrapDAR(mode config.Mode, darPath string, client *ledger.Client) error {
	if mode != config.ModeLocal {
		// DevNet package administration is support-controlled. Never attempt an
		// upload merely because a local DAR_PATH happens to be present.
		return nil
	}
	darFile, err := os.Open(darPath)
	if err != nil {
		return fmt.Errorf("open %s: %w (build the DAR with `daml build` or set DAR_PATH)", darPath, err)
	}
	defer darFile.Close()
	info, err := darFile.Stat()
	if err != nil {
		return fmt.Errorf("inspect %s: %w", darPath, err)
	}
	if !info.Mode().IsRegular() {
		return fmt.Errorf("%s is not a regular DAR file", darPath)
	}
	if info.Size() <= 0 || info.Size() > maxDARBytes {
		return fmt.Errorf("%s has invalid size %d bytes (maximum %d)", darPath, info.Size(), maxDARBytes)
	}
	darBytes, err := io.ReadAll(io.LimitReader(darFile, maxDARBytes+1))
	if err != nil {
		return fmt.Errorf("read %s: %w", darPath, err)
	}
	if len(darBytes) > maxDARBytes {
		return fmt.Errorf("%s exceeds the maximum DAR size of %d bytes", darPath, maxDARBytes)
	}
	if err := client.UploadDAR(darBytes); err != nil {
		return fmt.Errorf("upload %s: %w", darPath, err)
	}
	return nil
}

func buildTokenProvider(cfg *config.Config) *auth.TokenProvider {
	if strings.HasSuffix(cfg.DevNetUsername, "@clients") {
		clientID := strings.TrimSuffix(cfg.DevNetUsername, "@clients")
		clientSecret := cfg.ClientSecret
		if clientSecret == "" {
			clientSecret = cfg.DevNetPassword
		}
		return auth.NewTokenProvider(auth.GrantClientCredentials, cfg.KeycloakTokenURL, clientID).
			SetClientSecret(clientSecret).
			SetAudience(cfg.Auth0Audience)
	}
	return auth.NewTokenProvider(auth.GrantPassword, cfg.KeycloakTokenURL, cfg.ClientID).
		SetUsername(cfg.DevNetUsername).
		SetPassword(cfg.DevNetPassword)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}
