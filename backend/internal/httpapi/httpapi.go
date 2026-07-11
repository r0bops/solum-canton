package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/workflow"
)

type Server struct {
	client  *ledger.Client
	engine  *workflow.Engine
	parties map[string]string
	router  chi.Router
}

func NewServer(client *ledger.Client, engine *workflow.Engine) *Server {
	s := &Server{
		client:  client,
		engine:  engine,
		parties: engine.Parties(),
	}
	s.router = s.buildRouter()
	return s
}

func (s *Server) Handler() http.Handler { return s.router }

func (s *Server) buildRouter() chi.Router {
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(60 * time.Second))

	r.Get("/api/health", s.health)
	r.Get("/api/parties", s.listParties)
	r.Post("/api/demo/reset", s.resetDemo)
	r.Post("/api/steps/{step}/run", s.runStep)
	r.Get("/api/ledger/{partyKey}/contracts", s.getContracts)
	r.Get("/api/log", s.getLog)
	return r
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	pkgIDs, err := s.client.ListPackages()
	status := map[string]interface{}{"status": "ok"}
	if err != nil {
		status["ledgerError"] = err.Error()
	} else {
		status["packages"] = len(pkgIDs)
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *Server) listParties(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"parties": s.parties,
		"runId":   s.engine.RunID(),
	})
}

func (s *Server) resetDemo(w http.ResponseWriter, r *http.Request) {
	runID := fmt.Sprintf("run-%d", time.Now().UnixMilli())
	s.engine.Reset(runID)
	writeJSON(w, http.StatusOK, map[string]string{"runId": runID})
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
	pid, ok := s.parties[partyKey]
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "unknown party key: " + partyKey})
		return
	}
	contracts, err := s.client.QueryACS(pid)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"party":     partyKey,
		"partyId":   pid,
		"contracts": contracts,
		"count":     len(contracts),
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
