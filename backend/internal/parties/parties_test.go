package parties

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"solum-canton/backend/internal/ledger"
)

func TestLoadFromFileValidatesRequiredUniqueParties(t *testing.T) {
	t.Parallel()

	validEntries := []string{
		`{"key":"operator","id":"operator-id"}`,
		`{"key":"fund_manager","id":"fund-manager-id"}`,
		`{"key":"seller","id":"seller-id"}`,
		`{"key":"buyer","id":"buyer-id"}`,
		`{"key":"uninvolved_lp","id":"uninvolved-lp-id"}`,
		`{"key":"reg_seller","id":"seller-regulator-id"}`,
		`{"key":"reg_buyer","id":"buyer-regulator-id"}`,
		`{"key":"ceth_registry","id":"ceth-registry-id"}`,
	}

	path := writePartiesFile(t, "["+strings.Join(validEntries, ",")+"]")
	parties, err := loadFromFile(path)
	if err != nil {
		t.Fatalf("load valid parties: %v", err)
	}
	if len(parties) != len(validEntries) {
		t.Fatalf("party count = %d", len(parties))
	}

	missing := writePartiesFile(t, "["+strings.Join(validEntries[:len(validEntries)-1], ",")+"]")
	if _, err := loadFromFile(missing); err == nil || !strings.Contains(err.Error(), "ceth_registry") {
		t.Fatalf("expected missing-party error, got %v", err)
	}

	duplicate := append([]string{}, validEntries...)
	duplicate = append(duplicate, `{"key":"seller","id":"other-seller-id"}`)
	if _, err := loadFromFile(writePartiesFile(t, "["+strings.Join(duplicate, ",")+"]")); err == nil {
		t.Fatal("expected duplicate-key error")
	}
}

func writePartiesFile(t *testing.T, entries string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "parties.json")
	data := []byte(`{"parties":` + entries + `}`)
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write parties: %v", err)
	}
	return path
}

func TestFindPartyByHintIsExactAndRejectsAmbiguity(t *testing.T) {
	t.Parallel()

	ledgerParties := []ledger.PartyDetails{
		{Party: "solum-seller-extra::participant"},
		{Party: "solum-seller::participant"},
	}
	party, err := findPartyByHint(ledgerParties, "solum-seller")
	if err != nil {
		t.Fatalf("find party: %v", err)
	}
	if party != "solum-seller::participant" {
		t.Fatalf("party = %q", party)
	}

	ledgerParties = append(ledgerParties, ledger.PartyDetails{Party: "solum-seller::other-participant"})
	if _, err := findPartyByHint(ledgerParties, "solum-seller"); err == nil {
		t.Fatal("expected ambiguous party hint error")
	}
}
