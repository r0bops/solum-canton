package ledger

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"solum-canton/backend/internal/config"
)

func TestUploadDARUsesBinaryContentTypeAndAuthentication(t *testing.T) {
	t.Parallel()

	requests := make(chan *http.Request, 1)
	bodies := make(chan []byte, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		requests <- r.Clone(r.Context())
		bodies <- body
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer server.Close()

	cfg := &config.Config{Mode: config.ModeDevNet, JSONApiBase: server.URL + "/v2"}
	client := NewClient(cfg, func() (string, error) { return "access-token", nil })
	wantBody := []byte("dar-binary-data")
	if err := client.UploadDAR(wantBody); err != nil {
		t.Fatalf("upload DAR: %v", err)
	}

	request := <-requests
	if request.Method != http.MethodPost || request.URL.Path != "/v2/dars" {
		t.Errorf("request = %s %s", request.Method, request.URL.Path)
	}
	if got := request.Header.Get("Content-Type"); got != "application/octet-stream" {
		t.Errorf("content type = %q", got)
	}
	if got := request.Header.Get("Authorization"); got != "Bearer access-token" {
		t.Errorf("authorization = %q", got)
	}
	if got := string(<-bodies); got != string(wantBody) {
		t.Errorf("body = %q", got)
	}
}

func TestParseACSRejectsIncompleteOrMalformedEntries(t *testing.T) {
	t.Parallel()

	for name, payload := range map[string]string{
		"missing contract entry":  `[{}]`,
		"incomplete reassignment": `[{"contractEntry":{"JsIncompleteAssigned":{}}}]`,
		"missing created event":   `[{"contractEntry":{"JsActiveContract":{}}}]`,
		"missing identifier":      `[{"contractEntry":{"JsActiveContract":{"createdEvent":{"createArgument":{}}}}}]`,
		"missing payload":         `[{"contractEntry":{"JsActiveContract":{"createdEvent":{"contractId":"cid","templateId":"#pkg:M:T"}}}}]`,
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			if _, err := parseACS([]byte(payload)); err == nil {
				t.Fatal("expected malformed ACS error")
			}
		})
	}
}

func TestParseACSParsesCompleteActiveContract(t *testing.T) {
	t.Parallel()

	payload := []byte(`[{"contractEntry":{"JsActiveContract":{"createdEvent":{` +
		`"contractId":"cid-1","templateId":"#solum-canton:Solum.Main:SettlementRecord",` +
		`"createArgument":{"tradeRef":"SLM-1"},"signatories":["operator"],"observers":["seller"]}}}}]`)
	contracts, err := parseACS(payload)
	if err != nil {
		t.Fatalf("parse ACS: %v", err)
	}
	if len(contracts) != 1 || contracts[0].ContractID != "cid-1" || contracts[0].ShortTemplate() != "SettlementRecord" {
		t.Fatalf("contracts = %+v", contracts)
	}
}

func TestParseTxResultRejectsAmbiguousSuccessResponses(t *testing.T) {
	t.Parallel()

	for name, transaction := range map[string]map[string]interface{}{
		"missing update id": {"events": []interface{}{}},
		"missing events":    {"updateId": "update-1"},
		"unknown event": {
			"updateId": "update-1",
			"events":   []interface{}{map[string]interface{}{"ExercisedEvent": map[string]interface{}{}}},
		},
		"created event without payload": {
			"updateId": "update-1",
			"events": []interface{}{map[string]interface{}{"CreatedEvent": map[string]interface{}{
				"contractId": "cid-1", "templateId": "#pkg:M:T",
			}}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			payload, err := json.Marshal(map[string]interface{}{"transaction": transaction})
			if err != nil {
				t.Fatal(err)
			}
			if _, err := parseTxResult(payload); err == nil {
				t.Fatal("expected malformed transaction error")
			}
		})
	}
}

func TestSubmitCommandsRejectsInvalidAuthorizationEnvelope(t *testing.T) {
	t.Parallel()

	client := NewClient(&config.Config{Mode: config.ModeLocal, JSONApiBase: "http://ledger.invalid/v2"}, nil)
	command := CreateCommand("#pkg:M:T", map[string]interface{}{})
	for name, actAs := range map[string][]string{
		"none":      nil,
		"empty":     {""},
		"duplicate": {"party", "party"},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := client.SubmitCommands(actAs, []map[string]interface{}{command}); err == nil {
				t.Fatal("expected actAs validation error")
			}
		})
	}
	if _, err := client.SubmitCommands([]string{"party"}, nil); err == nil {
		t.Fatal("expected empty command validation error")
	}
}
