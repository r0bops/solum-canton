package ledger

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

// Client wraps the JSON Ledger API v2 for ACS reads, party management,
// and package operations. Commands are submitted via daml script (see workflow).
type Client struct {
	cfg        *config.Config
	httpClient *http.Client
	tokenFn    func() (string, error)
	darPath    string
}

func NewClient(cfg *config.Config, tokenFn func() (string, error)) *Client {
	return &Client{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 60 * time.Second},
		tokenFn:    tokenFn,
		darPath:    ".daml/dist/solum-canton-0.1.0.dar",
	}
}

func (c *Client) SetDarPath(p string) { c.darPath = p }
func (c *Client) DarPath() string      { return c.darPath }
func (c *Client) Mode() config.Mode    { return c.cfg.Mode }
func (c *Client) GrpcAddress() string  { return c.cfg.GrpcAddress }

// QueryACS returns active contracts visible to party.
func (c *Client) QueryACS(party string) ([]ActiveContract, error) {
	filter := map[string]interface{}{
		"filtersByParty": map[string]interface{}{
			party: map[string]interface{}{},
		},
	}
	rawBody, _ := json.Marshal(map[string]interface{}{
		"filterByParty": party,
		"filter":        filter,
		"verbose":       true,
	})
	respBody, err := c.doJSON("POST", "/state/active-contracts", rawBody)
	if err != nil {
		return nil, err
	}
	var contracts []ActiveContract
	if err := json.Unmarshal(respBody, &contracts); err != nil {
		return nil, fmt.Errorf("parse acs: %w (raw=%s)", err, string(respBody))
	}
	return contracts, nil
}

func Now() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }

type ActiveContract struct {
	ContractID      string                 `json:"contractId"`
	TemplateID      string                 `json:"templateId"`
	CreateArguments map[string]interface{} `json:"createArguments,omitempty"`
}

type PartyDetails struct {
	Party              string      `json:"party"`
	IsLocal            bool        `json:"isLocal"`
	LocalMetadata      interface{} `json:"localMetadata,omitempty"`
	IdentityProviderID string      `json:"identityProviderId"`
}

func (c *Client) AllocateParty(hint string) (string, error) {
	body := map[string]string{"partyIdHint": hint, "userId": "", "identityProviderId": ""}
	respBody, err := c.doJSON("POST", "/parties", body)
	if err != nil {
		return "", err
	}
	var pr struct {
		PartyDetails *PartyDetails `json:"partyDetails"`
		Party        string        `json:"party,omitempty"`
	}
	if err := json.Unmarshal(respBody, &pr); err != nil {
		return "", fmt.Errorf("parse party: %w (raw=%s)", err, string(respBody))
	}
	if pr.PartyDetails != nil {
		return pr.PartyDetails.Party, nil
	}
	return pr.Party, nil
}

func (c *Client) ListParties() ([]PartyDetails, error) {
	respBody, err := c.doJSON("GET", "/parties", nil)
	if err != nil {
		return nil, err
	}
	var resp struct{ PartyDetails []PartyDetails }
	if err := json.Unmarshal(respBody, &resp); err != nil {
		return nil, fmt.Errorf("parse parties: %w", err)
	}
	return resp.PartyDetails, nil
}

func (c *Client) ListPackages() ([]string, error) {
	respBody, err := c.doJSON("GET", "/packages", nil)
	if err != nil {
		return nil, err
	}
	var resp struct{ PackageIDs []string }
	if err := json.Unmarshal(respBody, &resp); err != nil {
		return nil, fmt.Errorf("parse packages: %w", err)
	}
	return resp.PackageIDs, nil
}

func (c *Client) UploadDAR(darBytes []byte) error {
	_, err := c.doJSON("POST", "/dars?vetAllPackages=true", darBytes)
	return err
}

func (c *Client) doJSON(method, path string, body interface{}) ([]byte, error) {
	var bodyBytes []byte
	if body != nil {
		switch b := body.(type) {
		case []byte:
			bodyBytes = b
		case json.RawMessage:
			bodyBytes = b
		default:
			var err error
			bodyBytes, err = json.Marshal(body)
			if err != nil {
				return nil, fmt.Errorf("marshal: %w", err)
			}
		}
	}
	url := strings.TrimRight(c.cfg.JSONApiBase, "/") + path
	req, err := http.NewRequest(method, url, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, fmt.Errorf("new request: %w", err)
	}
	if bodyBytes != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if auth, err := c.authHeader(); err != nil {
		return nil, err
	} else if auth != "" {
		req.Header.Set("Authorization", "Bearer "+auth)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("http: %w", err)
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("api %d: %s", resp.StatusCode, string(respBody))
	}
	return respBody, nil
}

func (c *Client) authHeader() (string, error) {
	if c.tokenFn == nil || c.cfg.Mode == config.ModeLocal {
		return "", nil
	}
	return c.tokenFn()
}
