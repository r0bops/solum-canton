package httpapi

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/workflow"
)

type Server struct {
	client  *ledger.Client
	engine  *workflow.Engine
	parties map[string]string
	mode    config.Mode
	demoFS  fs.FS // optional embedded demo/
	router  chi.Router
}

func NewServer(client *ledger.Client, engine *workflow.Engine, mode config.Mode, demoFS fs.FS) *Server {
	s := &Server{
		client:  client,
		engine:  engine,
		parties: engine.Parties(),
		mode:    mode,
		demoFS:  demoFS,
	}
	s.router = s.buildRouter()
	return s
}

func (s *Server) Handler() http.Handler { return s.router }

func (s *Server) buildRouter() chi.Router {
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(120 * time.Second))

	r.Get("/api/health", s.health)
	r.Get("/api/parties", s.listParties)
	r.Post("/api/demo/reset", s.resetDemo)
	r.Post("/api/steps/{step}/run", s.runStep)
	r.Get("/api/ledger/{partyKey}/contracts", s.getContracts)
	r.Get("/api/log", s.getLog)

	if s.demoFS != nil {
		r.Get("/*", s.serveDemo)
		r.Get("/", s.serveDemo)
	}
	return r
}

func (s *Server) serveDemo(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimPrefix(r.URL.Path, "/")
	if p == "" || p == "/" {
		p = "index.html"
	}
	if strings.HasPrefix(p, "api/") {
		http.NotFound(w, r)
		return
	}
	// Prevent path traversal
	p = path.Clean(p)
	if p == "." || strings.HasPrefix(p, "..") {
		http.NotFound(w, r)
		return
	}
	data, err := fs.ReadFile(s.demoFS, p)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	ctype := "application/octet-stream"
	switch {
	case strings.HasSuffix(p, ".html"):
		ctype = "text/html; charset=utf-8"
	case strings.HasSuffix(p, ".js"):
		ctype = "application/javascript; charset=utf-8"
	case strings.HasSuffix(p, ".css"):
		ctype = "text/css; charset=utf-8"
	case strings.HasSuffix(p, ".svg"):
		ctype = "image/svg+xml"
	case strings.HasSuffix(p, ".png"):
		ctype = "image/png"
	case strings.HasSuffix(p, ".ico"):
		ctype = "image/x-icon"
	}
	w.Header().Set("Content-Type", ctype)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	pkgIDs, err := s.client.ListPackages()
	status := map[string]interface{}{
		"status":             "ok",
		"mode":               string(s.mode),
		"runId":              s.engine.RunID(),
		"nextStep":           s.engine.NextStep(),
		"allocationStatus":   s.engine.AllocationStatus(),
		"settlementUpdateId": s.engine.SettlementUpdateID(),
	}
	if err != nil {
		status["ledgerError"] = err.Error()
	} else {
		status["packages"] = len(pkgIDs)
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *Server) listParties(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"parties":  s.parties,
		"runId":    s.engine.RunID(),
		"mode":     string(s.mode),
		"nextStep": s.engine.NextStep(),
	})
}

func (s *Server) resetDemo(w http.ResponseWriter, r *http.Request) {
	runID := fmt.Sprintf("run-%d", time.Now().UnixMilli())
	s.engine.Reset(runID)
	writeJSON(w, http.StatusOK, map[string]string{"runId": runID, "mode": string(s.mode)})
}

func (s *Server) runStep(w http.ResponseWriter, r *http.Request) {
	stepStr := chi.URLParam(r, "step")
	step, err := strconv.Atoi(stepStr)
	if err != nil || step < 1 || step > 6 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "step must be 1-6"})
		return
	}
	sr, err := s.engine.ExecuteStep(step)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, sr)
}

func (s *Server) getContracts(w http.ResponseWriter, r *http.Request) {
	partyKey := chi.URLParam(r, "partyKey")
	// Accept both frontend ids (cnbv/sfc) and backend keys (reg_cnbv/reg_sfc)
	key := partyKey
	if key == "cnbv" {
		key = "reg_cnbv"
	}
	if key == "sfc" {
		key = "reg_sfc"
	}
	pid, ok := s.parties[key]
	if !ok {
		// also try as-is against all keys
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown party key: " + partyKey})
		return
	}
	contracts, err := s.client.QueryACS(pid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	// Normalize for UI: short template name + flat fields
	uiContracts := make([]map[string]interface{}, 0, len(contracts))
	for _, c := range contracts {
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
		"partyKey":  key,
		"partyId":   pid,
		"contracts": uiContracts,
		"count":     len(uiContracts),
		"runId":     r.URL.Query().Get("runId"),
	})
}

func (s *Server) getLog(w http.ResponseWriter, r *http.Request) {
	entries := s.engine.LogEntries()
	writeJSON(w, http.StatusOK, map[string]interface{}{"log": entries})
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
