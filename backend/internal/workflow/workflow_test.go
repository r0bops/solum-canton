package workflow

import (
	"errors"
	"strings"
	"testing"
)

func TestResetSessionReportsPreviousRunAndDoesNotClaimLedgerDeletion(t *testing.T) {
	t.Parallel()

	parties := map[string]string{"seller": "seller-party"}
	engine := NewEngine(nil, parties)
	engine.ResetSession("first")
	result := engine.ResetSession("second")
	if result.RunID != "second" || result.PreviousRunID != "first" {
		t.Fatalf("unexpected reset result: %+v", result)
	}
	if engine.NextStep() != 1 {
		t.Fatalf("next step = %d", engine.NextStep())
	}
	entries := engine.LogEntries()
	if len(entries) != 1 || !strings.Contains(entries[0].Text, "were not archived") {
		t.Fatalf("reset log is not explicit: %+v", entries)
	}
}

func TestPartiesReturnsDefensiveCopy(t *testing.T) {
	t.Parallel()

	input := map[string]string{"seller": "seller-party"}
	engine := NewEngine(nil, input)
	input["seller"] = "changed-at-source"
	copyOfParties := engine.Parties()
	copyOfParties["seller"] = "changed"
	if got := engine.Parties()["seller"]; got != "seller-party" {
		t.Fatalf("engine parties mutated through returned map: %q", got)
	}
}

func TestOutOfOrderStepReturnsTypedConflict(t *testing.T) {
	t.Parallel()

	engine := NewEngine(nil, nil)
	engine.ResetSession("run")
	_, err := engine.ExecuteStep(2)
	var orderErr *StepOrderError
	if !errors.As(err, &orderErr) {
		t.Fatalf("expected StepOrderError, got %v", err)
	}
	if orderErr.Expected != 1 || orderErr.Got != 2 {
		t.Fatalf("unexpected order error: %+v", orderErr)
	}
}

func TestDefinitionsDescribeFinalLPSecondaryChoices(t *testing.T) {
	t.Parallel()

	definitions := Definitions()
	wantActions := []string{
		"Accept FundInterestProposal and CethMintProposal; issue InvestorCredential",
		"FundInterest.CreateDirectedOffer",
		"CethHolding.ReserveCeth",
		"DirectedOffer.AcceptOffer",
		"TransferRequest.ApproveTransfer",
		"ApprovedTransfer.SettleAtomically",
	}
	if len(definitions) != len(wantActions) {
		t.Fatalf("definition count = %d", len(definitions))
	}
	for index, want := range wantActions {
		if definitions[index].LedgerAction != want {
			t.Errorf("step %d action = %q, want %q", index+1, definitions[index].LedgerAction, want)
		}
	}
	definitions[0].Name = "changed"
	if Definitions()[0].Name == "changed" {
		t.Fatal("Definitions returned mutable package state")
	}
}
