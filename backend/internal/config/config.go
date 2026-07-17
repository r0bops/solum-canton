package config

import (
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"
)

type Mode string

const (
	ModeLocal  Mode = "local"
	ModeDevNet Mode = "devnet"
)

type Config struct {
	Mode Mode

	// JSON API v2 is the integration harness's only ledger transport.
	JSONApiBase string

	// Auth (devnet only)
	KeycloakTokenURL string
	ClientID         string
	ClientSecret     string
	DevNetUsername   string
	DevNetPassword   string
	Auth0Audience    string

	// Closed-simulation protection. Local mode is open only when it is bound to
	// loopback and this token is empty. Any configured token is enforced, and a
	// non-loopback local bind is rejected unless a strong token is configured.
	// DevNet sensitive reads and writes fail closed when the token is empty.
	DemoWriteToken string

	// Local-only DAR bootstrap. DevNet package uploads are always manual.
	DARPath string

	// Parties (devnet: loaded from file; local: auto-allocated)
	PartiesFile string

	// cETH registry (devnet — optional)
	CETHRegistryBase string
	CETHAdminParty   string
	CETHInstrumentID string

	// HTTP server
	BindAddress string
	Port        int
}

// Party holds a known party identity.
type Party struct {
	Key  string `json:"key"`
	ID   string `json:"id"`
	Role string `json:"role"`
}

// PartiesConfig maps logical party keys to full Canton party IDs.
type PartiesConfig struct {
	Parties []Party `json:"parties"`
}

func (pc PartiesConfig) Get(key string) (Party, bool) {
	for _, p := range pc.Parties {
		if p.Key == key {
			return p, true
		}
	}
	return Party{}, false
}

func Load() *Config {
	mode := os.Getenv("LEDGER_MODE")
	if mode == "" {
		mode = "local"
	}
	if Mode(mode) != ModeLocal && Mode(mode) != ModeDevNet {
		log.Fatalf("invalid LEDGER_MODE %q: expected local or devnet", mode)
	}
	cfg := &Config{
		Mode:             Mode(mode),
		JSONApiBase:      normalizeJSONAPIBase(envDefault("JSON_API_BASE", "http://localhost:7575/v2")),
		DemoWriteToken:   os.Getenv("DEMO_WRITE_TOKEN"),
		DARPath:          envDefault("DAR_PATH", defaultDARPath()),
		BindAddress:      envDefault("BIND_ADDRESS", "127.0.0.1"),
		Port:             envInt("PORT", 8080),
		PartiesFile:      envDefault("PARTIES_FILE", "config/parties.json"),
		CETHInstrumentID: envDefault("CETH_INSTRUMENT_ID", "cETH"),
	}
	if cfg.Port < 1 || cfg.Port > 65535 {
		log.Fatalf("PORT must be between 1 and 65535")
	}
	if !validBindAddress(cfg.BindAddress) {
		log.Fatal("BIND_ADDRESS must be localhost or an IP address")
	}
	if cfg.DemoWriteToken != "" && len(cfg.DemoWriteToken) < 32 {
		log.Fatal("DEMO_WRITE_TOKEN must contain at least 32 characters")
	}
	if strings.IndexFunc(cfg.DemoWriteToken, unicode.IsSpace) >= 0 {
		log.Fatal("DEMO_WRITE_TOKEN must not contain whitespace")
	}
	if err := validateAccessBinding(cfg.Mode, cfg.BindAddress, cfg.DemoWriteToken); err != nil {
		log.Fatal(err)
	}
	if cfg.Mode == ModeDevNet {
		cfg.KeycloakTokenURL = requireEnv("KEYCLOAK_TOKEN_URL")
		cfg.ClientID = requireEnv("CLIENT_ID")
		cfg.ClientSecret = os.Getenv("CLIENT_SECRET")
		cfg.DevNetUsername = requireEnv("DEVNET_USERNAME")
		cfg.DevNetPassword = requireEnv("DEVNET_PASSWORD")
		cfg.Auth0Audience = os.Getenv("AUTH0_AUDIENCE")
		cfg.CETHRegistryBase = os.Getenv("CETH_REGISTRY_BASE")
		cfg.CETHAdminParty = os.Getenv("CETH_ADMIN_PARTY")
		cfg.JSONApiBase = normalizeJSONAPIBase(requireEnv("JSON_API_BASE"))
		validateHTTPSURL("KEYCLOAK_TOKEN_URL", cfg.KeycloakTokenURL)
		validateHTTPSURL("JSON_API_BASE", cfg.JSONApiBase)
	}
	log.Printf("ledger mode: %s, JSON API: %s", cfg.Mode, cfg.JSONApiBase)
	return cfg
}

func LoadParties(path string) (PartiesConfig, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return PartiesConfig{}, fmt.Errorf("read parties file: %w", err)
	}
	var pc PartiesConfig
	if err := json.Unmarshal(data, &pc); err != nil {
		return PartiesConfig{}, fmt.Errorf("parse parties file: %w", err)
	}
	return pc, nil
}

func envDefault(key, def string) string {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	return v
}

func requireEnv(key string) string {
	v := os.Getenv(key)
	if v == "" {
		log.Fatalf("required env %s not set", key)
	}
	return v
}

func envInt(key string, def int) int {
	v := os.Getenv(key)
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		log.Fatalf("invalid %s: %v", key, err)
	}
	return n
}

func normalizeJSONAPIBase(raw string) string {
	base := strings.TrimRight(strings.TrimSpace(raw), "/")
	if !strings.HasSuffix(base, "/v2") {
		base += "/v2"
	}
	return base
}

func validateHTTPSURL(name, raw string) {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" {
		log.Fatalf("%s must be an absolute HTTPS URL", name)
	}
}

func validBindAddress(raw string) bool {
	return raw == "localhost" || net.ParseIP(raw) != nil
}

func validateAccessBinding(mode Mode, bindAddress, accessToken string) error {
	if mode != ModeLocal || accessToken != "" || isLoopbackBindAddress(bindAddress) {
		return nil
	}
	return fmt.Errorf("DEMO_WRITE_TOKEN is required when local BIND_ADDRESS is not loopback")
}

func isLoopbackBindAddress(raw string) bool {
	if raw == "localhost" {
		return true
	}
	ip := net.ParseIP(raw)
	return ip != nil && ip.IsLoopback()
}

func defaultDARPath() string {
	const relativeDAR = ".daml/dist/solum-canton-0.1.0.dar"
	candidates := []string{relativeDAR, filepath.Join("..", relativeDAR)}
	for _, candidate := range candidates {
		info, err := os.Stat(candidate)
		if err == nil && info.Mode().IsRegular() {
			return filepath.Clean(candidate)
		}
	}
	return relativeDAR
}
