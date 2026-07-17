package ledger

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"solum-canton/backend/internal/config"
)

const maxLedgerResponseBytes = 32 << 20

// Client wraps the JSON Ledger API v2 for ACS reads, party management,
// package operations, and command submission.
type Client struct {
	cfg        *config.Config
	httpClient *http.Client
	tokenFn    func() (string, error)
	userID     string
}

func NewClient(cfg *config.Config, tokenFn func() (string, error)) *Client {
	transport := &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          20,
		MaxIdleConnsPerHost:   10,
		MaxConnsPerHost:       20,
		IdleConnTimeout:       60 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 20 * time.Second,
		TLSClientConfig:       &tls.Config{MinVersion: tls.VersionTLS12},
	}
	return &Client{
		cfg: cfg,
		httpClient: &http.Client{
			Transport: transport,
			Timeout:   25 * time.Second,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		tokenFn: tokenFn,
		userID:  "participant_admin",
	}
}

func (c *Client) SetUserID(u string)  { c.userID = u }
func (c *Client) PackageName() string { return "solum-canton" }

// TemplateID builds a package-name template reference for JSON API commands.
func (c *Client) TemplateID(module, template string) string {
	return fmt.Sprintf("#%s:%s:%s", c.PackageName(), module, template)
}

// LedgerEnd returns the current ledger offset.
func (c *Client) LedgerEnd() (int64, error) {
	respBody, err := c.doJSON("GET", "/state/ledger-end", nil)
	if err != nil {
		return 0, err
	}
	var resp struct {
		Offset int64 `json:"offset"`
	}
	if err := json.Unmarshal(respBody, &resp); err != nil {
		return 0, fmt.Errorf("parse ledger-end: %w", err)
	}
	if resp.Offset < 0 {
		return 0, fmt.Errorf("parse ledger-end: negative offset %d", resp.Offset)
	}
	return resp.Offset, nil
}

// QueryACS returns active contracts visible to party (wildcard ACS).
func (c *Client) QueryACS(party string) ([]ActiveContract, error) {
	if strings.TrimSpace(party) == "" {
		return nil, fmt.Errorf("query ACS: party is required")
	}
	offset, err := c.LedgerEnd()
	if err != nil {
		return nil, fmt.Errorf("ledger-end: %w", err)
	}
	body := map[string]interface{}{
		"filter": map[string]interface{}{
			"filtersByParty": map[string]interface{}{
				party: map[string]interface{}{
					"cumulative": []map[string]interface{}{
						{
							"identifierFilter": map[string]interface{}{
								"WildcardFilter": map[string]interface{}{
									"value": map[string]interface{}{
										"includeCreatedEventBlob": false,
									},
								},
							},
						},
					},
				},
			},
		},
		"verbose":        true,
		"activeAtOffset": offset,
	}
	respBody, err := c.doJSON("POST", "/state/active-contracts", body)
	if err != nil {
		return nil, err
	}
	return parseACS(respBody)
}

func parseACS(respBody []byte) ([]ActiveContract, error) {
	var raw []map[string]interface{}
	if err := json.Unmarshal(respBody, &raw); err != nil {
		return nil, fmt.Errorf("parse acs array: %w (raw=%s)", err, truncate(string(respBody), 300))
	}
	var contracts []ActiveContract
	for index, entry := range raw {
		ce, ok := entry["contractEntry"].(map[string]interface{})
		if !ok {
			return nil, fmt.Errorf("parse acs entry %d: missing contractEntry", index)
		}
		js, ok := ce["JsActiveContract"].(map[string]interface{})
		if !ok {
			return nil, fmt.Errorf("parse acs entry %d: contract is not a complete active contract", index)
		}
		ev, ok := js["createdEvent"].(map[string]interface{})
		if !ok {
			return nil, fmt.Errorf("parse acs entry %d: missing createdEvent", index)
		}
		ac := ActiveContract{
			ContractID: str(ev["contractId"]),
			TemplateID: str(ev["templateId"]),
		}
		if ac.ContractID == "" || ac.TemplateID == "" {
			return nil, fmt.Errorf("parse acs entry %d: missing contractId or templateId", index)
		}
		if args, ok := ev["createArgument"].(map[string]interface{}); ok {
			ac.CreateArguments = args
		} else if args, ok := ev["createArguments"].(map[string]interface{}); ok {
			ac.CreateArguments = args
		} else {
			return nil, fmt.Errorf("parse acs entry %d: missing create argument", index)
		}
		if sigs, ok := ev["signatories"].([]interface{}); ok {
			for _, s := range sigs {
				ac.Signatories = append(ac.Signatories, str(s))
			}
		}
		if obs, ok := ev["observers"].([]interface{}); ok {
			for _, o := range obs {
				ac.Observers = append(ac.Observers, str(o))
			}
		}
		contracts = append(contracts, ac)
	}
	return contracts, nil
}

