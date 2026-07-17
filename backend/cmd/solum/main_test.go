package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"solum-canton/backend/internal/auth"
	"solum-canton/backend/internal/config"
	"solum-canton/backend/internal/ledger"
)

func TestBuildTokenProviderUsesAuth0ClientCredentials(t *testing.T) {
	t.Parallel()

	provider := buildTokenProvider(&config.Config{
		KeycloakTokenURL: "https://tenant.example/oauth/token",
		ClientID:         "unused-web-client",
		ClientSecret:     "preferred-secret",
		DevNetUsername:   "ledger-client@clients",
		DevNetPassword:   "legacy-secret",
		Auth0Audience:    "https://canton.example",
	})
	if provider.GrantType != auth.GrantClientCredentials {
		t.Fatalf("grant = %q", provider.GrantType)
	}
	if provider.ClientID != "ledger-client" {
		t.Errorf("client id = %q", provider.ClientID)
	}
	if provider.ClientSecret != "preferred-secret" {
		t.Errorf("client secret did not prefer CLIENT_SECRET")
	}
	if provider.Audience != "https://canton.example" {
		t.Errorf("audience = %q", provider.Audience)
	}
}

func TestBootstrapLocalDARUploadsExactFile(t *testing.T) {
	t.Parallel()

	wantDAR := []byte("test-dar-archive")
	darPath := filepath.Join(t.TempDir(), "solum.dar")
	if err := os.WriteFile(darPath, wantDAR, 0o600); err != nil {
		t.Fatal(err)
	}
	received := make(chan []byte, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/v2/dars" || r.URL.Query().Get("vetAllPackages") != "true" {
			http.Error(w, "unexpected DAR request", http.StatusBadRequest)
			return
		}
		body, _ := io.ReadAll(r.Body)
		received <- body
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer server.Close()

	client := ledger.NewClient(&config.Config{Mode: config.ModeLocal, JSONApiBase: server.URL + "/v2"}, nil)
	if err := bootstrapDAR(config.ModeLocal, darPath, client); err != nil {
		t.Fatalf("bootstrap DAR: %v", err)
	}
	if got := <-received; string(got) != string(wantDAR) {
		t.Fatalf("uploaded DAR = %q", got)
	}
}

func TestBootstrapLocalDARFailsClearlyWhenMissingOrEmpty(t *testing.T) {
	t.Parallel()

	client := ledger.NewClient(&config.Config{Mode: config.ModeLocal, JSONApiBase: "http://ledger.invalid/v2"}, nil)
	if err := bootstrapDAR(config.ModeLocal, filepath.Join(t.TempDir(), "missing.dar"), client); err == nil {
		t.Fatal("expected missing DAR error")
	}
	empty := filepath.Join(t.TempDir(), "empty.dar")
	if err := os.WriteFile(empty, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := bootstrapDAR(config.ModeLocal, empty, client); err == nil {
		t.Fatal("expected empty DAR error")
	}
}

func TestBootstrapDARNeverUploadsInDevNet(t *testing.T) {
	t.Parallel()

	client := ledger.NewClient(&config.Config{Mode: config.ModeDevNet, JSONApiBase: "http://ledger.invalid/v2"}, nil)
	if err := bootstrapDAR(config.ModeDevNet, filepath.Join(t.TempDir(), "missing.dar"), client); err != nil {
		t.Fatalf("DevNet bootstrap attempted local DAR access: %v", err)
	}
}

func TestBuildTokenProviderUsesPasswordGrantForUserIdentity(t *testing.T) {
	t.Parallel()

	provider := buildTokenProvider(&config.Config{
		KeycloakTokenURL: "https://keycloak.example/token",
		ClientID:         "web-client",
		DevNetUsername:   "user@example.com",
		DevNetPassword:   "password",
	})
	if provider.GrantType != auth.GrantPassword {
		t.Fatalf("grant = %q", provider.GrantType)
	}
	if provider.ClientID != "web-client" || provider.Username != "user@example.com" {
		t.Fatalf("unexpected password provider: client=%q user=%q", provider.ClientID, provider.Username)
	}
}
