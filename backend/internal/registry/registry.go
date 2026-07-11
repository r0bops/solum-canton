package registry

import (
	"fmt"
	"net/http"
	"time"

	"solum-canton/backend/internal/config"
)

// Client wraps the cETH registry HTTP API (devnet only).
type Client struct {
	cfg        *config.Config
	httpClient *http.Client
}

func NewClient(cfg *config.Config) *Client {
	return &Client{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 30 * time.Second},
	}
}

// IsConfigured returns true if the cETH registry is available (devnet mode only).
func (c *Client) IsConfigured() bool {
	return c.cfg.Mode == config.ModeDevNet && c.cfg.CETHRegistryBase != ""
}

// GetRegistryBase returns the base URL for registry calls.
func (c *Client) GetRegistryBase() string {
	return c.cfg.CETHRegistryBase
}

// GetAdminParty returns the cETH admin party ID.
func (c *Client) GetAdminParty() string {
	return c.cfg.CETHAdminParty
}

func (c *Client) String() string {
	if !c.IsConfigured() {
		return "cETH registry: NOT CONFIGURED (local mode)"
	}
	return fmt.Sprintf("cETH: %s (admin: %s)", c.cfg.CETHRegistryBase, c.cfg.CETHAdminParty)
}