// TxResult is the outcome of a submit-and-wait-for-transaction.
type TxResult struct {
	UpdateID string
	Events   []TxEvent
	Created  []ActiveContract
	Archived []string
}

type TxEvent struct {
	Kind       string // "created" | "archived"
	ContractID string
	TemplateID string
	Argument   map[string]interface{}
}

// SubmitCommands submits create/exercise commands and waits for the transaction.
func (c *Client) SubmitCommands(actAs []string, commands []map[string]interface{}) (*TxResult, error) {
	if len(actAs) == 0 {
		return nil, fmt.Errorf("submit commands: at least one actAs party is required")
	}
	seenParties := make(map[string]struct{}, len(actAs))
	for _, party := range actAs {
		if strings.TrimSpace(party) == "" {
			return nil, fmt.Errorf("submit commands: actAs party is empty")
		}
		if _, exists := seenParties[party]; exists {
			return nil, fmt.Errorf("submit commands: duplicate actAs party %q", party)
		}
		seenParties[party] = struct{}{}
	}
	if len(commands) == 0 {
		return nil, fmt.Errorf("submit commands: at least one command is required")
	}
	if strings.TrimSpace(c.userID) == "" {
		return nil, fmt.Errorf("submit commands: userId is required")
	}
	cmdID := fmt.Sprintf("cmd-%d", time.Now().UnixNano())
	subID := fmt.Sprintf("sub-%d", time.Now().UnixNano())
	body := map[string]interface{}{
		"commands": map[string]interface{}{
			"commands":     commands,
			"commandId":    cmdID,
			"actAs":        actAs,
			"readAs":       []string{},
			"userId":       c.userID,
			"submissionId": subID,
		},
	}
	respBody, err := c.doJSON("POST", "/commands/submit-and-wait-for-transaction", body)
	if err != nil {
		return nil, err
	}
	return parseTxResult(respBody)
}

// CreateCommand builds a CreateCommand payload.
func CreateCommand(templateID string, args map[string]interface{}) map[string]interface{} {
	return map[string]interface{}{
		"CreateCommand": map[string]interface{}{
			"templateId":      templateID,
			"createArguments": args,
		},
	}
}

// ExerciseCommand builds an ExerciseCommand payload.
func ExerciseCommand(templateID, contractID, choice string, args map[string]interface{}) map[string]interface{} {
	if args == nil {
		args = map[string]interface{}{}
	}
	return map[string]interface{}{
		"ExerciseCommand": map[string]interface{}{
			"templateId":     templateID,
			"contractId":     contractID,
			"choice":         choice,
			"choiceArgument": args,
		},
	}
}

