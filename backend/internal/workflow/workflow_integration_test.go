package workflow

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
)

type observedCommand struct {
	Kind       string
	TemplateID string
	ContractID string
	Choice     string
	Arguments  map[string]interface{}
}

type observedSubmission struct {
	ActAs    []string
	Commands []observedCommand
}

type ledgerHarness struct {
	t       *testing.T
	mu      sync.Mutex
	calls   int
	seen    []observedSubmission
	server  *httptest.Server
	parties map[string]string
}

func TestLPSecondaryWorkflowMatchesFinalDamlInterface(t *testing.T) {
	t.Parallel()

	harness := newLedgerHarness(t)
	defer harness.server.Close()
	cfg := &config.Config{Mode: config.ModeLocal, JSONApiBase: harness.server.URL}
	engine := NewEngine(ledger.NewClient(cfg, nil), harness.parties)
	engine.ResetSession("integration")

	results := make([]StepResult, 0, len(Definitions()))
	for step := 1; step <= len(Definitions()); step++ {
		result, err := engine.ExecuteStep(step)
		if err != nil {
			t.Fatalf("step %d: %v", step, err)
		}
		results = append(results, result)
	}

	if results[0].Atomic || results[0].LedgerTransactions != 2 {
		t.Fatalf("initialization atomicity metadata is dishonest: %+v", results[0])
	}
	for step, result := range results[1:] {
		if !result.Atomic || result.LedgerTransactions != 1 {
			t.Fatalf("step %d metadata = atomic:%t transactions:%d", step+2, result.Atomic, result.LedgerTransactions)
		}
	}
	settlement := results[5].Settlement
	if settlement == nil {
		t.Fatal("settlement artifacts missing")
	}
	if settlement.Record.ShortTemplate() != "SettlementRecord" || len(settlement.RegulatorReceipts) != 2 {
		t.Fatalf("unexpected settlement artifacts: %+v", settlement)
	}
	for _, contract := range results[5].CreatedContracts {
		if contract.ShortTemplate() == "FundInterest" || contract.ShortTemplate() == "CethHolding" {
			t.Fatalf("operator response improperly includes private delivered asset: %s", contract.ShortTemplate())
		}
	}
	for _, receipt := range settlement.RegulatorReceipts {
		if err := validateScopedReceipt(receipt); err != nil {
			t.Errorf("receipt leaked settlement detail: %v", err)
		}
	}
	if got := engine.Status().NextStep; got != 7 {
		t.Fatalf("next step = %d", got)
	}

	harness.assertSubmissions(t)
}

func TestInitializationRetryReusesCommittedSetupContracts(t *testing.T) {
	t.Parallel()

	var calls atomic.Int32
	var createSubmissions atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var envelope map[string]interface{}
		if err := json.NewDecoder(r.Body).Decode(&envelope); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		serialized, _ := json.Marshal(envelope)
		if strings.Contains(string(serialized), "CreateCommand") {
			createSubmissions.Add(1)
		}

		call := calls.Add(1)
		if call == 2 {
			http.Error(w, "definitive rejection before commit", http.StatusBadRequest)
			return
		}

		var created []ledger.ActiveContract
		switch call {
		case 1:
			created = []ledger.ActiveContract{
				{ContractID: "cid-proposal", TemplateID: "#solum-canton:Solum.Main:FundInterestProposal", CreateArguments: map[string]interface{}{}},
				{ContractID: "cid-credential", TemplateID: "#solum-canton:Solum.Main:InvestorCredential", CreateArguments: map[string]interface{}{}},
				{ContractID: "cid-mint", TemplateID: "#solum-canton:Solum.Ceth:CethMintProposal", CreateArguments: map[string]interface{}{}},
			}
		case 3:
			created = []ledger.ActiveContract{
				{ContractID: "cid-interest", TemplateID: "#solum-canton:Solum.Main:FundInterest", CreateArguments: map[string]interface{}{}},
				{ContractID: "cid-ceth", TemplateID: "#solum-canton:Solum.Ceth:CethHolding", CreateArguments: map[string]interface{}{}},
			}
		default:
			http.Error(w, "unexpected call", http.StatusInternalServerError)
			return
		}
		events := make([]map[string]interface{}, 0, len(created))
		for _, contract := range created {
			events = append(events, map[string]interface{}{"CreatedEvent": map[string]interface{}{
				"contractId": contract.ContractID, "templateId": contract.TemplateID,
				"createArgument": contract.CreateArguments,
			}})
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"transaction": map[string]interface{}{
			"updateId": fmt.Sprintf("update-%d", call), "events": events,
		}})
	}))
	defer server.Close()

	partyHarness := newLedgerHarness(t)
	parties := partyHarness.parties
	partyHarness.server.Close()
	client := ledger.NewClient(&config.Config{Mode: config.ModeLocal, JSONApiBase: server.URL}, nil)
	engine := NewEngine(client, parties)
	engine.ResetSession("retry")
	if _, err := engine.ExecuteStep(1); err == nil {
		t.Fatal("expected the first initialization attempt to fail")
	}
	if engine.NextStep() != 1 {
		t.Fatalf("failed initialization advanced to step %d", engine.NextStep())
	}
	result, err := engine.ExecuteStep(1)
	if err != nil {
		t.Fatalf("retry initialization: %v", err)
	}
	if result.LedgerTransactions != 1 || result.Atomic {
		t.Fatalf("retry metadata = %+v", result)
	}
	if calls.Load() != 3 || createSubmissions.Load() != 1 {
		t.Fatalf("calls = %d, setup creates = %d", calls.Load(), createSubmissions.Load())
	}
}

