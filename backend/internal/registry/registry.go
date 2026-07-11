package registry

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"solum-canton/backend/internal/config"
)

// Client wraps the cETH registry HTTP API (devnet).
// Endpoints (CIP-56 / token-standard v1):
//   POST {base}/registry/allocation-instruction/v1/allocation-factory
//   POST {base}/registry/allocations/v1/{cid}/choice-contexts/execute-transfer
//   POST {base}/registry/transfer-instruction/v1/transfer-factory
type Client struct {
	cfg        *config.Config
	httpClient *http.Client
	tokenFn    func() (string, error)
}

func NewClient(cfg *config.Config, tokenFn func() (string, error)) *Client {
	return &Client{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 60 * time.Second},
		tokenFn:    tokenFn,
	}
}

// IsConfigured returns true if the cETH registry is available (devnet mode only).
func (c *Client) IsConfigured() bool {
	return c.cfg.Mode == config.ModeDevNet && c.cfg.CETHRegistryBase != ""
}

func (c *Client) GetRegistryBase() string { return c.cfg.CETHRegistryBase }
func (c *Client) GetAdminParty() string   { return c.cfg.CETHAdminParty }
func (c *Client) InstrumentID() string {
	if c.cfg.CETHInstrumentID != "" {
		return c.cfg.CETHInstrumentID
	}
	return "cETH"
}

func (c *Client) String() string {
	if !c.IsConfigured() {
		return "cETH registry: NOT CONFIGURED (local mode — use TestToken)"
	}
	return fmt.Sprintf("cETH: %s (admin: %s)", c.cfg.CETHRegistryBase, c.cfg.CETHAdminParty)
}

// ChoiceContext is the opaque registry choice context returned by factory endpoints.
type ChoiceContext struct {
	ChoiceContext         json.RawMessage   `json:"choiceContext"`
	DisclosedContracts    []json.RawMessage `json:"disclosedContracts"`
	// Some registries nest fields differently; keep raw for forwarding.
	Raw json.RawMessage `json:"-"`
}

// AllocationFactoryResponse is returned by allocation-factory.
type AllocationFactoryResponse struct {
	FactoryID          string          `json:"factoryId"`
	ChoiceContext      json.RawMessage `json:"choiceContext"`
	DisclosedContracts json.RawMessage `json:"disclosedContracts"`
	// Alternate shapes
	AllocationFactoryCid string          `json:"allocationFactoryCid"`
	ContractID           string          `json:"contractId"`
	Raw                  json.RawMessage `json:"-"`
}

// GetAllocationFactory POSTs to the registry allocation-factory endpoint.
func (c *Client) GetAllocationFactory(body map[string]interface{}) (*AllocationFactoryResponse, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("cETH registry not configured")
	}
	path := "/registry/allocation-instruction/v1/allocation-factory"
	respBody, err := c.doJSON("POST", path, body)
	if err != nil {
		return nil, err
	}
	var out AllocationFactoryResponse
	if err := json.Unmarshal(respBody, &out); err != nil {
		return nil, fmt.Errorf("parse allocation-factory: %w (raw=%s)", err, truncate(string(respBody), 400))
	}
	out.Raw = respBody
	if out.ContractID == "" {
		out.ContractID = out.FactoryID
	}
	if out.ContractID == "" {
		out.ContractID = out.AllocationFactoryCid
	}
	return &out, nil
}

// GetExecuteTransferContext POSTs to allocations execute-transfer choice-context.
func (c *Client) GetExecuteTransferContext(allocationCid string, body map[string]interface{}) (json.RawMessage, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("cETH registry not configured")
	}
	path := fmt.Sprintf("/registry/allocations/v1/%s/choice-contexts/execute-transfer", allocationCid)
	return c.doJSON("POST", path, body)
}

// GetTransferFactory POSTs to transfer-factory (funding hop).
func (c *Client) GetTransferFactory(body map[string]interface{}) (json.RawMessage, error) {
	if !c.IsConfigured() {
		return nil, fmt.Errorf("cETH registry not configured")
	}
	path := "/registry/transfer-instruction/v1/transfer-factory"
	return c.doJSON("POST", path, body)
}

func (c *Client) doJSON(method, path string, body interface{}) (json.RawMessage, error) {
	var bodyBytes []byte
	if body != nil {
		var err error
		bodyBytes, err = json.Marshal(body)
		if err != nil {
			return nil, err
		}
	}
	url := strings.TrimRight(c.cfg.CETHRegistryBase, "/") + path
	req, err := http.NewRequest(method, url, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.tokenFn != nil {
		tok, err := c.tokenFn()
		if err != nil {
			return nil, err
		}
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("registry http: %w", err)
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("registry %d: %s", resp.StatusCode, truncate(string(respBody), 500))
	}
	return respBody, nil
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "..."
}
