package workflow

import (
	"fmt"
	"log"
	"sync"
	"time"

	"solum-canton/backend/internal/ledger"
)

// Engine drives the 6-step demo flow against known parties via JSON API.
type Engine struct {
	mu      sync.Mutex
	client  *ledger.Client
	parties map[string]string // key → party id

	runID      string
	nextStep   int // 1..7 (7 = all done)
	logEntries []LogEntry

	// CIDs produced by steps (required by later steps)
	aliceKycCID     string
	bobKycCID       string
	aliceHoldingCID string
	carolHoldingCID string
	bobCethCID      string
	sliceCID        string
	offerCID        string
	commitCID       string
	settlementCID   string
}

type StepResult struct {
	Step             int                     `json:"step"`
	Name             string                  `json:"name"`
	UpdateID         string                  `json:"updateId"`
	CreatedContracts []ledger.ActiveContract `json:"createdContracts,omitempty"`
	Message          string                  `json:"message,omitempty"`
}

type LogEntry struct {
	Step     int    `json:"step"`
	Text     string `json:"text"`
	UpdateID string `json:"updateId,omitempty"`
	Time     string `json:"time,omitempty"`
}

var stepNames = map[int]string{
	1: "Onboard investors",
	2: "Issue shares",
	3: "Fund the buyer",
	4: "List a slice",
	5: "Commit funds",
	6: "Atomic settlement",
}

func NewEngine(client *ledger.Client, parties map[string]string) *Engine {
	return &Engine{
		client:     client,
		parties:    parties,
		nextStep:   1,
		logEntries: make([]LogEntry, 0),
	}
}

func (e *Engine) Parties() map[string]string { return e.parties }
func (e *Engine) RunID() string              { return e.runID }
func (e *Engine) NextStep() int              { return e.nextStep }

func (e *Engine) Reset(runID string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.runID = runID
	e.nextStep = 1
	e.aliceKycCID = ""
	e.bobKycCID = ""
	e.aliceHoldingCID = ""
	e.carolHoldingCID = ""
	e.bobCethCID = ""
	e.sliceCID = ""
	e.offerCID = ""
	e.commitCID = ""
	e.settlementCID = ""
	e.logEntries = []LogEntry{{
		Text: fmt.Sprintf("Reset — runId=%s", runID),
		Time: time.Now().Format("15:04:05"),
	}}
}

func (e *Engine) LogEntries() []LogEntry {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]LogEntry{}, e.logEntries...)
}

func (e *Engine) ExecuteStep(step int) (StepResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if step < 1 || step > 6 {
		return StepResult{}, fmt.Errorf("step must be 1-6")
	}
	if step != e.nextStep {
		return StepResult{}, fmt.Errorf("expected step %d, got %d", e.nextStep, step)
	}

	e.appendLog(step, fmt.Sprintf("Step %d started: %s", step, stepNames[step]), "")

	var (
		sr  StepResult
		err error
	)
	switch step {
	case 1:
		sr, err = e.step1Onboard()
	case 2:
		sr, err = e.step2Issue()
	case 3:
		sr, err = e.step3Fund()
	case 4:
		sr, err = e.step4List()
	case 5:
		sr, err = e.step5Commit()
	case 6:
		sr, err = e.step6Settle()
	}
	if err != nil {
		e.appendLog(step, fmt.Sprintf("Step %d FAILED: %v", step, err), "")
		return StepResult{}, err
	}

	e.nextStep = step + 1
	e.appendLog(step, sr.Message, sr.UpdateID)
	log.Printf("[step%d] OK updateId=%s", step, sr.UpdateID)
	return sr, nil
}

func (e *Engine) p(key string) string {
	return e.parties[key]
}

func (e *Engine) appendLog(step int, text, updateID string) {
	e.logEntries = append(e.logEntries, LogEntry{
		Step:     step,
		Text:     text,
		UpdateID: updateID,
		Time:     time.Now().Format("15:04:05"),
	})
}

