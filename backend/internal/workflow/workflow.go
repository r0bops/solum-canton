package workflow

import (
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"solum-canton/backend/internal/ledger"
)

const (
	fundID             = "GEFI-2019"
	fundName           = "Growth Equity Fund I"
	assetClass         = "Private Equity"
	initialFundUnits   = "25000.0"
	offeredFundUnits   = "12500.0"
	initialBuyerCeth   = "25000.0"
	totalPriceCeth     = "18125.0"
	sellerJurisdiction = "US-CA"
	buyerJurisdiction  = "UK-FCA"
)

// Engine drives the closed LP-secondary workflow against known Canton
// parties. It stores only contract IDs needed to continue the current
// session; Canton remains the source of truth for committed contracts.
type Engine struct {
	mu      sync.Mutex
	metaMu  sync.RWMutex
	logMu   sync.RWMutex
	client  *ledger.Client
	parties map[string]string

	runID      string
	nextStep   int // 1..7 (7 = complete)
	logEntries []LogEntry
	tradeRef   string

	fundProposalCID       string
	buyerCredentialCID    string
	cethMintProposalCID   string
	sellerFundInterestCID string
	buyerCethHoldingCID   string
	cethReservationCID    string
	directedOfferCID      string
	transferRequestCID    string
	approvedTransferCID   string
	settlementCID         string
	regulatorReceiptCIDs  []string
}

type StepResult struct {
	Step               int                     `json:"step"`
	Name               string                  `json:"name"`
	UpdateID           string                  `json:"updateId"`
	LedgerTransactions int                     `json:"ledgerTransactions"`
	Atomic             bool                    `json:"atomic"`
	CreatedContracts   []ledger.ActiveContract `json:"createdContracts,omitempty"`
	ArchivedContracts  []string                `json:"archivedContracts,omitempty"`
	Settlement         *SettlementArtifacts    `json:"settlement,omitempty"`
	Message            string                  `json:"message,omitempty"`
}

type SettlementArtifacts struct {
	Record            ledger.ActiveContract   `json:"record"`
	RegulatorReceipts []ledger.ActiveContract `json:"regulatorReceipts"`
}

type LogEntry struct {
	Step     int    `json:"step"`
	Text     string `json:"text"`
	UpdateID string `json:"updateId,omitempty"`
	Time     string `json:"time,omitempty"`
}

type StepDefinition struct {
	Step               int    `json:"step"`
	Name               string `json:"name"`
	LedgerAction       string `json:"ledgerAction"`
	Controller         string `json:"controller"`
	LedgerTransactions int    `json:"ledgerTransactions"`
	Atomic             bool   `json:"atomic"`
}

var stepDefinitions = []StepDefinition{
	{
		Step: 1, Name: "Initialize eligible positions",
		LedgerAction:       "Accept FundInterestProposal and CethMintProposal; issue InvestorCredential",
		Controller:         "Fund manager, seller, buyer, operator, and test cETH registry",
		LedgerTransactions: 2,
		Atomic:             false,
	},
	{
		Step: 2, Name: "Create directed offer",
		LedgerAction:       "FundInterest.CreateDirectedOffer",
		Controller:         "Seller",
		LedgerTransactions: 1,
		Atomic:             true,
	},
	{
		Step: 3, Name: "Reserve cETH",
		LedgerAction:       "CethHolding.ReserveCeth",
		Controller:         "Buyer",
		LedgerTransactions: 1,
		Atomic:             true,
	},
	{
		Step: 4, Name: "Accept private offer",
		LedgerAction:       "DirectedOffer.AcceptOffer",
		Controller:         "Buyer",
		LedgerTransactions: 1,
		Atomic:             true,
	},
	{
		Step: 5, Name: "Record GP consent",
		LedgerAction:       "TransferRequest.ApproveTransfer",
		Controller:         "Fund manager",
		LedgerTransactions: 1,
		Atomic:             true,
	},
	{
		Step: 6, Name: "Atomic DvP settlement",
		LedgerAction:       "ApprovedTransfer.SettleAtomically",
		Controller:         "Solum operator",
		LedgerTransactions: 1,
		Atomic:             true,
	},
}

