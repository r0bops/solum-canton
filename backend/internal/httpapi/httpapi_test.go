package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
	"solum-canton/backend/internal/workflow"
)

const testWriteToken = "0123456789abcdef0123456789abcdef"

func TestLocalResetRequiresCommandHeaderAndIsExplicitlySessionOnly(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	response := performRequest(t, server, http.MethodPost, "/api/demo/reset", "", "")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var body struct {
		ResetScope             string `json:"resetScope"`
		LedgerContractsDeleted bool   `json:"ledgerContractsDeleted"`
		PreviousRunID          string `json:"previousRunId"`
	}
	decodeResponse(t, response, &body)
	if body.ResetScope != "workflow_session" || body.LedgerContractsDeleted {
		t.Fatalf("unexpected reset semantics: %+v", body)
	}
	if body.PreviousRunID != "test-run" {
		t.Errorf("previous run id = %q", body.PreviousRunID)
	}
}

func TestLocalMutationsRejectCrossOriginSimpleRequests(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	request := httptest.NewRequest(http.MethodPost, "/api/demo/reset", nil)
	request.Header.Set("Origin", "https://attacker.example")
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, request)
	if response.Code != http.StatusForbidden || !strings.Contains(response.Body.String(), localCommandHeader) {
		t.Fatalf("simple cross-origin POST status = %d, body = %s", response.Code, response.Body.String())
	}

	request = httptest.NewRequest(http.MethodPost, "/api/demo/reset", nil)
	request.Header.Set(localCommandHeader, localCommandHeaderValue)
	request.Header.Set("Sec-Fetch-Site", "cross-site")
	response = httptest.NewRecorder()
	server.Handler().ServeHTTP(response, request)
	if response.Code != http.StatusForbidden {
		t.Fatalf("cross-site fetch status = %d, body = %s", response.Code, response.Body.String())
	}

	legitimate := performRequest(t, server, http.MethodPost, "/api/demo/reset", "", "")
	if legitimate.Code != http.StatusOK {
		t.Fatalf("local command status = %d, body = %s", legitimate.Code, legitimate.Body.String())
	}
}

func TestConfiguredTokenIsEnforcedInLocalMode(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, testWriteToken)
	for _, request := range []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/parties"},
		{http.MethodGet, "/api/log"},
		{http.MethodPost, "/api/demo/reset"},
	} {
		for _, authorization := range []string{"", "Bearer wrong-token"} {
			response := performRequest(t, server, request.method, request.path, "", authorization)
			if response.Code != http.StatusUnauthorized {
				t.Errorf("%s %s with %q status = %d, body=%s", request.method, request.path, authorization, response.Code, response.Body.String())
			}
		}
		response := performRequest(t, server, request.method, request.path, "", "Bearer "+testWriteToken)
		if response.Code != http.StatusOK {
			t.Errorf("authorized %s %s status = %d, body=%s", request.method, request.path, response.Code, response.Body.String())
		}
	}

	health := performRequest(t, server, http.MethodGet, "/api/health", "", "")
	if health.Code != http.StatusOK || !strings.Contains(health.Body.String(), `"access":"bearer_token_required"`) {
		t.Fatalf("local token policy was not reported: %d %s", health.Code, health.Body.String())
	}
}

func TestDevNetSimulationAccessFailsClosedWithoutConfiguredToken(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeDevNet, "")
	requests := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/parties"},
		{http.MethodGet, "/api/log"},
		{http.MethodGet, "/api/ledger/seller/contracts"},
		{http.MethodPost, "/api/demo/reset"},
		{http.MethodPost, "/api/steps/1/run"},
	}
	for _, request := range requests {
		response := performRequest(t, server, request.method, request.path, "", "")
		if response.Code != http.StatusServiceUnavailable {
			t.Errorf("%s %s status = %d, body = %s", request.method, request.path, response.Code, response.Body.String())
		}
	}
}

func TestDevNetSensitiveReadsAndWritesRequireValidBearerToken(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeDevNet, testWriteToken)
	for name, authorization := range map[string]string{
		"missing": "",
		"invalid": "Bearer incorrect",
		"scheme":  "Basic " + testWriteToken,
	} {
		t.Run(name, func(t *testing.T) {
			response := performRequest(t, server, http.MethodPost, "/api/demo/reset", "", authorization)
			if response.Code != http.StatusUnauthorized {
				t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
			}
		})
	}

	response := performRequest(t, server, http.MethodPost, "/api/demo/reset", "", "Bearer "+testWriteToken)
	if response.Code != http.StatusOK {
		t.Fatalf("valid token status = %d, body = %s", response.Code, response.Body.String())
	}
	for _, path := range []string{"/api/parties", "/api/log"} {
		response = performRequest(t, server, http.MethodGet, path, "", "Bearer "+testWriteToken)
		if response.Code != http.StatusOK {
			t.Errorf("authorized GET %s status = %d, body = %s", path, response.Code, response.Body.String())
		}
	}
}

