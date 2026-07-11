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
// package operations, and command submission.
type Client struct {
	cfg        *config.Config
	httpClient *http.Client
	tokenFn    func() (string, error)
	darPath    string
	userID     string
}

func NewClient(cfg *config.Config, tokenFn func() (string, error)) *Client {
	return &Client{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 120 * time.Second},
		tokenFn:    tokenFn,
		darPath:    ".daml/dist/solum-canton-0.1.0.dar",
		userID:     "participant_admin",
	}
}

func (c *Client) SetDarPath(p string)  { c.darPath = p }
func (c *Client) DarPath() string       { return c.darPath }
func (c *Client) Mode() config.Mode     { return c.cfg.Mode }
func (c *Client) GrpcAddress() string   { return c.cfg.GrpcAddress }
func (c *Client) SetUserID(u string)    { c.userID = u }
func (c *Client) PackageName() string   { return "solum-canton" }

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
	return resp.Offset, nil
}

// QueryACS returns active contracts visible to party (wildcard ACS).
func (c *Client) QueryACS(party string) ([]ActiveContract, error) {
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
		"verbose":         true,
		"activeAtOffset":  offset,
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
	for _, entry := range raw {
		ce, _ := entry["contractEntry"].(map[string]interface{})
		if ce == nil {
			continue
		}
		js, _ := ce["JsActiveContract"].(map[string]interface{})
		if js == nil {
			continue
		}
		ev, _ := js["createdEvent"].(map[string]interface{})
		if ev == nil {
			continue
		}
		ac := ActiveContract{
			ContractID: str(ev["contractId"]),
			TemplateID: str(ev["templateId"]),
		}
		if args, ok := ev["createArgument"].(map[string]interface{}); ok {
			ac.CreateArguments = args
		} else if args, ok := ev["createArguments"].(map[string]interface{}); ok {
			ac.CreateArguments = args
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
	UpdateID  string
	Events    []TxEvent
	Created   []ActiveContract
	Archived  []string
}

type TxEvent struct {
	Kind       string // "created" | "archived"
	ContractID string
	TemplateID string
	Argument   map[string]interface{}
}

// SubmitCommands submits create/exercise commands and waits for the transaction.
func (c *Client) SubmitCommands(actAs []string, commands []map[string]interface{}) (*TxResult, error) {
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
	events, _ := tx["events"].([]interface{})
	for _, e := range events {
		em, _ := e.(map[string]interface{})
		if em == nil {
			continue
		}
		if ce, ok := em["CreatedEvent"].(map[string]interface{}); ok {
			ac := ActiveContract{
				ContractID: str(ce["contractId"]),
				TemplateID: str(ce["templateId"]),
			}
			if args, ok := ce["createArgument"].(map[string]interface{}); ok {
				ac.CreateArguments = args
			}
			result.Created = append(result.Created, ac)
			result.Events = append(result.Events, TxEvent{
				Kind: "created", ContractID: ac.ContractID, TemplateID: ac.TemplateID, Argument: ac.CreateArguments,
			})
		}
		if ae, ok := em["ArchivedEvent"].(map[string]interface{}); ok {
			cid := str(ae["contractId"])
			result.Archived = append(result.Archived, cid)
			result.Events = append(result.Events, TxEvent{
				Kind: "archived", ContractID: cid, TemplateID: str(ae["templateId"]),
			})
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

// ShortTemplate returns the last segment of a template ID (e.g. VerifiedInvestor).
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