// ResetResult describes the in-memory workflow session reset. A reset never
// archives or deletes contracts that were already committed to Canton.
type ResetResult struct {
	RunID         string
	PreviousRunID string
}

type Status struct {
	RunID    string
	NextStep int
	TradeRef string
}

type StepOrderError struct {
	Expected int
	Got      int
}

func (e *StepOrderError) Error() string {
	return fmt.Sprintf("expected step %d, got %d", e.Expected, e.Got)
}

func NewEngine(client *ledger.Client, parties map[string]string) *Engine {
	partiesCopy := make(map[string]string, len(parties))
	for key, party := range parties {
		partiesCopy[key] = party
	}
	return &Engine{
		client:               client,
		parties:              partiesCopy,
		nextStep:             1,
		logEntries:           make([]LogEntry, 0),
		regulatorReceiptCIDs: make([]string, 0),
	}
}

func Definitions() []StepDefinition {
	definitions := make([]StepDefinition, len(stepDefinitions))
	copy(definitions, stepDefinitions)
	return definitions
}

func (e *Engine) Parties() map[string]string {
	parties := make(map[string]string, len(e.parties))
	for key, party := range e.parties {
		parties[key] = party
	}
	return parties
}

func (e *Engine) RunID() string {
	e.metaMu.RLock()
	defer e.metaMu.RUnlock()
	return e.runID
}

func (e *Engine) NextStep() int {
	e.metaMu.RLock()
	defer e.metaMu.RUnlock()
	return e.nextStep
}

func (e *Engine) Status() Status {
	e.metaMu.RLock()
	defer e.metaMu.RUnlock()
	return Status{RunID: e.runID, NextStep: e.nextStep, TradeRef: e.tradeRef}
}

func (e *Engine) ResetSession(runID string) ResetResult {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.metaMu.Lock()
	defer e.metaMu.Unlock()

	previousRunID := e.runID
	e.runID = runID
	e.nextStep = 1
	e.tradeRef = "SLM-" + runID
	e.fundProposalCID = ""
	e.buyerCredentialCID = ""
	e.cethMintProposalCID = ""
	e.sellerFundInterestCID = ""
	e.buyerCethHoldingCID = ""
	e.cethReservationCID = ""
	e.directedOfferCID = ""
	e.transferRequestCID = ""
	e.approvedTransferCID = ""
	e.settlementCID = ""
	e.regulatorReceiptCIDs = []string{}
	e.logMu.Lock()
	e.logEntries = []LogEntry{{
		Text: "LP-secondary workflow session initialized; existing Canton contracts were not archived",
		Time: time.Now().UTC().Format("15:04:05Z"),
	}}
	e.logMu.Unlock()
	return ResetResult{RunID: runID, PreviousRunID: previousRunID}
}

func (e *Engine) LogEntries() []LogEntry {
	e.logMu.RLock()
	defer e.logMu.RUnlock()
	return append([]LogEntry{}, e.logEntries...)
}

func (e *Engine) ExecuteStep(step int) (StepResult, error) {
	e.mu.Lock()
	defer e.mu.Unlock()

	if step < 1 || step > len(stepDefinitions) {
		return StepResult{}, fmt.Errorf("step must be 1-%d", len(stepDefinitions))
	}
	e.metaMu.RLock()
	expectedStep := e.nextStep
	e.metaMu.RUnlock()
	if step != expectedStep {
		return StepResult{}, &StepOrderError{Expected: expectedStep, Got: step}
	}

	definition := stepDefinitions[step-1]
	e.appendLog(step, fmt.Sprintf("Step %d started: %s", step, definition.Name), "")

	var (
		result StepResult
		err    error
	)
	switch step {
	case 1:
		result, err = e.step1InitializePositions()
	case 2:
		result, err = e.step2CreateDirectedOffer()
	case 3:
		result, err = e.step3ReserveCeth()
	case 4:
		result, err = e.step4AcceptOffer()
	case 5:
		result, err = e.step5ApproveTransfer()
	case 6:
		result, err = e.step6SettleAtomically()
	}
	if err != nil {
		e.appendLog(step, fmt.Sprintf("Step %d FAILED: %v", step, err), "")
		return StepResult{}, err
	}

	e.metaMu.Lock()
	e.nextStep = step + 1
	e.metaMu.Unlock()
	e.appendLog(step, result.Message, result.UpdateID)
	log.Printf("[step%d] OK updateId=%s", step, result.UpdateID)
	return result, nil
}

