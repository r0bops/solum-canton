package auth

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

type TokenProvider struct {
	TokenURL string
	ClientID string
	Username string
	Password string

	mu          sync.Mutex
	accessToken string
	expiresAt   time.Time
}

func NewTokenProvider(tokenURL, clientID, username, password string) *TokenProvider {
	return &TokenProvider{
		TokenURL: tokenURL,
		ClientID: clientID,
		Username: username,
		Password: password,
	}
}

func (p *TokenProvider) GetToken() (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()

	if time.Now().Add(30 * time.Second).Before(p.expiresAt) {
		return p.accessToken, nil
	}

	return p.refresh()
}

func (p *TokenProvider) refresh() (string, error) {
	body := fmt.Sprintf(
		"grant_type=password&client_id=%s&username=%s&password=%s&scope=openid%%20daml_ledger_api%%20offline_access",
		p.ClientID, p.Username, p.Password,
	)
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

	if resp.StatusCode != 200 {
		b, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("token request failed: %d %s", resp.StatusCode, string(b))
	}

	var tr tokenResponse
	if err := json.NewDecoder(resp.Body).Decode(&tr); err != nil {
		return "", fmt.Errorf("decode token: %w", err)
	}

	p.accessToken = tr.AccessToken
	p.expiresAt = time.Now().Add(time.Duration(tr.ExpiresIn) * time.Second)
	return p.accessToken, nil
}

type tokenResponse struct {
	AccessToken string `json:"access_token"`
	ExpiresIn   int    `json:"expires_in"`
}
