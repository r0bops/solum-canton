package main

import (
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/httpapi"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/parties"
	"solum-canton/backend/internal/workflow"
)

func main() {
	cfg := config.Load()

	var tokenFn func() (string, error)

	cl := ledger.NewClient(cfg, tokenFn)
	if cl.Mode() == config.ModeLocal {
		cl.SetDarPath(".daml/dist/solum-canton-0.1.0.dar")
	}

	// Bootstrap parties
	partyMap, err := parties.Bootstrap(cfg, cl)
	if err != nil {
		log.Fatalf("bootstrap parties: %v", err)
	}
	log.Printf("parties ready: %d known", len(partyMap))

	// Discover package ID
	pkgs, err := cl.ListPackages()
	if err != nil {
		log.Fatalf("list packages: %v", err)
	}
	var pkgID string
	for _, p := range pkgs {
		if strings.Contains(p, "4c35246a") {
			pkgID = p
			break
		}
	}
	if pkgID == "" {
		log.Printf("WARNING: solum-canton package not found among %d packages", len(pkgs))
	} else {
		log.Printf("package: %s", pkgID)
	}

	// Create workflow engine
	engine := workflow.NewEngine(cl, partyMap)
	engine.Reset(fmt.Sprintf("boot-%d", time.Now().UnixMilli()))

	// HTTP server
	server := httpapi.NewServer(cl, engine)
	addr := fmt.Sprintf(":%d", cfg.Port)
	log.Printf("listening on %s (mode=%s)", addr, cfg.Mode)
	if err := http.ListenAndServe(addr, server.Handler()); err != nil {
		log.Fatalf("http: %v", err)
	}
}
