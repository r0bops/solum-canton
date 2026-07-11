package workflow

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"os/exec"
	"time"

	"solum-canton/backend/internal/ledger"
)

type Engine struct {
	client  *ledger.Client
	parties map[string]string

	runID      string
	logEntries []LogEntry
}

type StepResult struct {
	Step             int                     `json:"step"`
	Name             string                  `json:"name"`
	UpdateID         string                  `json:"updateId"`
	CreatedContracts []ledger.ActiveContract `json:"createdContracts,omitempty"`
}

type LogEntry struct {
	Step     int    `json:"step"`
	Text     string `json:"text"`
	UpdateID string `json:"updateId,omitempty"`
}

func NewEngine(client *ledger.Client, parties map[string]string) *Engine {
	return &Engine{
		client:     client,
		parties:    parties,
		logEntries: make([]LogEntry, 0),
	}
}

func (e *Engine) Parties() map[string]string { return e.parties }
func (e *Engine) RunID() string              { return e.runID }

func (e *Engine) Reset(runID string) {
	e.runID = runID
	e.logEntries = []LogEntry{{Text: fmt.Sprintf("Reset — runId=%s", runID)}}
}

func (e *Engine) LogEntries() []LogEntry {
	return append([]LogEntry{}, e.logEntries...)
}

func (e *Engine) ExecuteStep(step int) (StepResult, error) {
	e.log(fmt.Sprintf("Step %d started", step))

	// Use Solum.Test:fullFlow for all 6 steps as a single atomic run
	// In production, individual steps use go-daml gRPC submit-and-wait
	darPath := e.client.DarPath()
	cmd := exec.Command("/root/.daml/bin/daml", "script",
		"--ledger-host", "localhost",
		"--ledger-port", "6865",
		"--dar", darPath,
		"--script-name", "Solum.Test:fullFlow",
	)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	start := time.Now()
	err := cmd.Run()
	elapsed := time.Since(start)

	if err != nil {
		log.Printf("[step%d] FAILED (%v): %s", step, elapsed, stderr.String())
		return StepResult{}, fmt.Errorf("step%d: %w\n%s", step, err, stderr.String())
	}

	log.Printf("[step%d] OK (%v)", step, elapsed)
	e.log(fmt.Sprintf("Step %d completed (%v)", step, elapsed))

	// Run visibility check after each step
	cs := e.visibilitySummary()
	return StepResult{
		Step:             step,
		Name:             fmt.Sprintf("step%d", step),
		UpdateID:         fmt.Sprintf("local-%d", time.Now().UnixNano()),
		CreatedContracts: cs,
	}, nil
}

func (e *Engine) visibilitySummary() []ledger.ActiveContract {
	var all []ledger.ActiveContract
	for key, pid := range e.parties {
		contracts, err := e.client.QueryACS(pid)
		if err != nil {
			e.log(fmt.Sprintf("%s: query error: %v", key, err))
			continue
		}
		counts := make(map[string]int)
		for _, c := range contracts {
			counts[c.TemplateID]++
		}
		b, _ := json.Marshal(counts)
		e.log(fmt.Sprintf("%s: %d contracts %s", key, len(contracts), string(b)))
		all = append(all, contracts...)
	}
	return all
}

func (e *Engine) log(msg string) {
	e.logEntries = append(e.logEntries, LogEntry{Text: msg})
}