func TestMutationEndpointsRejectBodiesAndOversizedBodies(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	response := performRequest(t, server, http.MethodPost, "/api/demo/reset", `{}`, "")
	if response.Code != http.StatusBadRequest {
		t.Fatalf("non-empty status = %d, body = %s", response.Code, response.Body.String())
	}

	response = performRequest(t, server, http.MethodPost, "/api/demo/reset", strings.Repeat("x", int(maxRequestBodyBytes)+1), "")
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized status = %d, body = %s", response.Code, response.Body.String())
	}
}

func TestMutationMethodAndStepOrderErrors(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	response := performRequest(t, server, http.MethodGet, "/api/demo/reset", "", "")
	if response.Code != http.StatusMethodNotAllowed {
		t.Fatalf("method status = %d, body = %s", response.Code, response.Body.String())
	}

	response = performRequest(t, server, http.MethodPost, "/api/steps/2/run", "", "")
	if response.Code != http.StatusConflict {
		t.Fatalf("step order status = %d, body = %s", response.Code, response.Body.String())
	}

	response = performRequest(t, server, http.MethodPost, "/api/steps/7/run", "", "")
	if response.Code != http.StatusBadRequest {
		t.Fatalf("invalid step status = %d, body = %s", response.Code, response.Body.String())
	}

	response = performRequest(t, server, http.MethodGet, "/api/does-not-exist", "", "")
	if response.Code != http.StatusNotFound || response.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("not found response = %d %q", response.Code, response.Header().Get("Content-Type"))
	}
}

func TestLegacyPrivateCompanyPartyAliasesAreNotExposed(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	for _, legacyKey := range []string{"issuer", "alice", "bob", "carol", "cnbv", "sfc"} {
		response := performRequest(t, server, http.MethodGet, "/api/ledger/"+legacyKey+"/contracts", "", "")
		if response.Code != http.StatusNotFound {
			t.Errorf("legacy key %q status = %d, body = %s", legacyKey, response.Code, response.Body.String())
		}
	}
}

func TestHealthReportsWritePolicyAndSecurityHeaders(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeDevNet, testWriteToken)
	response := performRequest(t, server, http.MethodGet, "/api/health", "", "")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d", response.Code)
	}
	var body struct {
		Check     string `json:"check"`
		Access    string `json:"access"`
		Writes    string `json:"writes"`
		Workflow  string `json:"workflow"`
		TokenRail struct {
			CIP56Settlement bool `json:"cip56Settlement"`
		} `json:"tokenRail"`
	}
	decodeResponse(t, response, &body)
	if body.Check != "process" || body.Access != "bearer_token_required" || body.Writes != body.Access || body.Workflow != "lp_secondary_closed_simulation" {
		t.Fatalf("unexpected health response: %+v", body)
	}
	if body.TokenRail.CIP56Settlement {
		t.Fatal("health endpoint falsely claims production CIP-56 settlement")
	}
	if got := response.Header().Get("Cache-Control"); got != "no-store" {
		t.Errorf("cache control = %q", got)
	}
	if got := response.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("content type protection = %q", got)
	}
	var raw map[string]interface{}
	decodeResponse(t, response, &raw)
	if _, exposed := raw["runId"]; exposed {
		t.Fatal("public liveness response exposed the active runId")
	}
	if _, exposed := raw["nextStep"]; exposed {
		t.Fatal("public liveness response exposed workflow progress")
	}
}

func TestWorkflowMetadataMatchesLPSecondaryHarness(t *testing.T) {
	t.Parallel()

	server := newTestServer(config.ModeLocal, "")
	response := performRequest(t, server, http.MethodGet, "/api/workflow", "", "")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", response.Code, response.Body.String())
	}
	var body struct {
		ID               string                    `json:"id"`
		ClosedSimulation bool                      `json:"closedSimulation"`
		Steps            []workflow.StepDefinition `json:"steps"`
		TokenRail        struct {
			HarnessModel    string `json:"harnessModel"`
			CIP56Settlement bool   `json:"cip56Settlement"`
		} `json:"tokenRail"`
		Limitations []string `json:"limitations"`
	}
	decodeResponse(t, response, &body)
	if body.ID != "lp_secondary_closed_simulation" || !body.ClosedSimulation || len(body.Steps) != 6 {
		t.Fatalf("unexpected workflow metadata: %+v", body)
	}
	if body.Steps[0].Atomic || body.Steps[0].LedgerTransactions != 2 {
		t.Fatalf("initialization metadata = %+v", body.Steps[0])
	}
	if body.Steps[1].LedgerAction != "FundInterest.CreateDirectedOffer" || body.Steps[2].LedgerAction != "CethHolding.ReserveCeth" {
		t.Fatalf("workflow step order = %q then %q", body.Steps[1].LedgerAction, body.Steps[2].LedgerAction)
	}
	if body.TokenRail.CIP56Settlement || body.TokenRail.HarnessModel != "Solum.Ceth test contracts" {
		t.Fatalf("token rail metadata = %+v", body.TokenRail)
	}
	if len(body.Limitations) < 3 {
		t.Fatalf("workflow limitations missing: %v", body.Limitations)
	}
}

