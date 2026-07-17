package parties

import (
	"fmt"
	"log"
	"strings"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
)

type Definition struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Role  string `json:"role"`
	Hint  string `json:"-"`
}

var definitions = []Definition{
	{Key: "operator", Label: "Solum operator", Role: "Operator", Hint: "solum-operator"},
	{Key: "fund_manager", Label: "Fund manager", Role: "GP", Hint: "solum-fund-manager"},
	{Key: "seller", Label: "Selling LP", Role: "Seller", Hint: "solum-seller"},
	{Key: "buyer", Label: "Chosen buyer", Role: "Buyer", Hint: "solum-buyer"},
	{Key: "uninvolved_lp", Label: "Uninvolved LP", Role: "Control participant", Hint: "solum-uninvolved-lp"},
	{Key: "reg_seller", Label: "Seller-jurisdiction regulator", Role: "Regulator", Hint: "solum-reg-us-ca"},
	{Key: "reg_buyer", Label: "Buyer-jurisdiction regulator", Role: "Regulator", Hint: "solum-reg-uk-fca"},
	{Key: "ceth_registry", Label: "Test cETH registry", Role: "Test infrastructure", Hint: "solum-test-ceth-registry"},
}

func Definitions() []Definition {
	result := make([]Definition, len(definitions))
	copy(result, definitions)
	return result
}

// Bootstrap ensures all closed-simulation parties exist on the ledger.
// In local mode it allocates them via the JSON API.
// In devnet mode it reads them from the parties config file.
// Returns a map from party key to full party ID.
func Bootstrap(cfg *config.Config, cl *ledger.Client) (map[string]string, error) {
	if cfg.Mode == config.ModeDevNet {
		return loadFromFile(cfg.PartiesFile)
	}
	return allocateLocal(cl)
}

func allocateLocal(cl *ledger.Client) (map[string]string, error) {
	result := make(map[string]string)
	for _, definition := range definitions {
		pid, err := cl.AllocateParty(definition.Hint)
		if err != nil {
			// Canton error wording varies by version. Resolve any allocation
			// failure against the party service before deciding it is fatal so
			// restarting the harness against the same sandbox is idempotent.
			ledgerParties, listErr := cl.ListParties()
			if listErr != nil {
				return nil, fmt.Errorf("allocate %s: %v (party lookup also failed: %w)", definition.Key, err, listErr)
			}
			existing, findErr := findPartyByHint(ledgerParties, definition.Hint)
			if findErr != nil {
				return nil, fmt.Errorf("allocate %s: %v (%w)", definition.Key, err, findErr)
			}
			if existing != "" {
				result[definition.Key] = existing
				log.Printf("reusing existing %s → %s", definition.Key, existing)
				continue
			}
			return nil, fmt.Errorf("allocate %s: %w", definition.Key, err)
		}
		result[definition.Key] = pid
		log.Printf("allocated %s → %s", definition.Key, pid)
	}
	return result, nil
}

func findPartyByHint(ledgerParties []ledger.PartyDetails, hint string) (string, error) {
	var match string
	for _, party := range ledgerParties {
		if !strings.HasPrefix(party.Party, hint+"::") {
			continue
		}
		if match != "" && match != party.Party {
			return "", fmt.Errorf("multiple parties match hint %q", hint)
		}
		match = party.Party
	}
	return match, nil
}

func loadFromFile(path string) (map[string]string, error) {
	pc, err := config.LoadParties(path)
	if err != nil {
		return nil, err
	}
	result := make(map[string]string)
	seenIDs := make(map[string]string)
	for _, p := range pc.Parties {
		p.Key = strings.TrimSpace(p.Key)
		p.ID = strings.TrimSpace(p.ID)
		if p.Key == "" || p.ID == "" {
			return nil, fmt.Errorf("party entries must include non-empty key and id")
		}
		if _, exists := result[p.Key]; exists {
			return nil, fmt.Errorf("duplicate party key %q", p.Key)
		}
		if previousKey, exists := seenIDs[p.ID]; exists {
			return nil, fmt.Errorf("party id for %q is also assigned to %q", p.Key, previousKey)
		}
		result[p.Key] = p.ID
		seenIDs[p.ID] = p.Key
	}
	for _, definition := range definitions {
		if result[definition.Key] == "" {
			return nil, fmt.Errorf("missing required party %q", definition.Key)
		}
	}
	return result, nil
}
