package workflow

import (
	"encoding/json"
	"fmt"
	"log"
	"sync"
	"time"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/registry"
)

// Engine drives the 6-step demo flow against known parties via JSON API.
// Step 6 runs the CIP-56 path: Match → BuyerAccept → allocate → Settle.
type Engine struct {
	mu        sync.Mutex
	client    *ledger.Client
	registry  *registry.Client
	mode      config.Mode
	parties   map[string]string
	cethAdmin string

	runID      string
	nextStep   int
	logEntries []LogEntry

	aliceKycCID       string
	bobKycCID         string
	aliceHoldingCID   string
	carolHoldingCID   string
	bobCethHoldingCID string
	bobCethTplCID     string
	testRulesCID      string
	sliceCID          string
	offerCID          string
	commitCID         string
	proposalCID       string
	instructionCID    string
	allocationCID     string
	settlementCID     string
	settlementUpdate  string
	allocationStatus  string
}

type StepResult struct {
	Step               int                     `json:"step"`
	Name               string                  `json:"name"`
	UpdateID           string                  `json:"updateId"`
	CreatedContracts   []ledger.ActiveContract `json:"createdContracts,omitempty"`
	Message            string                  `json:"message,omitempty"`
	SettlementUpdateID string                  `json:"settlementUpdateId,omitempty"`
	AllocationStatus   string                  `json:"allocationStatus,omitempty"`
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

func NewEngine(client *ledger.Client, parties map[string]string, reg *registry.Client, mode config.Mode, cethAdmin string) *Engine {
	if cethAdmin == "" {
		cethAdmin = parties["operator"]
	}
	return &Engine{
		client:           client,
		registry:         reg,
		mode:             mode,
		parties:          parties,
		cethAdmin:        cethAdmin,
		nextStep:         1,
		logEntries:       make([]LogEntry, 0),
		allocationStatus: "none",
	}
}

func (e *Engine) Parties() map[string]string { return e.parties }
func (e *Engine) RunID() string              { return e.runID }
func (e *Engine) NextStep() int              { return e.nextStep }
func (e *Engine) SettlementUpdateID() string { return e.settlementUpdate }
func (e *Engine) AllocationStatus() string   { return e.allocationStatus }
func (e *Engine) CethAdmin() string          { return e.cethAdmin }

func (e *Engine) Reset(runID string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.runID = runID
	e.nextStep = 1
	e.aliceKycCID = ""
	e.bobKycCID = ""
	e.aliceHoldingCID = ""
	e.carolHoldingCID = ""
	e.bobCethHoldingCID = ""
	e.bobCethTplCID = ""
	e.testRulesCID = ""
	e.sliceCID = ""
	e.offerCID = ""
	e.commitCID = ""
	e.proposalCID = ""
	e.instructionCID = ""
	e.allocationCID = ""
	e.settlementCID = ""
	e.settlementUpdate = ""
	e.allocationStatus = "none"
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
		sr, err = e.step6SettleCIP56()
	}
	if err != nil {
		e.appendLog(step, fmt.Sprintf("Step %d FAILED: %v", step, err), "")
		return StepResult{}, err
	}

	e.nextStep = step + 1
	sr.AllocationStatus = e.allocationStatus
	sr.SettlementUpdateID = e.settlementUpdate
	e.appendLog(step, sr.Message, sr.UpdateID)
	log.Printf("[step%d] OK updateId=%s", step, sr.UpdateID)
	return sr, nil
}

func (e *Engine) p(key string) string { return e.parties[key] }

func (e *Engine) appendLog(step int, text, updateID string) {
	e.logEntries = append(e.logEntries, LogEntry{
		Step: step, Text: text, UpdateID: updateID, Time: time.Now().Format("15:04:05"),
	})
}

func (e *Engine) step1Onboard() (StepResult, error) {
	op, alice, bob := e.p("operator"), e.p("alice"), e.p("bob")
	cnbv, sfc := e.p("reg_cnbv"), e.p("reg_sfc")
	tid := e.client.TemplateID("Solum.Main", "InvestorOnboarding")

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
	uid1 := tx.UpdateID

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
		Step: 1, Name: stepNames[1], UpdateID: uid1 + "," + tx.UpdateID,
		Message: "KYC credentials issued — Alice (MX), Bob (CO)",
	}, nil
}