func TestReadinessReflectsLedgerAvailabilityWhileLivenessStaysUp(t *testing.T) {
	t.Parallel()

	for name, upstreamStatus := range map[string]int{"available": http.StatusOK, "unavailable": http.StatusServiceUnavailable} {
		t.Run(name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != http.MethodGet || r.URL.Path != "/state/ledger-end" {
					http.NotFound(w, r)
					return
				}
				if upstreamStatus != http.StatusOK {
					http.Error(w, "ledger unavailable", upstreamStatus)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"offset":42}`))
			}))
			defer upstream.Close()

			server := newTestServerWithLedger(config.ModeLocal, "", upstream.URL)
			ready := performRequest(t, server, http.MethodGet, "/api/ready", "", "")
			wantStatus := http.StatusOK
			if upstreamStatus != http.StatusOK {
				wantStatus = http.StatusServiceUnavailable
			}
			if ready.Code != wantStatus {
				t.Fatalf("readiness status = %d, want %d; body=%s", ready.Code, wantStatus, ready.Body.String())
			}
			live := performRequest(t, server, http.MethodGet, "/api/health", "", "")
			if live.Code != http.StatusOK {
				t.Fatalf("liveness status = %d", live.Code)
			}
		})
	}
}

func TestContractQueriesApplyCurrentRunAndTemplateScope(t *testing.T) {
	t.Parallel()

	var acsCalls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/state/ledger-end":
			_, _ = w.Write([]byte(`{"offset":7}`))
		case r.Method == http.MethodPost && r.URL.Path == "/state/active-contracts":
			acsCalls.Add(1)
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[
				{"contractEntry":{"JsActiveContract":{"createdEvent":{"contractId":"current","templateId":"#solum-canton:Solum.Main:RegulatorSettlementReceipt","createArgument":{"tradeRef":"SLM-test-run"}}}}},
				{"contractEntry":{"JsActiveContract":{"createdEvent":{"contractId":"old","templateId":"#solum-canton:Solum.Main:RegulatorSettlementReceipt","createArgument":{"tradeRef":"SLM-old-run"}}}}},
				{"contractEntry":{"JsActiveContract":{"createdEvent":{"contractId":"unrelated","templateId":"#other:Other.Module:PrivateContract","createArgument":{"tradeRef":"SLM-test-run"}}}}}
			]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()
	server := newTestServerWithLedger(config.ModeLocal, "", upstream.URL)

	response := performRequest(t, server, http.MethodGet, "/api/ledger/reg_seller/contracts?runId=test-run", "", "")
	if response.Code != http.StatusOK {
		t.Fatalf("scoped query status = %d, body=%s", response.Code, response.Body.String())
	}
	var scoped struct {
		Count     int `json:"count"`
		Contracts []struct {
			ContractID string `json:"contractId"`
		} `json:"contracts"`
		Scope struct {
			Applied  bool   `json:"applied"`
			RunID    string `json:"runId"`
			TradeRef string `json:"tradeRef"`
		} `json:"scope"`
	}
	decodeResponse(t, response, &scoped)
	if scoped.Count != 1 || len(scoped.Contracts) != 1 || scoped.Contracts[0].ContractID != "current" {
		t.Fatalf("scoped contracts = %+v", scoped)
	}
	if !scoped.Scope.Applied || scoped.Scope.RunID != "test-run" || scoped.Scope.TradeRef != "SLM-test-run" {
		t.Fatalf("scope = %+v", scoped.Scope)
	}

	unscoped := performRequest(t, server, http.MethodGet, "/api/ledger/reg_seller/contracts", "", "")
	if unscoped.Code != http.StatusOK || !strings.Contains(unscoped.Body.String(), `"count":2`) || strings.Contains(unscoped.Body.String(), "unrelated") {
		t.Fatalf("unscoped filtered response = %d %s", unscoped.Code, unscoped.Body.String())
	}
	for _, target := range []string{
		"/api/ledger/reg_seller/contracts?runId=old-run",
		"/api/ledger/reg_seller/contracts?runId=",
		"/api/ledger/reg_seller/contracts?runId=test-run&runId=test-run",
	} {
		invalid := performRequest(t, server, http.MethodGet, target, "", "")
		if invalid.Code != http.StatusConflict && invalid.Code != http.StatusBadRequest {
			t.Errorf("invalid scope %q status = %d, body=%s", target, invalid.Code, invalid.Body.String())
		}
	}
	if acsCalls.Load() != 2 {
		t.Fatalf("invalid scopes reached ACS; calls=%d", acsCalls.Load())
	}
}

func TestHealthRemainsResponsiveDuringLedgerStep(t *testing.T) {
	t.Parallel()

	ledgerCalled := make(chan struct{}, 1)
	releaseLedger := make(chan struct{})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ledgerCalled <- struct{}{}
		<-releaseLedger
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"transaction":{"updateId":"update-1","events":[]}}`))
	}))
	defer upstream.Close()
	defer func() {
		select {
		case <-releaseLedger:
		default:
			close(releaseLedger)
		}
	}()

	cfg := &config.Config{Mode: config.ModeLocal, JSONApiBase: upstream.URL}
	client := ledger.NewClient(cfg, nil)
	engine := workflow.NewEngine(client, map[string]string{
		"operator": "operator", "fund_manager": "fund-manager", "seller": "seller", "buyer": "buyer",
		"uninvolved_lp": "uninvolved-lp", "reg_seller": "reg-seller", "reg_buyer": "reg-buyer",
		"ceth_registry": "ceth-registry",
	})
	engine.ResetSession("test-run")
	server := NewServer(client, engine, cfg)

	stepFinished := make(chan struct{})
	go func() {
		defer close(stepFinished)
		_ = performRequest(t, server, http.MethodPost, "/api/steps/1/run", "", "")
	}()
	select {
	case <-ledgerCalled:
	case <-time.After(time.Second):
		t.Fatal("workflow did not reach ledger")
	}

	healthFinished := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		healthFinished <- performRequest(t, server, http.MethodGet, "/api/health", "", "")
	}()
	select {
	case response := <-healthFinished:
		if response.Code != http.StatusOK {
			t.Errorf("health status = %d", response.Code)
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("health blocked behind ledger workflow")
	}

	logFinished := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		logFinished <- performRequest(t, server, http.MethodGet, "/api/log", "", "")
	}()
	select {
	case response := <-logFinished:
		if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), "Step 1 started") {
			t.Errorf("in-progress log response = %d %s", response.Code, response.Body.String())
		}
	case <-time.After(500 * time.Millisecond):
		t.Fatal("workflow log blocked behind ledger submission")
	}

	close(releaseLedger)
	select {
	case <-stepFinished:
	case <-time.After(time.Second):
		t.Fatal("workflow did not finish after ledger release")
	}
}

