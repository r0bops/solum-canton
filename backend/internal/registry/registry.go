package registry

import (
	"fmt"

	"solum-canton/backend/internal/config"
)

// Client describes the token rail used by the Go integration harness. The
// current closed-simulation flow exercises Solum.Ceth test contracts on whichever
// Canton ledger is configured; it does not call an external CIP-56 registry.
type Client struct {
	cfg *config.Config
}

type Profile struct {
	LedgerMode                 config.Mode `json:"ledgerMode"`
	InstrumentID               string      `json:"instrumentId"`
	HarnessModel               string      `json:"harnessModel"`
	ExternalRegistryConfigured bool        `json:"externalRegistryConfigured"`
	ExternalRegistryUsed       bool        `json:"externalRegistryUsed"`
	CIP56Settlement            bool        `json:"cip56Settlement"`
	Note                       string      `json:"note"`
}

func NewClient(cfg *config.Config) *Client {
	return &Client{cfg: cfg}
}

// IsConfigured reports whether future external-registry connection metadata
// is present. It does not imply the current harness uses that registry.
func (c *Client) IsConfigured() bool {
	return c.cfg.Mode == config.ModeDevNet &&
		c.cfg.CETHRegistryBase != "" && c.cfg.CETHAdminParty != ""
}

func (c *Client) GetRegistryBase() string {
	return c.cfg.CETHRegistryBase
}

func (c *Client) GetAdminParty() string {
	return c.cfg.CETHAdminParty
}

func (c *Client) Profile() Profile {
	return Profile{
		LedgerMode:                 c.cfg.Mode,
		InstrumentID:               c.cfg.CETHInstrumentID,
		HarnessModel:               "Solum.Ceth test contracts",
		ExternalRegistryConfigured: c.IsConfigured(),
		ExternalRegistryUsed:       false,
		CIP56Settlement:            false,
		Note:                       "Closed simulation: the harness proves atomic ledger state changes with the local test-cETH model; production CIP-56/onRails integration is not active.",
	}
}

func (c *Client) String() string {
	profile := c.Profile()
	return fmt.Sprintf("%s (%s; external registry used=%t)", profile.HarnessModel, profile.LedgerMode, profile.ExternalRegistryUsed)
}
