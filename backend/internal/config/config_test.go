package config

import (
	"strings"
	"testing"
)

func TestNormalizeJSONAPIBaseAddsV2ExactlyOnce(t *testing.T) {
	t.Parallel()

	for input, want := range map[string]string{
		"https://ledger.example":         "https://ledger.example/v2",
		"https://ledger.example/":        "https://ledger.example/v2",
		"https://ledger.example/json/v2": "https://ledger.example/json/v2",
		" http://localhost:7575/v2/ ":    "http://localhost:7575/v2",
	} {
		if got := normalizeJSONAPIBase(input); got != want {
			t.Errorf("normalizeJSONAPIBase(%q) = %q, want %q", input, got, want)
		}
	}
}

func TestValidBindAddressRequiresLocalhostOrIPLiteral(t *testing.T) {
	t.Parallel()

	for _, address := range []string{"127.0.0.1", "0.0.0.0", "::1", "100.64.0.10", "localhost"} {
		if !validBindAddress(address) {
			t.Errorf("expected valid bind address %q", address)
		}
	}
	for _, address := range []string{"", "example.com", "localhost:8080", " 127.0.0.1", "[::1]"} {
		if validBindAddress(address) {
			t.Errorf("expected invalid bind address %q", address)
		}
	}
}

func TestLocalNonLoopbackBindingRequiresStrongAccessToken(t *testing.T) {
	t.Parallel()

	const strongToken = "0123456789abcdef0123456789abcdef"
	for name, testCase := range map[string]struct {
		mode    Mode
		bind    string
		token   string
		wantErr bool
	}{
		"loopback ipv4 open":  {mode: ModeLocal, bind: "127.0.0.1"},
		"loopback ipv6 open":  {mode: ModeLocal, bind: "::1"},
		"localhost open":      {mode: ModeLocal, bind: "localhost"},
		"all interfaces open": {mode: ModeLocal, bind: "0.0.0.0", wantErr: true},
		"tailscale ip open":   {mode: ModeLocal, bind: "100.64.0.10", wantErr: true},
		"all interfaces tokenized": {
			mode: ModeLocal, bind: "0.0.0.0", token: strongToken,
		},
		"devnet fails closed in middleware": {mode: ModeDevNet, bind: "0.0.0.0"},
	} {
		t.Run(name, func(t *testing.T) {
			err := validateAccessBinding(testCase.mode, testCase.bind, testCase.token)
			if (err != nil) != testCase.wantErr {
				t.Fatalf("validateAccessBinding() error = %v, wantErr %t", err, testCase.wantErr)
			}
		})
	}
}

func TestDefaultDARPathTargetsSolumPackage(t *testing.T) {
	t.Parallel()

	if path := defaultDARPath(); !strings.HasSuffix(path, ".daml/dist/solum-canton-0.1.0.dar") {
		t.Fatalf("default DAR path = %q", path)
	}
}