func (e *Engine) step2Issue() (StepResult, error) {
	issuer, alice, carol := e.p("issuer"), e.p("alice"), e.p("carol")
	cnbv := e.p("reg_cnbv")
	tid := e.client.TemplateID("Solum.Main", "IssuanceProposal")

	issue := func(investor, amount string) (string, string, error) {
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
	if e.mode == config.ModeDevNet && e.registry != nil && e.registry.IsConfigured() {
		return e.step3FundDevNet()
	}
	return e.step3FundLocalTestToken()
}

func (e *Engine) step3FundLocalTestToken() (StepResult, error) {
	admin, bob := e.cethAdmin, e.p("bob")
	rulesTID := e.client.TemplateID("Solum.TestToken", "TestTokenRules")

	tx, err := e.client.SubmitCommands([]string{admin}, []map[string]interface{}{
		ledger.CreateCommand(rulesTID, map[string]interface{}{"admin": admin}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("create TestTokenRules: %w", err)
	}
	e.testRulesCID = tx.Created[0].ContractID

	tx, err = e.client.SubmitCommands([]string{admin}, []map[string]interface{}{
		ledger.ExerciseCommand(rulesTID, e.testRulesCID, "ProposeMint", map[string]interface{}{
			"owner": bob, "amount": "2.5", "instrumentId": "cETH",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("ProposeMint: %w", err)
	}
	propCID := firstCreatedOf(tx, "TestMintProposal")
	propTID := e.client.TemplateID("Solum.TestToken", "TestMintProposal")
	tx, err = e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.ExerciseCommand(propTID, propCID, "AcceptMint", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("AcceptMint: %w", err)
	}
	e.bobCethTplCID = firstCreatedOf(tx, "TestHolding")
	e.bobCethHoldingCID = e.bobCethTplCID
	e.allocationStatus = "funded"

	return StepResult{
		Step: 3, Name: stepNames[3], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "TestToken mints 2.5 cETH → Bob (hermetic CIP-56 stand-in)",
		AllocationStatus: e.allocationStatus,
	}, nil
}

func (e *Engine) step3FundDevNet() (StepResult, error) {
	return StepResult{}, fmt.Errorf(
		"DevNet cETH funding hop not runnable yet: need 7 party IDs in PARTIES_FILE " +
			"and real cETH on Rob's wallet. Options if cETH absent: raUSD same-registrar, " +
			"Canton Coin, or TransferInstruction two-step leg — ask Rob before continuing")
}

func (e *Engine) step4List() (StepResult, error) {
	alice, op, cnbv := e.p("alice"), e.p("operator"), e.p("reg_cnbv")
	holdTID := e.client.TemplateID("Solum.Main", "ShareHolding")
	offerTID := e.client.TemplateID("Solum.Settlement", "SellOffer")

	if e.aliceHoldingCID == "" {
		return StepResult{}, fmt.Errorf("no alice holding — run step 2 first")
	}

	tx, err := e.client.SubmitCommands([]string{alice}, []map[string]interface{}{
		ledger.ExerciseCommand(holdTID, e.aliceHoldingCID, "SplitHolding", map[string]interface{}{
			"splitAmount": "250.0",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("SplitHolding: %w", err)
	}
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
		sliceCID = tx.Created[len(tx.Created)-1].ContractID
		restCID = tx.Created[0].ContractID
	}
	if sliceCID == "" {
		return StepResult{}, fmt.Errorf("could not identify slice from split events")
	}
	e.sliceCID = sliceCID
	e.aliceHoldingCID = restCID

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
	tid := e.client.TemplateID("Solum.Settlement", "BuyCommitment")

	tx, err := e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.CreateCommand(tid, map[string]interface{}{
			"buyer": bob, "operator": op, "regulator": sfc,
			"companyId": "andes-robotics", "maxPriceCeth": "1.0",
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("BuyCommitment: %w", err)
	}
	e.commitCID = tx.Created[0].ContractID
	e.allocationStatus = "committed"

	return StepResult{
		Step: 5, Name: stepNames[5], UpdateID: tx.UpdateID,
		CreatedContracts: tx.Created,
		Message:          "Bob commits up to 1.0 cETH (pure intent, no lock) — Solum + SFC",
		AllocationStatus: e.allocationStatus,
	}, nil
}

func (e *Engine) step6SettleCIP56() (StepResult, error) {
	op, alice, bob := e.p("operator"), e.p("alice"), e.p("bob")
	offerTID := e.client.TemplateID("Solum.Settlement", "SellOffer")
	propTID := e.client.TemplateID("Solum.Settlement", "SettlementProposal")
	instrTID := e.client.TemplateID("Solum.Settlement", "SettlementInstruction")

	if e.offerCID == "" || e.commitCID == "" || e.aliceKycCID == "" || e.bobKycCID == "" {
		return StepResult{}, fmt.Errorf("missing offer/commit/kyc — run prior steps")
	}
	if e.bobCethHoldingCID == "" {
		return StepResult{}, fmt.Errorf("no bob cETH holding — run step 3 first")
	}

	// 1) Match
	tx, err := e.client.SubmitCommands([]string{op, alice}, []map[string]interface{}{
		ledger.ExerciseCommand(offerTID, e.offerCID, "Match", map[string]interface{}{
			"commitmentCid": e.commitCID,
			"sellerKycCid":  e.aliceKycCID,
			"buyerKycCid":   e.bobKycCID,
			"cethAdmin":     e.cethAdmin,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("Match: %w", err)
	}
	e.proposalCID = firstCreatedOf(tx, "SettlementProposal")
	e.allocationStatus = "matched"
	e.appendLog(6, "Match → SettlementProposal", tx.UpdateID)

	// 2) BuyerAccept
	tx, err = e.client.SubmitCommands([]string{bob}, []map[string]interface{}{
		ledger.ExerciseCommand(propTID, e.proposalCID, "BuyerAccept", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("BuyerAccept: %w", err)
	}
	e.instructionCID = firstCreatedOf(tx, "SettlementInstruction")
	e.allocationStatus = "pending"
	e.appendLog(6, "BuyerAccept → SettlementInstruction (AllocationRequest)", tx.UpdateID)

	// 3) Allocate
	allocCID, err := e.allocatePayment()
	if err != nil {
		return StepResult{}, fmt.Errorf("allocate: %w", err)
	}
	e.allocationCID = allocCID
	e.allocationStatus = "allocated"
	e.appendLog(6, "Allocated payment leg → "+shortCID(allocCID), "")

	// 4) Settle
	extraArgs := map[string]interface{}{
		"context": map[string]interface{}{"values": map[string]interface{}{}},
		"meta":    map[string]interface{}{"values": map[string]interface{}{}},
	}
	if e.mode == config.ModeDevNet && e.registry != nil && e.registry.IsConfigured() {
		ctxRaw, ctxErr := e.registry.GetExecuteTransferContext(allocCID, map[string]interface{}{
			"meta": map[string]interface{}{},
		})
		if ctxErr != nil {
			return StepResult{}, fmt.Errorf("execute-transfer choice context: %w", ctxErr)
		}
		var parsed map[string]interface{}
		if err := json.Unmarshal(ctxRaw, &parsed); err == nil {
			if cc, ok := parsed["choiceContext"]; ok {
				extraArgs["context"] = cc
			}
		}
	}

	tx, err = e.client.SubmitCommands([]string{op, alice, bob}, []map[string]interface{}{
		ledger.ExerciseCommand(instrTID, e.instructionCID, "Settle", map[string]interface{}{
			"allocationCid": allocCID,
			"holdingCid_":   e.bobCethHoldingCID,
			"extraArgs":     extraArgs,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("Settle: %w", err)
	}
	e.settlementCID = firstCreatedOf(tx, "SettlementRecord")
	e.settlementUpdate = tx.UpdateID
	e.allocationStatus = "settled"

	return StepResult{
		Step: 6, Name: stepNames[6], UpdateID: tx.UpdateID,
		CreatedContracts:   tx.Created,
		Message:            fmt.Sprintf("ATOMIC CIP-56 DvP — settlement updateId=%s", shortCID(tx.UpdateID)),
		SettlementUpdateID: tx.UpdateID,
		AllocationStatus:   e.allocationStatus,
	}, nil
}

func (e *Engine) allocatePayment() (string, error) {
	if e.mode == config.ModeDevNet && e.registry != nil && e.registry.IsConfigured() {
		return e.allocateDevNet()
	}
	return e.allocateLocalTestToken()
}

func (e *Engine) allocateLocalTestToken() (string, error) {
	admin, bob, alice, op := e.cethAdmin, e.p("bob"), e.p("alice"), e.p("operator")
	if e.testRulesCID == "" {
		return "", fmt.Errorf("no TestTokenRules — run step 3 first")
	}

	contracts, err := e.client.QueryACS(bob)
	if err != nil {
		return "", err
	}
	var requestedAt, allocateBefore, settleBefore string
	for _, c := range contracts {
		if c.ShortTemplate() == "SettlementInstruction" && c.ContractID == e.instructionCID {
			requestedAt = fmt.Sprint(c.CreateArguments["requestedAt"])
			allocateBefore = fmt.Sprint(c.CreateArguments["allocateBefore"])
			settleBefore = fmt.Sprint(c.CreateArguments["settleBefore"])
			break
		}
	}
	if requestedAt == "" || requestedAt == "<nil>" {
		now := time.Now().UTC()
		requestedAt = now.Add(-1 * time.Minute).Format(time.RFC3339Nano)
		allocateBefore = now.Add(20 * time.Minute).Format(time.RFC3339Nano)
		settleBefore = now.Add(40 * time.Minute).Format(time.RFC3339Nano)
	}

	allocation := map[string]interface{}{
		"settlement": map[string]interface{}{
			"executor": op,
			"settlementRef": map[string]interface{}{
				"id":  "solum-settlement",
				"cid": nil,
			},
			"requestedAt":    requestedAt,
			"allocateBefore": allocateBefore,
			"settleBefore":   settleBefore,
			"meta":           map[string]interface{}{"values": map[string]interface{}{}},
		},
		"transferLegId": "payment",
		"transferLeg": map[string]interface{}{
			"sender":   bob,
			"receiver": alice,
			"amount":   "0.8",
			"instrumentId": map[string]interface{}{
				"admin": admin,
				"id":    "cETH",
			},
			"meta": map[string]interface{}{"values": map[string]interface{}{}},
		},
	}

	rulesTID := e.client.TemplateID("Solum.TestToken", "TestTokenRules")
	tx, err := e.client.SubmitCommands([]string{bob, admin}, []map[string]interface{}{
		ledger.ExerciseCommand(rulesTID, e.testRulesCID, "Allocate", map[string]interface{}{
			"expectedAdmin":    admin,
			"allocation":       allocation,
			"inputHoldingCids": []string{e.bobCethHoldingCID},
		}),
	})
	if err != nil {
		return "", fmt.Errorf("TestTokenRules.Allocate: %w", err)
	}
	allocCID := firstCreatedOf(tx, "TestAllocation")
	if allocCID == "" {
		for _, c := range tx.Created {
			if c.ShortTemplate() == "TestAllocation" {
				allocCID = c.ContractID
				break
			}
		}
	}
	if allocCID == "" {
		return "", fmt.Errorf("no allocation created in allocate tx (created=%d)", len(tx.Created))
	}
	return allocCID, nil
}

func (e *Engine) allocateDevNet() (string, error) {
	return "", fmt.Errorf(
		"DevNet allocate requires party IDs + DAR upload + cETH holdings on bob; " +
			"finalize DAML against local tests first, then ask Rob for operator Telegram upload")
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
	if len(cid) <= 16 {
		return cid
	}
	return cid[:14] + "…"
}
