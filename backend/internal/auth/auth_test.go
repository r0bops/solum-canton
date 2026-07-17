package auth

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
)

func TestPasswordGrantEncodesCredentialsAndCachesToken(t *testing.T) {
	t.Parallel()

	var calls atomic.Int32
	forms := make(chan url.Values, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if err := r.ParseForm(); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		forms <- r.PostForm
		writeTokenResponse(w, jwtWithSub("devnet-user"))
	}))
	defer server.Close()

	provider := NewTokenProvider(GrantPassword, server.URL, "web-client").
		SetUsername("rob+dev@example.com").
		SetPassword("p&ss=word")

	first, err := provider.GetToken()
	if err != nil {
		t.Fatalf("first token: %v", err)
	}
	second, err := provider.GetToken()
	if err != nil {
		t.Fatalf("cached token: %v", err)
	}
	if first != second || calls.Load() != 1 {
		t.Fatalf("token was not cached: first=%q second=%q calls=%d", first, second, calls.Load())
	}
	received := <-forms
	if got := received.Get("username"); got != "rob+dev@example.com" {
		t.Errorf("username = %q", got)
	}
	if got := received.Get("password"); got != "p&ss=word" {
		t.Errorf("password = %q", got)
	}
	if got := received.Get("scope"); got != "openid daml_ledger_api offline_access" {
		t.Errorf("scope = %q", got)
	}
	if got := provider.UserID(); got != "devnet-user" {
		t.Errorf("user id = %q", got)
	}
}

func TestClientCredentialsGrant(t *testing.T) {
	t.Parallel()

	forms := make(chan url.Values, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		forms <- r.PostForm
		writeTokenResponse(w, jwtWithSub("client@clients"))
	}))
	defer server.Close()

	provider := NewTokenProvider(GrantClientCredentials, server.URL, "client-id").
		SetClientSecret("client-secret").
		SetAudience("https://canton.example")
	if _, err := provider.GetToken(); err != nil {
		t.Fatalf("token: %v", err)
	}
	received := <-forms
	if got := received.Get("grant_type"); got != "client_credentials" {
		t.Errorf("grant type = %q", got)
	}
	if got := received.Get("client_secret"); got != "client-secret" {
		t.Errorf("client secret = %q", got)
	}
	if got := received.Get("audience"); got != "https://canton.example" {
		t.Errorf("audience = %q", got)
	}
}

func TestClientCredentialsRequiresAudience(t *testing.T) {
	t.Parallel()

	provider := NewTokenProvider(GrantClientCredentials, "https://auth.example/token", "client-id").
		SetClientSecret("secret")
	if _, err := provider.GetToken(); err == nil {
		t.Fatal("expected missing audience error")
	}
}

func TestTokenResponseRequiresAccessTokenAndExpiry(t *testing.T) {
	t.Parallel()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"expires_in":3600}`))
	}))
	defer server.Close()

	provider := NewTokenProvider(GrantPassword, server.URL, "client").
		SetUsername("user").
		SetPassword("password")
	if _, err := provider.GetToken(); err == nil {
		t.Fatal("expected missing access token error")
	}
}

func TestTokenResponseRequiresJWTSubject(t *testing.T) {
	t.Parallel()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeTokenResponse(w, "opaque-token")
	}))
	defer server.Close()

	provider := NewTokenProvider(GrantPassword, server.URL, "client").
		SetUsername("user").
		SetPassword("password")
	if _, err := provider.GetToken(); err == nil {
		t.Fatal("expected missing JWT subject error")
	}
}

func writeTokenResponse(w http.ResponseWriter, token string) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(tokenResponse{AccessToken: token, ExpiresIn: 3600})
}

func jwtWithSub(sub string) string {
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none"}`))
	payload, _ := json.Marshal(map[string]string{"sub": sub})
	return header + "." + base64.RawURLEncoding.EncodeToString(payload) + ".signature"
}
