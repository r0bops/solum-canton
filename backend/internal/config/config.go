package config

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strconv"
	"strings"
)

type Mode string

const (
	ModeLocal  Mode = "local"
	ModeDevNet Mode = "devnet"
)

type Config struct {
	Mode Mode

	// gRPC (go-daml primary path)
	GrpcAddress string

	// JSON API v2 (party mgmt, DAR ops, interface-filtered ACS)
	JSONApiBase string

	// Auth (devnet only)
	KeycloakTokenURL string
	ClientID         string
	ClientSecret     string
	DevNetUsername    string
	DevNetPassword    string
	Auth0Audience    string

	// Parties (devnet: loaded from file; local: auto-allocated)
	PartiesFile string

	// cETH registry (devnet — optional)
	CETHRegistryBase string
	CETHAdminParty   string
	CETHInstrumentID string

	// HTTP server
	Port int

	// Package ID (populated at boot)
	PackageID string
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
	// ParticipantSuffix is the participant suffix shared by all parties on sandbox.
	ParticipantSuffix string `json:"participant_suffix"`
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
	cfg := &Config{
		Mode:         Mode(mode),
		GrpcAddress:  envDefault("GRPC_LEDGER_ADDR", "localhost:6865"),
		JSONApiBase:  envDefault("JSON_API_BASE", "http://localhost:7575/v2"),
		Port:         envInt("PORT", 8080),
		PartiesFile:  envDefault("PARTIES_FILE", "config/parties.json"),
		CETHInstrumentID: envDefault("CETH_INSTRUMENT_ID", "cETH"),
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
		cfg.GrpcAddress = requireEnv("GRPC_LEDGER_ADDR")
		cfg.JSONApiBase = strings.TrimRight(requireEnv("JSON_API_BASE"), "/") + "/v2"
	}
	log.Printf("ledger mode: %s, gRPC: %s, JSON API: %s", cfg.Mode, cfg.GrpcAddress, cfg.JSONApiBase)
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