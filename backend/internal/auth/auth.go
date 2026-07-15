package auth

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type GrantType string

const (
	GrantPassword          GrantType = "password"
	GrantClientCredentials GrantType = "client_credentials"
)

type TokenProvider struct {
	GrantType    GrantType
	TokenURL     string
	ClientID     string
	ClientSecret string // client_credentials only
	Username     string // password grant only
	Password     string // password grant or client_secret for client_credentials
	Audience     string // client_credentials only
	Scope        string

	mu          sync.Mutex
	accessToken string
	expiresAt   time.Time
	userID      string
}

func NewTokenProvider(grant GrantType, tokenURL, clientID string) *TokenProvider {
	return &TokenProvider{
		GrantType: grant,
		TokenURL:  tokenURL,
		ClientID:  clientID,
	}
}

func (p *TokenProvider) SetClientSecret(s string) *TokenProvider { p.ClientSecret = s; return p }
func (p *TokenProvider) SetUsername(s string) *TokenProvider     { p.Username = s; return p }
func (p *TokenProvider) SetPassword(s string) *TokenProvider     { p.Password = s; return p }
func (p *TokenProvider) SetAudience(s string) *TokenProvider     { p.Audience = s; return p }
func (p *TokenProvider) SetScope(s string) *TokenProvider        { p.Scope = s; return p }

func (p *TokenProvider) GetToken() (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()

	if time.Now().Add(30 * time.Second).Before(p.expiresAt) {
		return p.accessToken, nil
	}

	return p.refresh()
}

func (p *TokenProvider) UserID() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.userID
}

func (p *TokenProvider) refresh() (string, error) {
	var body string
	switch p.GrantType {
	case GrantClientCredentials:
		data := url.Values{}
		data.Set("grant_type", "client_credentials")
		data.Set("client_id", p.ClientID)
		data.Set("client_secret", p.ClientSecret)
		data.Set("audience", p.Audience)
		body = data.Encode()
	case GrantPassword:
		sc := p.Scope
		if sc == "" {
			sc = "openid daml_ledger_api offline_access"
		}
		data := url.Values{}
		data.Set("grant_type", "password")
		data.Set("client_id", p.ClientID)
		data.Set("username", p.Username)
		data.Set("password", p.Password)
		data.Set("scope", sc)
		body = data.Encode()
	default:
		return "", fmt.Errorf("unsupported grant type: %s", p.GrantType)
	}

	req, err := http.NewRequest("POST", p.TokenURL, bytes.NewBufferString(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 {
		return "", fmt.Errorf("token request failed: %d %s", resp.StatusCode, string(respBody))
	}

	var tr tokenResponse
	if err := json.Unmarshal(respBody, &tr); err != nil {
		return "", fmt.Errorf("decode token: %w", err)
	}

	p.accessToken = tr.AccessToken
	p.expiresAt = time.Now().Add(time.Duration(tr.ExpiresIn) * time.Second)

	if p.userID == "" {
		p.userID = subFromJWT(tr.AccessToken)
	}

	return p.accessToken, nil
}

type tokenResponse struct {
	AccessToken string `json:"access_token"`
	ExpiresIn   int    `json:"expires_in"`
}

func subFromJWT(token string) string {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return ""
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return ""
	}
	var claims struct {
		Sub string `json:"sub"`
	}
	if json.Unmarshal(payload, &claims) != nil {
		return ""
	}
	return claims.Sub
}