func newLedgerHarness(t *testing.T) *ledgerHarness {
	t.Helper()
	harness := &ledgerHarness{
		t: t,
		parties: map[string]string{
			"operator": "operator-party", "fund_manager": "fund-manager-party",
			"seller": "seller-party", "buyer": "buyer-party",
			"uninvolved_lp": "uninvolved-lp-party",
			"reg_seller":    "reg-us-ca-party", "reg_buyer": "reg-uk-fca-party",
			"ceth_registry": "test-ceth-registry-party",
		},
	}
	harness.server = httptest.NewServer(http.HandlerFunc(harness.handle))
	return harness
}

func (h *ledgerHarness) handle(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost || r.URL.Path != "/commands/submit-and-wait-for-transaction" {
		http.Error(w, "unexpected ledger endpoint", http.StatusNotFound)
		return
	}
	var envelope struct {
		Commands struct {
			Commands []map[string]json.RawMessage `json:"commands"`
			ActAs    []string                     `json:"actAs"`
		} `json:"commands"`
	}
	if err := json.NewDecoder(r.Body).Decode(&envelope); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	submission := observedSubmission{ActAs: envelope.Commands.ActAs}
	for _, command := range envelope.Commands.Commands {
		switch {
		case command["CreateCommand"] != nil:
			var create struct {
				TemplateID      string                 `json:"templateId"`
				CreateArguments map[string]interface{} `json:"createArguments"`
			}
			if err := json.Unmarshal(command["CreateCommand"], &create); err != nil {
				h.t.Errorf("decode create command: %v", err)
				return
			}
			submission.Commands = append(submission.Commands, observedCommand{
				Kind: "create", TemplateID: create.TemplateID, Arguments: create.CreateArguments,
			})
		case command["ExerciseCommand"] != nil:
			var exercise struct {
				TemplateID     string                 `json:"templateId"`
				ContractID     string                 `json:"contractId"`
				Choice         string                 `json:"choice"`
				ChoiceArgument map[string]interface{} `json:"choiceArgument"`
			}
			if err := json.Unmarshal(command["ExerciseCommand"], &exercise); err != nil {
				h.t.Errorf("decode exercise command: %v", err)
				return
			}
			submission.Commands = append(submission.Commands, observedCommand{
				Kind: "exercise", TemplateID: exercise.TemplateID,
				ContractID: exercise.ContractID, Choice: exercise.Choice, Arguments: exercise.ChoiceArgument,
			})
		default:
			h.t.Errorf("unknown command payload: %+v", command)
			return
		}
	}

	h.mu.Lock()
	h.calls++
	call := h.calls
	h.seen = append(h.seen, submission)
	h.mu.Unlock()

	created := h.createdForCall(call, submission)
	events := make([]map[string]interface{}, 0, len(created)+len(submission.Commands))
	for _, command := range submission.Commands {
		if command.Kind == "exercise" {
			events = append(events, map[string]interface{}{
				"ArchivedEvent": map[string]interface{}{
					"contractId": command.ContractID, "templateId": command.TemplateID,
				},
			})
		}
	}
	for _, contract := range created {
		events = append(events, map[string]interface{}{
			"CreatedEvent": map[string]interface{}{
				"contractId": contract.ContractID, "templateId": contract.TemplateID,
				"createArgument": contract.CreateArguments,
			},
		})
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"transaction": map[string]interface{}{
			"updateId": fmt.Sprintf("update-%d", call), "events": events,
		},
	})
}

