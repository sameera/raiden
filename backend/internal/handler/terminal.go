package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/url"

	"github.com/aws/aws-lambda-go/events"
)

// Terminal sign-in (epic #362, story #367). A tool signs in with GitHub's device flow through the
// team's second, read-only App and renews the sign-in with GitHub itself. The backend only tells the
// tool which App that is, and asks GitHub whether that App issued the token of a save.

// savesUpdates says the App for terminals is fully set up.
func (a *AuthConfig) savesUpdates() bool {
	return a != nil && a.TerminalClientID != "" && a.TerminalClientSecret != ""
}

// terminalSetup answers the public ID of the App for terminals, and no other setting. It needs no
// sign-in and, like a save, serves no browser page.
func (h *Handler) terminalSetup(req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	switch {
	case !h.Auth.savesUpdates():
		return failWith(errSavingNotSetUp, nil)
	case namesOrigin(req):
		return failWith(errBrowser, nil)
	}
	return respond(http.StatusOK, map[string]string{"clientId": h.Auth.TerminalClientID})
}

// terminalToken asks GitHub whether the App for terminals issued the token. Every token GitHub does
// not know for that App is a missing sign-in. Rejected App settings and outages are not.
func (a *AuthConfig) terminalToken(ctx context.Context, token string) *syncError {
	body, _ := json.Marshal(map[string]string{"access_token": token})
	address := a.apiURL() + "/applications/" + url.PathEscape(a.TerminalClientID) + "/token"
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, address, bytes.NewReader(body))
	if err != nil {
		return errGitHub
	}
	r.SetBasicAuth(a.TerminalClientID, a.TerminalClientSecret)
	r.Header.Set("content-type", "application/json")
	r.Header.Set("accept", "application/vnd.github+json")
	res, err := a.client().Do(r)
	if err != nil {
		slog.WarnContext(ctx, "GitHub token check request failed")
		return errGitHub
	}
	defer res.Body.Close()
	switch {
	case res.StatusCode == http.StatusNotFound:
		return errSignInNeeded
	case res.StatusCode == http.StatusUnauthorized:
		slog.ErrorContext(ctx, "GitHub rejected the settings of the App for terminals")
		return errSavingNotSetUp
	case res.StatusCode == http.StatusTooManyRequests ||
		(res.StatusCode == http.StatusForbidden && (res.Header.Get("x-ratelimit-remaining") == "0" || res.Header.Get("retry-after") != "")):
		return errRateLimit
	case res.StatusCode != http.StatusOK:
		slog.WarnContext(ctx, "GitHub token check returned an unusable response", "status", res.StatusCode)
		return errGitHub
	}
	var out struct {
		App struct {
			ClientID string `json:"client_id"`
		} `json:"app"`
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if err != nil || json.Unmarshal(raw, &out) != nil || out.App.ClientID == "" {
		return errGitHub
	}
	if out.App.ClientID != a.TerminalClientID {
		return errSignInNeeded
	}
	return nil
}
