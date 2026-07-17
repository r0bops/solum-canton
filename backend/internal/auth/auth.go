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

const maxTokenResponseBytes = 1 << 20

type GrantType string

const (
	GrantPassword          GrantType = "password"
	GrantClientCredentials GrantType = "client_credentials"
)

type TokenProvider struct {
	GrantType    GrantType
	TokenURL     string
	ClientID     string
	ClientSecret string
	Username     string
	Password     string
	Audience     string
	Scope        string

	httpClient  *http.Client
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
		httpClient: &http.Client{
			Timeout: 15 * time.Second,
			CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

func (p *TokenProvider) SetClientSecret(s string) *TokenProvider {
	p.ClientSecret = s
	return p
}

func (p *TokenProvider) SetUsername(s string) *TokenProvider {
	p.Username = s
	return p
}

func (p *TokenProvider) SetPassword(s string) *TokenProvider {
	p.Password = s
	return p
}

func (p *TokenProvider) SetAudience(s string) *TokenProvider {
	p.Audience = s
	return p
}

func (p *TokenProvider) SetScope(s string) *TokenProvider {
	p.Scope = s
	return p
}

func (p *TokenProvider) GetToken() (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()

	if p.accessToken != "" && time.Now().Add(30*time.Second).Before(p.expiresAt) {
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
	data, err := p.formValues()
	if err != nil {
		return "", err
	}

	req, err := http.NewRequest(http.MethodPost, p.TokenURL, bytes.NewBufferString(data.Encode()))
	if err != nil {
		return "", fmt.Errorf("create token request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")

	resp, err := p.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, maxTokenResponseBytes+1))
	if err != nil {
		return "", fmt.Errorf("read token response: %w", err)
	}
	if len(respBody) > maxTokenResponseBytes {
		return "", fmt.Errorf("token response exceeds %d bytes", maxTokenResponseBytes)
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("token request failed: %d %s", resp.StatusCode, truncate(string(respBody), 512))
	}

	var tr tokenResponse
	if err := json.Unmarshal(respBody, &tr); err != nil {
		return "", fmt.Errorf("decode token: %w", err)
	}
	if tr.AccessToken == "" {
		return "", fmt.Errorf("token response did not include access_token")
	}
	if tr.ExpiresIn <= 0 {
		return "", fmt.Errorf("token response included invalid expires_in")
	}

	userID := subFromJWT(tr.AccessToken)
	if userID == "" {
		return "", fmt.Errorf("access token does not contain a usable sub claim")
	}
	if p.userID != "" && p.userID != userID {
		return "", fmt.Errorf("access token subject changed during refresh")
	}

	p.accessToken = tr.AccessToken
	p.expiresAt = time.Now().Add(time.Duration(tr.ExpiresIn) * time.Second)
	p.userID = userID
	return p.accessToken, nil
}

func (p *TokenProvider) formValues() (url.Values, error) {
	if strings.TrimSpace(p.TokenURL) == "" {
		return nil, fmt.Errorf("token URL is required")
	}
	if strings.TrimSpace(p.ClientID) == "" {
		return nil, fmt.Errorf("OAuth client ID is required")
	}

	data := url.Values{}
	switch p.GrantType {
	case GrantClientCredentials:
		if p.ClientSecret == "" {
			return nil, fmt.Errorf("OAuth client secret is required for client_credentials")
		}
		if p.Audience == "" {
			return nil, fmt.Errorf("OAuth audience is required for client_credentials")
		}
		data.Set("grant_type", string(GrantClientCredentials))
		data.Set("client_id", p.ClientID)
		data.Set("client_secret", p.ClientSecret)
		data.Set("audience", p.Audience)
		if p.Scope != "" {
			data.Set("scope", p.Scope)
		}
	case GrantPassword:
		if p.Username == "" || p.Password == "" {
			return nil, fmt.Errorf("OAuth username and password are required for password grant")
		}
		scope := p.Scope
		if scope == "" {
			scope = "openid daml_ledger_api offline_access"
		}
		data.Set("grant_type", string(GrantPassword))
		data.Set("client_id", p.ClientID)
		data.Set("username", p.Username)
		data.Set("password", p.Password)
		data.Set("scope", scope)
	default:
		return nil, fmt.Errorf("unsupported grant type: %s", p.GrantType)
	}
	return data, nil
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

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "..."
}