func (h *ledgerHarness) createdForCall(call int, submission observedSubmission) []ledger.ActiveContract {
	mainTemplate := func(name string) string { return "#solum-canton:Solum.Main:" + name }
	cethTemplate := func(name string) string { return "#solum-canton:Solum.Ceth:" + name }
	created := func(id, template string, arguments map[string]interface{}) ledger.ActiveContract {
		return ledger.ActiveContract{ContractID: id, TemplateID: template, CreateArguments: arguments}
	}
	tradeRef := "SLM-integration"
	baseTrade := map[string]interface{}{
		"seller": h.parties["seller"], "buyer": h.parties["buyer"],
		"fundManager": h.parties["fund_manager"], "operator": h.parties["operator"],
		"cethRegistry": h.parties["ceth_registry"], "fundId": fundID,
		"fundName": fundName, "assetClass": assetClass, "units": offeredFundUnits,
		"totalPriceCeth": totalPriceCeth, "tradeRef": tradeRef,
	}

	switch call {
	case 1:
		return []ledger.ActiveContract{
			created("cid-fund-proposal", mainTemplate("FundInterestProposal"), submission.Commands[0].Arguments),
			created("cid-buyer-credential", mainTemplate("InvestorCredential"), submission.Commands[1].Arguments),
			created("cid-mint-proposal", cethTemplate("CethMintProposal"), submission.Commands[2].Arguments),
		}
	case 2:
		return []ledger.ActiveContract{
			created("cid-seller-interest", mainTemplate("FundInterest"), map[string]interface{}{
				"owner": h.parties["seller"], "units": initialFundUnits,
			}),
			created("cid-buyer-ceth", cethTemplate("CethHolding"), map[string]interface{}{
				"registry": h.parties["ceth_registry"], "owner": h.parties["buyer"], "amount": initialBuyerCeth,
			}),
		}
	case 3:
		return []ledger.ActiveContract{
			created("cid-seller-interest-remainder", mainTemplate("FundInterest"), map[string]interface{}{
				"owner": h.parties["seller"], "units": offeredFundUnits,
			}),
			created("cid-directed-offer", mainTemplate("DirectedOffer"), baseTrade),
		}
	case 4:
		return []ledger.ActiveContract{
			created("cid-buyer-ceth-remainder", cethTemplate("CethHolding"), map[string]interface{}{
				"registry": h.parties["ceth_registry"], "owner": h.parties["buyer"], "amount": "6875.0",
			}),
			created("cid-reservation", cethTemplate("CethReservation"), map[string]interface{}{
				"registry": h.parties["ceth_registry"], "buyer": h.parties["buyer"],
				"seller": h.parties["seller"], "fundManager": h.parties["fund_manager"],
				"operator": h.parties["operator"], "tradeRef": tradeRef, "amount": totalPriceCeth,
			}),
		}
	case 5:
		return []ledger.ActiveContract{
			created("cid-committed-ceth", cethTemplate("CommittedCeth"), map[string]interface{}{
				"registry": h.parties["ceth_registry"], "buyer": h.parties["buyer"],
				"seller": h.parties["seller"], "fundManager": h.parties["fund_manager"],
				"operator": h.parties["operator"], "tradeRef": tradeRef, "amount": totalPriceCeth,
			}),
			created("cid-transfer-request", mainTemplate("TransferRequest"), baseTrade),
		}
	case 6:
		approved := cloneMap(baseTrade)
		approved["consentRef"] = "GP-CONSENT-integration"
		return []ledger.ActiveContract{created("cid-approved-transfer", mainTemplate("ApprovedTransfer"), approved)}
	case 7:
		record := cloneMap(baseTrade)
		record["consentRef"] = "GP-CONSENT-integration"
		record["settledAt"] = "2026-07-17T12:00:00Z"
		return []ledger.ActiveContract{
			created("cid-settlement", mainTemplate("SettlementRecord"), record),
			created("cid-reg-us", mainTemplate("RegulatorSettlementReceipt"), h.receiptArguments("reg_seller", sellerJurisdiction, tradeRef)),
			created("cid-reg-uk", mainTemplate("RegulatorSettlementReceipt"), h.receiptArguments("reg_buyer", buyerJurisdiction, tradeRef)),
		}
	default:
		h.t.Errorf("unexpected submission call %d", call)
		return nil
	}
}

