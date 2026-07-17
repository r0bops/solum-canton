package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/parties"
	"solum-canton/backend/internal/registry"
	"solum-canton/backend/internal/workflow"
)

const (
	maxRequestBodyBytes     int64 = 4 << 10
	localCommandHeader            = "X-Solum-Demo-Command"
	localCommandHeaderValue       = "1"
)

type Server struct {
	client     *ledger.Client
	engine     *workflow.Engine
	parties    map[string]string
	mode       config.Mode
	writeToken string
	tokenRail  registry.Profile
	router     chi.Router
}

func NewServer(client *ledger.Client, engine *workflow.Engine, cfg *config.Config) *Server {
	s := &Server{
		client:     client,
		engine:     engine,
		parties:    engine.Parties(),
		mode:       cfg.Mode,
		writeToken: cfg.DemoWriteToken,
		tokenRail:  registry.NewClient(cfg).Profile(),
	}
	s.router = s.buildRouter()
	return s
}

func (s *Server) Handler() http.Handler { return s.router }

func (s *Server) buildRouter() chi.Router {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(securityHeaders)
	r.Use(limitRequestBody(maxRequestBodyBytes))
	r.Use(middleware.Timeout(120 * time.Second))

	r.Get("/api/health", s.health)
	r.Get("/api/ready", s.ready)
	r.Get("/api/workflow", s.getWorkflow)
	r.Group(func(demo chi.Router) {
		demo.Use(s.requireDemoAccess)
		demo.Get("/api/parties", s.listParties)
		demo.Get("/api/ledger/{partyKey}/contracts", s.getContracts)
		demo.Get("/api/log", s.getLog)
		demo.Post("/api/demo/reset", s.resetDemo)
		demo.Post("/api/steps/{step}/run", s.runStep)
	})
	r.MethodNotAllowed(apiMethodNotAllowed)
	r.NotFound(apiNotFound)
	return r
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	status := map[string]interface{}{
		"status":   "ok",
		"mode":     string(s.mode),
		"check":    "process",
		"access":   s.demoAccessMode(),
		"writes":   s.demoWriteAccessMode(),
		"workflow": "lp_secondary_closed_simulation",
		"tokenRail": map[string]interface{}{
			"model":           s.tokenRail.HarnessModel,
			"cip56Settlement": s.tokenRail.CIP56Settlement,
		},
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *Server) ready(w http.ResponseWriter, r *http.Request) {
	_, err := s.client.LedgerEnd()
	if err != nil {
		log.Printf("readiness ledger check failed: %v", err)
		writeJSON(w, http.StatusServiceUnavailable, map[string]interface{}{
			"status": "not_ready", "check": "ledger", "ledger": "unavailable",
		})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status": "ready", "check": "ledger", "ledger": "reachable",
	})
}

func (s *Server) listParties(w http.ResponseWriter, r *http.Request) {
	workflowStatus := s.engine.Status()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"parties":          s.parties,
		"partyDefinitions": parties.Definitions(),
		"runId":            workflowStatus.RunID,
		"mode":             string(s.mode),
		"nextStep":         workflowStatus.NextStep,
	})
}

func (s *Server) getWorkflow(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"id":               "lp_secondary_closed_simulation",
		"name":             "Private LP-secondary atomic DvP",
		"closedSimulation": true,
		"ledgerMode":       s.mode,
		"steps":            workflow.Definitions(),
		"tokenRail":        s.tokenRail,
		"limitations": []string{
			"Initialization spans two Canton transactions; steps 2-6 each use one transaction.",
			"Workflow reset clears only this process session and never archives ledger contracts.",
			"The integration harness uses Solum.Ceth test contracts, not production CIP-56/onRails cETH.",
		},
	})
}

func (s *Server) resetDemo(w http.ResponseWriter, r *http.Request) {
	if !requireEmptyBody(w, r) {
		return
	}
	runID := fmt.Sprintf("run-%d", time.Now().UTC().UnixNano())
	result := s.engine.ResetSession(runID)
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"runId":                  result.RunID,
		"previousRunId":          result.PreviousRunID,
		"mode":                   string(s.mode),
		"resetScope":             "workflow_session",
		"ledgerContractsDeleted": false,
		"message":                "Workflow session reset. Existing Canton ledger contracts remain unchanged.",
	})
}

func (s *Server) runStep(w http.ResponseWriter, r *http.Request) {
	if !requireEmptyBody(w, r) {
		return
	}
	stepStr := chi.URLParam(r, "step")
	step, err := strconv.Atoi(stepStr)
	maxStep := len(workflow.Definitions())
	if err != nil || step < 1 || step > maxStep {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": fmt.Sprintf("step must be 1-%d", maxStep)})
		return
	}
	sr, err := s.engine.ExecuteStep(step)
	if err != nil {
		status := http.StatusBadGateway
		message := "ledger workflow step failed"
		var orderErr *workflow.StepOrderError
		if errors.As(err, &orderErr) {
			status = http.StatusConflict
			message = orderErr.Error()
		} else if s.mode == config.ModeLocal {
			message = err.Error()
		}
		log.Printf("workflow step %d failed: %v", step, err)
		writeJSON(w, status, map[string]string{"error": message})
		return
	}
	writeJSON(w, http.StatusOK, sr)
}