func parseTxResult(respBody []byte) (*TxResult, error) {
	var raw map[string]interface{}
	if err := json.Unmarshal(respBody, &raw); err != nil {
		return nil, fmt.Errorf("parse tx: %w", err)
	}
	tx, _ := raw["transaction"].(map[string]interface{})
	if tx == nil {
		return nil, fmt.Errorf("no transaction in response: %s", truncate(string(respBody), 300))
	}
	result := &TxResult{UpdateID: str(tx["updateId"])}
	if result.UpdateID == "" {
		return nil, fmt.Errorf("transaction response is missing updateId")
	}
	events, ok := tx["events"].([]interface{})
	if !ok {
		return nil, fmt.Errorf("transaction response is missing events")
	}
	for index, e := range events {
		em, ok := e.(map[string]interface{})
		if !ok {
			return nil, fmt.Errorf("transaction event %d is not an object", index)
		}
		if ce, ok := em["CreatedEvent"].(map[string]interface{}); ok {
			ac := ActiveContract{
				ContractID: str(ce["contractId"]),
				TemplateID: str(ce["templateId"]),
			}
			if ac.ContractID == "" || ac.TemplateID == "" {
				return nil, fmt.Errorf("created event %d is missing contractId or templateId", index)
			}
			args, ok := ce["createArgument"].(map[string]interface{})
			if !ok {
				return nil, fmt.Errorf("created event %d is missing createArgument", index)
			}
			ac.CreateArguments = args
			result.Created = append(result.Created, ac)
			result.Events = append(result.Events, TxEvent{
				Kind: "created", ContractID: ac.ContractID, TemplateID: ac.TemplateID, Argument: ac.CreateArguments,
			})
		} else if ae, ok := em["ArchivedEvent"].(map[string]interface{}); ok {
			cid := str(ae["contractId"])
			templateID := str(ae["templateId"])
			if cid == "" || templateID == "" {
				return nil, fmt.Errorf("archived event %d is missing contractId or templateId", index)
			}
			result.Archived = append(result.Archived, cid)
			result.Events = append(result.Events, TxEvent{
				Kind: "archived", ContractID: cid, TemplateID: templateID,
			})
		} else {
			return nil, fmt.Errorf("transaction event %d has an unknown event type", index)
		}
	}
	return result, nil
}

func Now() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }

type ActiveContract struct {
	ContractID      string                 `json:"contractId"`
	TemplateID      string                 `json:"templateId"`
	CreateArguments map[string]interface{} `json:"createArguments,omitempty"`
	Signatories     []string               `json:"signatories,omitempty"`
	Observers       []string               `json:"observers,omitempty"`
}

// ShortTemplate returns the last segment of a template ID (e.g. SettlementRecord).
func (a ActiveContract) ShortTemplate() string {
	parts := strings.Split(a.TemplateID, ":")
	if len(parts) == 0 {
		return a.TemplateID
	}
	return parts[len(parts)-1]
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
		if pr.PartyDetails.Party == "" {
			return "", fmt.Errorf("allocate party: response did not include a party id")
		}
		return pr.PartyDetails.Party, nil
	}
	if pr.Party == "" {
		return "", fmt.Errorf("allocate party: response did not include a party id")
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
	var resp struct {
		PackageIDs []string `json:"packageIds"`
	}
	if err := json.Unmarshal(respBody, &resp); err != nil {
		return nil, fmt.Errorf("parse packages: %w", err)
	}
	return resp.PackageIDs, nil
}

func (c *Client) UploadDAR(darBytes []byte) error {
	_, err := c.doJSON("POST", "/dars?vetAllPackages=true", darBytes)
	return err
}

// WaitForSynchronizer polls until the participant is connected to a synchronizer.
func (c *Client) WaitForSynchronizer(timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		respBody, err := c.doJSON("GET", "/state/connected-synchronizers", nil)
		if err == nil {
			var resp struct {
				ConnectedSynchronizers []interface{} `json:"connectedSynchronizers"`
			}
			if json.Unmarshal(respBody, &resp) == nil && len(resp.ConnectedSynchronizers) > 0 {
				return nil
			}
		}
		time.Sleep(500 * time.Millisecond)
	}
	return fmt.Errorf("no synchronizer connected within %v", timeout)
}

func (c *Client) doJSON(method, path string, body interface{}) ([]byte, error) {
	var bodyBytes []byte
	contentType := "application/json"
	if body != nil {
		switch b := body.(type) {
		case []byte:
			bodyBytes = b
			contentType = "application/octet-stream"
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
		req.Header.Set("Content-Type", contentType)
	}
	req.Header.Set("Accept", "application/json")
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
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, maxLedgerResponseBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	if len(respBody) > maxLedgerResponseBytes {
		return nil, fmt.Errorf("ledger response exceeds %d bytes", maxLedgerResponseBytes)
	}
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		return nil, fmt.Errorf("api %d: %s", resp.StatusCode, truncate(string(respBody), 2048))
	}
	return respBody, nil
}

func (c *Client) authHeader() (string, error) {
	if c.tokenFn == nil || c.cfg.Mode == config.ModeLocal {
		return "", nil
	}
	return c.tokenFn()
}

func str(v interface{}) string {
	if v == nil {
		return ""
	}
	s, _ := v.(string)
	return s
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "..."
}