func (e *Engine) appendLog(step int, text, updateID string) {
	e.logMu.Lock()
	defer e.logMu.Unlock()
	e.logEntries = append(e.logEntries, LogEntry{
		Step:     step,
		Text:     text,
		UpdateID: updateID,
		Time:     time.Now().UTC().Format("15:04:05Z"),
	})
}

func (e *Engine) p(key string) string {
	return e.parties[key]
}

func (e *Engine) step1InitializePositions() (StepResult, error) {
	operator := e.p("operator")
	fundManager := e.p("fund_manager")
	seller := e.p("seller")
	buyer := e.p("buyer")
	sellerRegulator := e.p("reg_seller")
	buyerRegulator := e.p("reg_buyer")
	cethRegistry := e.p("ceth_registry")

	created := make([]ledger.ActiveContract, 0, 5)
	archived := make([]string, 0, 2)
	updateIDs := make([]string, 0, 2)
	ledgerTransactions := 0

	setupComplete := e.fundProposalCID != "" && e.buyerCredentialCID != "" && e.cethMintProposalCID != ""
	setupEmpty := e.fundProposalCID == "" && e.buyerCredentialCID == "" && e.cethMintProposalCID == ""
	if !setupComplete && !setupEmpty {
		return StepResult{}, fmt.Errorf("incomplete setup state; reset the workflow session")
	}

	if setupEmpty {
		proposalTID := e.client.TemplateID("Solum.Main", "FundInterestProposal")
		credentialTID := e.client.TemplateID("Solum.Main", "InvestorCredential")
		mintTID := e.client.TemplateID("Solum.Ceth", "CethMintProposal")
		validUntil := time.Now().UTC().Add(7 * 24 * time.Hour).Format(time.RFC3339Nano)

		tx, err := e.client.SubmitCommands(
			[]string{fundManager, operator, buyer, cethRegistry},
			[]map[string]interface{}{
				ledger.CreateCommand(proposalTID, map[string]interface{}{
					"fundManager": fundManager, "owner": seller,
					"ownerRegulator": sellerRegulator, "ownerJurisdiction": sellerJurisdiction,
					"operator": operator, "cethRegistry": cethRegistry,
					"fundId": fundID, "fundName": fundName, "assetClass": assetClass,
					"units": initialFundUnits,
				}),
				ledger.CreateCommand(credentialTID, map[string]interface{}{
					"operator": operator, "investor": buyer, "regulator": buyerRegulator,
					"jurisdiction":  buyerJurisdiction,
					"credentialRef": "KYC-" + e.tradeRef, "validUntil": validUntil,
				}),
				ledger.CreateCommand(mintTID, map[string]interface{}{
					"registry": cethRegistry, "owner": buyer, "amount": initialBuyerCeth,
				}),
			},
		)
		if err != nil {
			return StepResult{}, fmt.Errorf("create initial LP-secondary positions: %w", err)
		}

		proposal, err := requireCreatedOf(tx, "FundInterestProposal")
		if err != nil {
			return StepResult{}, err
		}
		credential, err := requireCreatedOf(tx, "InvestorCredential")
		if err != nil {
			return StepResult{}, err
		}
		mintProposal, err := requireCreatedOf(tx, "CethMintProposal")
		if err != nil {
			return StepResult{}, err
		}
		e.fundProposalCID = proposal.ContractID
		e.buyerCredentialCID = credential.ContractID
		e.cethMintProposalCID = mintProposal.ContractID
		created = append(created, tx.Created...)
		archived = append(archived, tx.Archived...)
		updateIDs = append(updateIDs, tx.UpdateID)
		ledgerTransactions++
	}

	positionsComplete := e.sellerFundInterestCID != "" && e.buyerCethHoldingCID != ""
	positionsEmpty := e.sellerFundInterestCID == "" && e.buyerCethHoldingCID == ""
	if !positionsComplete && !positionsEmpty {
		return StepResult{}, fmt.Errorf("incomplete accepted-position state; reset the workflow session")
	}
	if positionsEmpty {
		proposalTID := e.client.TemplateID("Solum.Main", "FundInterestProposal")
		mintTID := e.client.TemplateID("Solum.Ceth", "CethMintProposal")
		tx, err := e.client.SubmitCommands(
			[]string{seller, buyer},
			[]map[string]interface{}{
				ledger.ExerciseCommand(proposalTID, e.fundProposalCID, "AcceptFundInterest", nil),
				ledger.ExerciseCommand(mintTID, e.cethMintProposalCID, "AcceptCeth", nil),
			},
		)
		if err != nil {
			return StepResult{}, fmt.Errorf("accept fund interest and test cETH: %w", err)
		}

		interest, err := requireCreatedOf(tx, "FundInterest")
		if err != nil {
			return StepResult{}, err
		}
		cethHolding, err := requireCreatedOf(tx, "CethHolding")
		if err != nil {
			return StepResult{}, err
		}
		e.sellerFundInterestCID = interest.ContractID
		e.buyerCethHoldingCID = cethHolding.ContractID
		created = append(created, tx.Created...)
		archived = append(archived, tx.Archived...)
		updateIDs = append(updateIDs, tx.UpdateID)
		ledgerTransactions++
	}

	return StepResult{
		Step: 1, Name: stepDefinitions[0].Name,
		UpdateID: strings.Join(updateIDs, ","), LedgerTransactions: ledgerTransactions,
		Atomic: false, CreatedContracts: created,
		ArchivedContracts: archived,
		Message:           "Seller accepted 25,000 Growth Equity Fund I units; buyer credential and 25,000 test cETH established",
	}, nil
}