func (h *ledgerHarness) receiptArguments(regulatorKey, jurisdiction, tradeRef string) map[string]interface{} {
	return map[string]interface{}{
		"operator": h.parties["operator"], "regulator": h.parties[regulatorKey],
		"jurisdiction": jurisdiction, "role": "Observer",
		"parties":    []interface{}{h.parties["seller"], h.parties["buyer"]},
		"assetClass": assetClass, "units": offeredFundUnits, "tradeRef": tradeRef,
		"settledAt": "2026-07-17T12:00:00Z", "status": "Settled",
	}
}

func (h *ledgerHarness) assertSubmissions(t *testing.T) {
	t.Helper()
	h.mu.Lock()
	seen := append([]observedSubmission{}, h.seen...)
	h.mu.Unlock()
	if len(seen) != 7 {
		t.Fatalf("ledger transaction count = %d", len(seen))
	}
	wantActAs := [][]string{
		{h.parties["fund_manager"], h.parties["operator"], h.parties["buyer"], h.parties["ceth_registry"]},
		{h.parties["seller"], h.parties["buyer"]},
		{h.parties["seller"]}, {h.parties["buyer"]}, {h.parties["buyer"]},
		{h.parties["fund_manager"]}, {h.parties["operator"]},
	}
	for index, want := range wantActAs {
		if !reflect.DeepEqual(seen[index].ActAs, want) {
			t.Errorf("submission %d actAs = %v, want %v", index+1, seen[index].ActAs, want)
		}
	}

	wantCreateTemplates := []string{"FundInterestProposal", "InvestorCredential", "CethMintProposal"}
	for index, want := range wantCreateTemplates {
		if got := shortTemplate(seen[0].Commands[index].TemplateID); got != want {
			t.Errorf("setup create %d = %s, want %s", index, got, want)
		}
	}
	wantChoices := []string{
		"AcceptFundInterest", "AcceptCeth", "CreateDirectedOffer", "ReserveCeth",
		"AcceptOffer", "ApproveTransfer", "SettleAtomically",
	}
	gotChoices := make([]string, 0, len(wantChoices))
	for _, submission := range seen[1:] {
		for _, command := range submission.Commands {
			gotChoices = append(gotChoices, command.Choice)
		}
	}
	if !reflect.DeepEqual(gotChoices, wantChoices) {
		t.Fatalf("choice sequence = %v, want %v", gotChoices, wantChoices)
	}

	offerArgs := seen[2].Commands[0].Arguments
	if offerArgs["chosenBuyer"] != h.parties["buyer"] || offerArgs["offeredUnits"] != offeredFundUnits {
		t.Errorf("CreateDirectedOffer args = %+v", offerArgs)
	}
	reserveArgs := seen[3].Commands[0].Arguments
	if reserveArgs["reserveAmount"] != totalPriceCeth || reserveArgs["tradeRef"] != "SLM-integration" {
		t.Errorf("ReserveCeth args = %+v", reserveArgs)
	}
	acceptArgs := seen[4].Commands[0].Arguments
	if acceptArgs["reservationCid"] != "cid-reservation" || acceptArgs["buyerCredentialCid"] != "cid-buyer-credential" {
		t.Errorf("AcceptOffer args = %+v", acceptArgs)
	}
	if consent := seen[5].Commands[0].Arguments["consentRef"]; consent != "GP-CONSENT-integration" {
		t.Errorf("ApproveTransfer consentRef = %v", consent)
	}

	serialized, _ := json.Marshal(seen)
	if strings.Contains(string(serialized), h.parties["uninvolved_lp"]) {
		t.Fatal("uninvolved LP leaked into workflow commands")
	}
}

func shortTemplate(templateID string) string {
	parts := strings.Split(templateID, ":")
	return parts[len(parts)-1]
}

func cloneMap(source map[string]interface{}) map[string]interface{} {
	result := make(map[string]interface{}, len(source))
	for key, value := range source {
		result[key] = value
	}
	return result
}