func newTestServer(mode config.Mode, token string) *Server {
	return newTestServerWithLedger(mode, token, "http://ledger.invalid/v2")
}

func newTestServerWithLedger(mode config.Mode, token, ledgerBase string) *Server {
	cfg := &config.Config{
		Mode: mode, JSONApiBase: ledgerBase,
		DemoWriteToken: token, CETHInstrumentID: "cETH",
	}
	client := ledger.NewClient(cfg, nil)
	engine := workflow.NewEngine(client, map[string]string{
		"operator": "operator", "fund_manager": "fund-manager", "seller": "seller", "buyer": "buyer",
		"uninvolved_lp": "uninvolved-lp", "reg_seller": "reg-seller", "reg_buyer": "reg-buyer",
		"ceth_registry": "ceth-registry",
	})
	engine.ResetSession("test-run")
	return NewServer(client, engine, cfg)
}

func performRequest(t *testing.T, server *Server, method, target, body, authorization string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	if authorization != "" {
		request.Header.Set("Authorization", authorization)
	}
	if method != http.MethodGet && method != http.MethodHead {
		request.Header.Set(localCommandHeader, localCommandHeaderValue)
	}
	response := httptest.NewRecorder()
	server.Handler().ServeHTTP(response, request)
	return response
}

func decodeResponse(t *testing.T, response *httptest.ResponseRecorder, target interface{}) {
	t.Helper()
	if err := json.Unmarshal(response.Body.Bytes(), target); err != nil {
		t.Fatalf("decode response: %v; body=%s", err, response.Body.String())
	}
}