func (e *Engine) step1Onboard() (StepResult, error) {
	op, alice, bob := e.p("operator"), e.p("alice"), e.p("bob")
	cnbv, sfc := e.p("reg_cnbv"), e.p("reg_sfc")
	tid := e.client.TemplateID("Solum.Main", "InvestorOnboarding")

	// Alice KYC
	tx, err := e.client.SubmitCommands([]string{op}, []map[string]interface{}{
		ledger.CreateCommand(tid, map[string]interface{}{
			"operator": op, "investor": alice, "regulator": cnbv,
			"jurisdiction": "MX", "kycRef": "kyc-alice-001",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("create alice onboarding: %w", err)
	}
	obCID := tx.Created[0].ContractID
	tx, err = e.client.SubmitCommands([]string{alice}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, obCID, "AcceptOnboarding", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("alice AcceptOnboarding: %w", err)
	}
	e.aliceKycCID = firstCreatedOf(tx, "VerifiedInvestor")
	aliceUpdate := tx.UpdateID

	// Bob KYC
	tx, err = e.client.SubmitCommands([]string{op}, []map[string]interface{}{
		ledger.CreateCommand(tid, map[string]interface{}{
			"operator": op, "investor": bob, "regulator": sfc,
			"jurisdiction": "CO", "kycRef": "kyc-bob-001",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("create bob onboarding: %w", err)
	}
	obCID = tx.Created[0].ContractID
	tx, err = e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, obCID, "AcceptOnboarding", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("bob AcceptOnboarding: %w", err)
	}
	e.bobKycCID = firstCreatedOf(tx, "VerifiedInvestor")

	return StepResult{
		Step: 1, Name: stepNames[1], UpdateID: aliceUpdate + "," + tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "KYC credentials issued — Alice (MX), Bob (CO)",
	}, nil
}

func (e *Engine) step2Issue() (StepResult, error) {
	issuer, alice, carol := e.p("issuer"), e.p("alice"), e.p("carol")
	cnbv := e.p("reg_cnbv")
	tid := e.client.TemplateID("Solum.Main", "IssuanceProposal")

	issue := func(investor string, amount string) (string, string, error) {
		tx, err := e.client.SubmitCommands([]string{issuer}, []map[string]interface{}{
			ledger.CreateCommand(tid, map[string]interface{}{
				"issuer": issuer, "investor": investor, "regulator": cnbv,
				"companyId": "andes-robotics", "shareClass": "A", "amount": amount,
			}),
		})
		if err != nil {
			return "", "", err
		}
		propCID := tx.Created[0].ContractID
		tx, err = e.client.SubmitCommands([]string{investor}, []map[string]interface{}{
			ledger.ExerciseCommand(tid, propCID, "AcceptIssuance", nil),
		})
		if err != nil {
			return "", "", err
		}
		return firstCreatedOf(tx, "ShareHolding"), tx.UpdateID, nil
	}

	var err error
	var updateID string
	e.aliceHoldingCID, updateID, err = issue(alice, "1000.0")
	if err != nil {
		return StepResult{}, fmt.Errorf("issue alice: %w", err)
	}
	e.carolHoldingCID, _, err = issue(carol, "500.0")
	if err != nil {
		return StepResult{}, fmt.Errorf("issue carol: %w", err)
	}

	return StepResult{
		Step: 2, Name: stepNames[2], UpdateID: updateID,
		Message: "AndesRobotics issues 1,000 sh → Alice · 500 sh → Carol",
	}, nil
}

func (e *Engine) step3Fund() (StepResult, error) {
	// Mock cETH registry = operator (local stand-in for onRails)
	registry, op, bob := e.p("operator"), e.p("operator"), e.p("bob")
	tid := e.client.TemplateID("Solum.Ceth", "CethMintProposal")

	tx, err := e.client.SubmitCommands([]string{registry}, []map[string]interface{}{
		ledger.CreateCommand(tid, map[string]interface{}{
			"registry": registry, "owner": bob, "amount": "2.5", "operator": op,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("mint proposal: %w", err)
	}
	mintCID := tx.Created[0].ContractID
	tx, err = e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, mintCID, "AcceptCeth", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("AcceptCeth: %w", err)
	}
	e.bobCethCID = firstCreatedOf(tx, "CethHolding")

	return StepResult{
		Step: 3, Name: stepNames[3], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "onRails mints 2.5 cETH → Bob",
	}, nil
}

func (e *Engine) step4List() (StepResult, error) {
	alice, op, cnbv := e.p("alice"), e.p("operator"), e.p("reg_cnbv")
	holdTID := e.client.TemplateID("Solum.Main", "ShareHolding")
	offerTID := e.client.TemplateID("Solum.Main", "SellOffer")

	if e.aliceHoldingCID == "" {
		return StepResult{}, fmt.Errorf("no alice holding — run step 2 first")
	}

	// Split 250 from Alice's 1000
	tx, err := e.client.SubmitCommands([]string{alice}, []map[string]interface{}{
		ledger.ExerciseCommand(holdTID, e.aliceHoldingCID, "SplitHolding", map[string]interface{}{
			"splitAmount": "250.0",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("SplitHolding: %w", err)
	}
	// SplitHolding creates rest then part — second ShareHolding is the slice
	var sliceCID, restCID string
	for _, c := range tx.Created {
		if c.ShortTemplate() == "ShareHolding" {
			amt := fmt.Sprint(c.CreateArguments["amount"])
			if amt == "250.0" || amt == "250" {
				sliceCID = c.ContractID
			} else {
				restCID = c.ContractID
			}
		}
	}
	if sliceCID == "" && len(tx.Created) >= 2 {
		// Fallback: part is typically last
		sliceCID = tx.Created[len(tx.Created)-1].ContractID
		restCID = tx.Created[0].ContractID
	}
	if sliceCID == "" {
		return StepResult{}, fmt.Errorf("could not identify slice from split events")
	}
	e.sliceCID = sliceCID
	e.aliceHoldingCID = restCID // remaining 750

	// SellOffer on the slice
	tx, err = e.client.SubmitCommands([]string{alice}, []map[string]interface{}{
		ledger.CreateCommand(offerTID, map[string]interface{}{
			"seller": alice, "operator": op, "regulator": cnbv,
			"holdingCid": sliceCID,
			"companyId":  "andes-robotics", "shareClass": "A",
			"amount": "250.0", "priceCeth": "0.8",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("SellOffer: %w", err)
	}
	e.offerCID = tx.Created[0].ContractID

	return StepResult{
		Step: 4, Name: stepNames[4], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "Alice lists 250 sh at 0.8 cETH — visible to Solum + CNBV only",
	}, nil
}

func (e *Engine) step5Commit() (StepResult, error) {
	bob, op, sfc := e.p("bob"), e.p("operator"), e.p("reg_sfc")
	tid := e.client.TemplateID("Solum.Main", "BuyCommitment")

	if e.bobCethCID == "" {
		return StepResult{}, fmt.Errorf("no bob cETH — run step 3 first")
	}

	tx, err := e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.CreateCommand(tid, map[string]interface{}{
			"buyer": bob, "operator": op, "regulator": sfc,
			"companyId": "andes-robotics", "maxPriceCeth": "1.0",
			"cethCid": e.bobCethCID,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("BuyCommitment: %w", err)
	}
	e.commitCID = tx.Created[0].ContractID

	return StepResult{
		Step: 5, Name: stepNames[5], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "Bob commits up to 1.0 cETH — visible to Solum + SFC only",
	}, nil
}

func (e *Engine) step6Settle() (StepResult, error) {
	op, alice := e.p("operator"), e.p("alice")
	tid := e.client.TemplateID("Solum.Main", "SellOffer")

	if e.offerCID == "" || e.commitCID == "" || e.aliceKycCID == "" || e.bobKycCID == "" {
		return StepResult{}, fmt.Errorf("missing offer/commit/kyc — run prior steps")
	}

	// MatchAndSettle needs operator (controller) + seller (signatory of offer)
	// so ExecuteBuy's operator+seller controllers are authorized.
	tx, err := e.client.SubmitCommands([]string{op, alice}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.offerCID, "MatchAndSettle", map[string]interface{}{
			"commitmentCid": e.commitCID,
			"sellerKycCid":  e.aliceKycCID,
			"buyerKycCid":   e.bobKycCID,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("MatchAndSettle: %w", err)
	}
	e.settlementCID = firstCreatedOf(tx, "SettlementRecord")

	return StepResult{
		Step: 6, Name: stepNames[6], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          fmt.Sprintf("ATOMIC TX — settlement cid=%s", shortCID(e.settlementCID)),
	}, nil
}

func firstCreatedOf(tx *ledger.TxResult, shortName string) string {
	for _, c := range tx.Created {
		if c.ShortTemplate() == shortName {
			return c.ContractID
		}
	}
	if len(tx.Created) > 0 {
		return tx.Created[0].ContractID
	}
	return ""
}

func shortCID(cid string) string {
	if len(cid) <= 12 {
		return cid
	}
	return cid[:12] + "…"
}