func (s *Server) getContracts(w http.ResponseWriter, r *http.Request) {
	partyKey := chi.URLParam(r, "partyKey")
	pid, ok := s.parties[partyKey]
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown party key: " + partyKey})
		return
	}

	queryValues, scoped := r.URL.Query()["runId"]
	runID := ""
	tradeRef := ""
	if scoped {
		if len(queryValues) != 1 || queryValues[0] == "" || strings.TrimSpace(queryValues[0]) != queryValues[0] {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "runId must be supplied exactly once and must not be empty"})
			return
		}
		runID = queryValues[0]
		workflowStatus := s.engine.Status()
		if runID != workflowStatus.RunID {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "runId does not match the current workflow session"})
			return
		}
		tradeRef = workflowStatus.TradeRef
		if tradeRef == "" {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "current workflow session has no trade reference"})
			return
		}
	}

	contracts, err := s.client.QueryACS(pid)
	if err != nil {
		message := "ledger query failed"
		if s.mode == config.ModeLocal {
			message = err.Error()
		}
		log.Printf("ACS query failed for party key %s: %v", partyKey, err)
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": message})
		return
	}
	// Normalize for UI: short template name + flat fields
	uiContracts := make([]map[string]interface{}, 0, len(contracts))
	for _, c := range contracts {
		if !isSolumTemplate(c.TemplateID) {
			continue
		}
		if scoped && fmt.Sprint(c.CreateArguments["tradeRef"]) != tradeRef {
			continue
		}
		uiContracts = append(uiContracts, map[string]interface{}{
			"contractId":      c.ContractID,
			"templateId":      c.TemplateID,
			"template":        c.ShortTemplate(),
			"createArguments": c.CreateArguments,
			"signatories":     c.Signatories,
			"observers":       c.Observers,
		})
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"party":     partyKey,
		"partyKey":  partyKey,
		"partyId":   pid,
		"contracts": uiContracts,
		"count":     len(uiContracts),
		"scope": map[string]interface{}{
			"applied":  scoped,
			"runId":    runID,
			"tradeRef": tradeRef,
		},
	})
}

func isSolumTemplate(templateID string) bool {
	parts := strings.Split(templateID, ":")
	if len(parts) < 3 {
		return false
	}
	module := parts[len(parts)-2]
	return module == "Solum.Main" || module == "Solum.Ceth"
}

func (s *Server) getLog(w http.ResponseWriter, r *http.Request) {
	entries := s.engine.LogEntries()
	writeJSON(w, http.StatusOK, map[string]interface{}{"log": entries})
}

func (s *Server) requireDemoAccess(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// An unconfigured local harness exposes reads only on loopback. Mutations
		// additionally require a non-simple header so a cross-origin HTML form
		// cannot drive the local ledger despite browser CORS response blocking.
		if s.mode == config.ModeLocal && s.writeToken == "" {
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				if r.Header.Get("Sec-Fetch-Site") == "cross-site" || r.Header.Get(localCommandHeader) != localCommandHeaderValue {
					writeJSON(w, http.StatusForbidden, map[string]string{
						"error": "local ledger commands require the X-Solum-Demo-Command header",
					})
					return
				}
			}
			next.ServeHTTP(w, r)
			return
		}
		if s.writeToken == "" {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{
				"error": "closed-simulation access is disabled on this deployment",
			})
			return
		}

		scheme, token, ok := strings.Cut(r.Header.Get("Authorization"), " ")
		if !ok || !strings.EqualFold(scheme, "Bearer") || !constantTimeEqual(token, s.writeToken) {
			w.Header().Set("WWW-Authenticate", `Bearer realm="Solum closed simulation"`)
			writeJSON(w, http.StatusUnauthorized, map[string]string{
				"error": "valid closed-simulation authorization is required",
			})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) demoAccessMode() string {
	if s.mode == config.ModeLocal && s.writeToken == "" {
		return "open_local_reads"
	}
	if s.writeToken == "" {
		return "disabled"
	}
	return "bearer_token_required"
}

func (s *Server) demoWriteAccessMode() string {
	if s.mode == config.ModeLocal && s.writeToken == "" {
		return "local_command_header_required"
	}
	return s.demoAccessMode()
}

func constantTimeEqual(got, want string) bool {
	gotHash := sha256.Sum256([]byte(got))
	wantHash := sha256.Sum256([]byte(want))
	return subtle.ConstantTimeCompare(gotHash[:], wantHash[:]) == 1
}

func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		next.ServeHTTP(w, r)
	})
}

func limitRequestBody(maxBytes int64) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Body != nil {
				r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
			}
			next.ServeHTTP(w, r)
		})
	}
}

func requireEmptyBody(w http.ResponseWriter, r *http.Request) bool {
	if r.Body == nil {
		return true
	}
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "request body too large"})
			return false
		}
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "could not read request body"})
		return false
	}
	if len(body) != 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "request body must be empty"})
		return false
	}
	return true
}

func apiMethodNotAllowed(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	http.Error(w, http.StatusText(http.StatusMethodNotAllowed), http.StatusMethodNotAllowed)
}

func apiNotFound(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
		return
	}
	http.NotFound(w, r)
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