func (e *Engine) step2CreateDirectedOffer() (StepResult, error) {
	if e.sellerFundInterestCID == "" {
		return StepResult{}, fmt.Errorf("seller has no available fund interest; run step 1 first")
	}
	tid := e.client.TemplateID("Solum.Main", "FundInterest")
	tx, err := e.client.SubmitCommands([]string{e.p("seller")}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.sellerFundInterestCID, "CreateDirectedOffer", map[string]interface{}{
			"tradeRef": e.tradeRef, "chosenBuyer": e.p("buyer"),
			"buyerRegulator": e.p("reg_buyer"), "buyerJurisdiction": buyerJurisdiction,
			"offeredUnits": offeredFundUnits, "totalPriceCeth": totalPriceCeth,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("FundInterest.CreateDirectedOffer: %w", err)
	}
	offer, err := requireCreatedOf(tx, "DirectedOffer")
	if err != nil {
		return StepResult{}, fmt.Errorf("FundInterest.CreateDirectedOffer: %w", err)
	}
	e.directedOfferCID = offer.ContractID
	if remainder, ok := createdOf(tx, "FundInterest"); ok {
		e.sellerFundInterestCID = remainder.ContractID
	} else {
		e.sellerFundInterestCID = ""
	}

	return singleTransactionResult(2, tx,
		"Seller directed 12,500 fund units to one buyer; no listing or broadcast was created"), nil
}

func (e *Engine) step3ReserveCeth() (StepResult, error) {
	if e.buyerCethHoldingCID == "" {
		return StepResult{}, fmt.Errorf("buyer has no spendable test cETH; run step 1 first")
	}
	tid := e.client.TemplateID("Solum.Ceth", "CethHolding")
	tx, err := e.client.SubmitCommands([]string{e.p("buyer")}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.buyerCethHoldingCID, "ReserveCeth", map[string]interface{}{
			"tradeRef": e.tradeRef, "seller": e.p("seller"),
			"fundManager": e.p("fund_manager"), "operator": e.p("operator"),
			"reserveAmount": totalPriceCeth,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("CethHolding.ReserveCeth: %w", err)
	}
	reservation, err := requireCreatedOf(tx, "CethReservation")
	if err != nil {
		return StepResult{}, fmt.Errorf("CethHolding.ReserveCeth: %w", err)
	}
	e.cethReservationCID = reservation.ContractID
	if remainder, ok := createdOf(tx, "CethHolding"); ok {
		e.buyerCethHoldingCID = remainder.ContractID
	} else {
		e.buyerCethHoldingCID = ""
	}

	return singleTransactionResult(3, tx,
		"Buyer reserved 18,125 test cETH for this bilateral transfer"), nil
}

func (e *Engine) step4AcceptOffer() (StepResult, error) {
	if e.directedOfferCID == "" || e.cethReservationCID == "" || e.buyerCredentialCID == "" {
		return StepResult{}, fmt.Errorf("offer, cETH reservation, or buyer credential missing; run prior steps")
	}
	tid := e.client.TemplateID("Solum.Main", "DirectedOffer")
	tx, err := e.client.SubmitCommands([]string{e.p("buyer")}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.directedOfferCID, "AcceptOffer", map[string]interface{}{
			"reservationCid":     e.cethReservationCID,
			"buyerCredentialCid": e.buyerCredentialCID,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("DirectedOffer.AcceptOffer: %w", err)
	}
	request, err := requireCreatedOf(tx, "TransferRequest")
	if err != nil {
		return StepResult{}, fmt.Errorf("DirectedOffer.AcceptOffer: %w", err)
	}
	if _, err := requireCreatedOf(tx, "CommittedCeth"); err != nil {
		return StepResult{}, fmt.Errorf("DirectedOffer.AcceptOffer: %w", err)
	}
	e.transferRequestCID = request.ContractID
	e.directedOfferCID = ""
	e.cethReservationCID = ""

	return singleTransactionResult(4, tx,
		"Buyer eligibility was verified and reserved cETH became committed to the transfer request"), nil
}

func (e *Engine) step5ApproveTransfer() (StepResult, error) {
	if e.transferRequestCID == "" {
		return StepResult{}, fmt.Errorf("transfer request missing; run step 4 first")
	}
	tid := e.client.TemplateID("Solum.Main", "TransferRequest")
	tx, err := e.client.SubmitCommands([]string{e.p("fund_manager")}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.transferRequestCID, "ApproveTransfer", map[string]interface{}{
			"consentRef": "GP-CONSENT-" + e.runID,
		}),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("TransferRequest.ApproveTransfer: %w", err)
	}
	approved, err := requireCreatedOf(tx, "ApprovedTransfer")
	if err != nil {
		return StepResult{}, fmt.Errorf("TransferRequest.ApproveTransfer: %w", err)
	}
	e.approvedTransferCID = approved.ContractID
	e.transferRequestCID = ""

	return singleTransactionResult(5, tx,
		"Fund manager recorded explicit on-ledger consent; both assets remain locked"), nil
}

func (e *Engine) step6SettleAtomically() (StepResult, error) {
	if e.approvedTransferCID == "" {
		return StepResult{}, fmt.Errorf("approved transfer missing; run step 5 first")
	}
	tid := e.client.TemplateID("Solum.Main", "ApprovedTransfer")
	tx, err := e.client.SubmitCommands([]string{e.p("operator")}, []map[string]interface{}{
		ledger.ExerciseCommand(tid, e.approvedTransferCID, "SettleAtomically", nil),
	})
	if err != nil {
		return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: %w", err)
	}

	record, err := requireCreatedOf(tx, "SettlementRecord")
	if err != nil {
		return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: %w", err)
	}
	if err := validateSettlementRecord(record); err != nil {
		return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: %w", err)
	}
	receipts := createdAllOf(tx, "RegulatorSettlementReceipt")
	expectedReceiptCount := 1
	if e.p("reg_seller") != e.p("reg_buyer") {
		expectedReceiptCount = 2
	}
	if len(receipts) != expectedReceiptCount {
		return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: expected %d scoped regulator receipts, got %d", expectedReceiptCount, len(receipts))
	}
	expectedScopes := map[string]string{e.p("reg_seller"): sellerJurisdiction}
	expectedScopes[e.p("reg_buyer")] = buyerJurisdiction
	seenScopes := make(map[string]bool, len(receipts))
	for _, receipt := range receipts {
		if err := validateScopedReceipt(receipt); err != nil {
			return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: %w", err)
		}
		regulator := fmt.Sprint(receipt.CreateArguments["regulator"])
		expectedJurisdiction, ok := expectedScopes[regulator]
		if !ok || fmt.Sprint(receipt.CreateArguments["jurisdiction"]) != expectedJurisdiction {
			return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: unexpected regulator receipt scope")
		}
		if seenScopes[regulator] {
			return StepResult{}, fmt.Errorf("ApprovedTransfer.SettleAtomically: duplicate regulator receipt scope")
		}
		seenScopes[regulator] = true
	}
	e.settlementCID = record.ContractID
	e.regulatorReceiptCIDs = make([]string, 0, len(receipts))
	for _, receipt := range receipts {
		e.regulatorReceiptCIDs = append(e.regulatorReceiptCIDs, receipt.ContractID)
	}
	e.approvedTransferCID = ""

	result := singleTransactionResult(6, tx,
		fmt.Sprintf("Atomic DvP settled 12,500 fund units against 18,125 test cETH; %d jurisdiction-scoped receipts emitted", len(receipts)))
	result.Settlement = &SettlementArtifacts{
		Record: record, RegulatorReceipts: receipts,
	}
	return result, nil
}

func singleTransactionResult(step int, tx *ledger.TxResult, message string) StepResult {
	return StepResult{
		Step: step, Name: stepDefinitions[step-1].Name,
		UpdateID: tx.UpdateID, LedgerTransactions: 1, Atomic: true,
		CreatedContracts: tx.Created, ArchivedContracts: tx.Archived, Message: message,
	}
}

func createdOf(tx *ledger.TxResult, shortName string) (ledger.ActiveContract, bool) {
	if tx == nil {
		return ledger.ActiveContract{}, false
	}
	for _, contract := range tx.Created {
		if contract.ShortTemplate() == shortName && contract.ContractID != "" {
			return contract, true
		}
	}
	return ledger.ActiveContract{}, false
}

func createdAllOf(tx *ledger.TxResult, shortName string) []ledger.ActiveContract {
	contracts := make([]ledger.ActiveContract, 0)
	if tx == nil {
		return contracts
	}
	for _, contract := range tx.Created {
		if contract.ShortTemplate() == shortName && contract.ContractID != "" {
			contracts = append(contracts, contract)
		}
	}
	return contracts
}

func requireCreatedOf(tx *ledger.TxResult, shortName string) (ledger.ActiveContract, error) {
	contract, ok := createdOf(tx, shortName)
	if !ok {
		return ledger.ActiveContract{}, fmt.Errorf("expected created %s contract", shortName)
	}
	return contract, nil
}

func validateScopedReceipt(receipt ledger.ActiveContract) error {
	for _, forbidden := range []string{"fundId", "fundName", "totalPriceCeth", "cethRegistry", "consentRef", "reason"} {
		if _, exists := receipt.CreateArguments[forbidden]; exists {
			return fmt.Errorf("regulator receipt unexpectedly contains %s", forbidden)
		}
	}
	for _, required := range []string{"operator", "regulator", "jurisdiction", "role", "parties", "assetClass", "units", "tradeRef", "settledAt", "status"} {
		if _, exists := receipt.CreateArguments[required]; !exists {
			return fmt.Errorf("regulator receipt is missing %s", required)
		}
	}
	if fmt.Sprint(receipt.CreateArguments["role"]) != "Observer" || fmt.Sprint(receipt.CreateArguments["status"]) != "Settled" {
		return fmt.Errorf("regulator receipt has invalid role or status")
	}
	return nil
}

func validateSettlementRecord(record ledger.ActiveContract) error {
	for _, required := range []string{
		"seller", "buyer", "fundManager", "operator", "cethRegistry",
		"fundId", "fundName", "assetClass", "units", "totalPriceCeth",
		"tradeRef", "consentRef", "settledAt",
	} {
		if _, exists := record.CreateArguments[required]; !exists {
			return fmt.Errorf("settlement record is missing %s", required)
		}
	}
	return nil
}
