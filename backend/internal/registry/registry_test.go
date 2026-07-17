package registry

import (
	"strings"
	"testing"

	"solum-canton/backend/internal/config"
)

func TestProfileDoesNotClaimProductionCIP56Settlement(t *testing.T) {
	t.Parallel()

	client := NewClient(&config.Config{
		Mode: config.ModeDevNet, CETHInstrumentID: "cETH",
		CETHRegistryBase: "https://registry.example", CETHAdminParty: "registry-party",
	})
	profile := client.Profile()
	if !profile.ExternalRegistryConfigured {
		t.Fatal("expected external registry metadata to be detected")
	}
	if profile.ExternalRegistryUsed || profile.CIP56Settlement {
		t.Fatalf("profile overstates integration: %+v", profile)
	}
	if !strings.Contains(profile.Note, "not active") {
		t.Errorf("profile limitation is unclear: %q", profile.Note)
	}
}

func TestExternalRegistryRequiresCompleteConfiguration(t *testing.T) {
	t.Parallel()

	client := NewClient(&config.Config{
		Mode: config.ModeDevNet, CETHRegistryBase: "https://registry.example",
	})
	if client.IsConfigured() {
		t.Fatal("partial external registry configuration reported as complete")
	}
}
