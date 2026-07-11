package parties

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
)

// Bootstrap ensures all 7 demo parties exist on the ledger.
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
	hints := []struct{ key, hint string }{
		{"operator", "solum-operator"},
		{"issuer", "solum-issuer-andes"},
		{"alice", "solum-alice"},
		{"bob", "solum-bob"},
		{"carol", "solum-carol"},
		{"reg_cnbv", "solum-reg-cnbv"},
		{"reg_sfc", "solum-reg-sfc"},
	}

	result := make(map[string]string)
	for _, h := range hints {
		pid, err := cl.AllocateParty(h.hint)
		if err != nil {
			if strings.Contains(err.Error(), "already exists") || strings.Contains(err.Error(), "already allocated") {
				// Already exists — list and find it
				log.Printf("party %s already exists, looking up", h.key)
				parties, listErr := cl.ListParties()
				if listErr != nil {
					return nil, fmt.Errorf("list parties for %s: %w", h.key, listErr)
				}
				for _, p := range parties {
					if strings.HasPrefix(p.Party, h.hint+"::") {
						result[h.key] = p.Party
						break
					}
				}
				if _, ok := result[h.key]; !ok {
					return nil, fmt.Errorf("could not find existing party for %s", h.key)
				}
				continue
			}
			return nil, fmt.Errorf("allocate %s: %w", h.key, err)
		}
		result[h.key] = pid
		log.Printf("allocated %s → %s", h.key, pid)
	}
	return result, nil
}

func loadFromFile(path string) (map[string]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read parties file: %w", err)
	}
	var pc config.PartiesConfig
	if err := json.Unmarshal(data, &pc); err != nil {
		return nil, fmt.Errorf("parse parties: %w", err)
	}
	result := make(map[string]string)
	for _, p := range pc.Parties {
		result[p.Key] = p.ID
	}
	return result, nil
}
