package handler

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-lambda-go/events"
)

// Epic #362, story #367: a terminal tool signs in to Raiden once.

const (
	terminalID     = "Iv23.terminal"
	terminalSecret = "terminal-app-private"
	setupPath      = "/updates/sign-in"
	dailyPage      = "docs/setup/daily-updates.md"
	appGuide       = "docs/setup/github-app.md"
)

func setupReq(method string) events.APIGatewayV2HTTPRequest {
	r := req(method, setupPath)
	r.Headers = map[string]string{}
	return r
}

// docSection returns the text under the first heading that holds the given words.
func docSection(t *testing.T, path, heading string) string {
	t.Helper()
	lines := strings.Split(readDoc(t, path), "\n")
	for i, line := range lines {
		if !strings.HasPrefix(line, "#") || !strings.Contains(line, heading) {
			continue
		}
		level := strings.Index(line, " ")
		end := i + 1
		fenced := false
		for ; end < len(lines); end++ {
			if strings.HasPrefix(lines[end], "```") {
				fenced = !fenced
			}
			if n := strings.Index(lines[end], " "); !fenced && strings.HasPrefix(lines[end], "#") && n <= level {
				break
			}
		}
		return strings.Join(lines[i+1:end], "\n")
	}
	t.Fatalf("%s has no section %q", path, heading)
	return ""
}

func flatten(s string) string { return strings.Join(strings.Fields(s), " ") }

// terminalGitHub plays GitHub's device flow and token renewal for the terminal App, with a clock.
// An access token lives 8 hours, and a renewal token works once.
type terminalGitHub struct {
	now      time.Time
	approved bool
	revoked  bool
	issued   int
	access   map[string]time.Time
	renewal  map[string]time.Time
	forms    []url.Values
}

func newTerminalGitHub() *terminalGitHub {
	return &terminalGitHub{now: time.Date(2026, 12, 24, 9, 0, 0, 0, time.UTC),
		access: map[string]time.Time{}, renewal: map[string]time.Time{}}
}

func (g *terminalGitHub) valid(token string) bool {
	expires, ok := g.access[token]
	return ok && !g.revoked && g.now.Before(expires)
}

func (g *terminalGitHub) pair() map[string]any {
	g.issued++
	access, renewal := "ghu_"+strconv.Itoa(g.issued), "ghr_"+strconv.Itoa(g.issued)
	g.access = map[string]time.Time{access: g.now.Add(8 * time.Hour)}
	g.renewal = map[string]time.Time{renewal: g.now.AddDate(0, 6, 0)}
	return map[string]any{"access_token": access, "refresh_token": renewal, "expires_in": 28800}
}

// post answers one of the two requests the tool sends to github.com.
func (g *terminalGitHub) post(path string, form url.Values) map[string]any {
	g.forms = append(g.forms, form)
	switch {
	case form.Get("client_id") != terminalID:
		return map[string]any{"error": "incorrect_client_credentials"}
	case path == "/login/device/code":
		return map[string]any{"device_code": "device", "user_code": "ABCD-1234", "interval": 5,
			"verification_uri": "https://github.com/login/device"}
	case form.Get("grant_type") == "urn:ietf:params:oauth:grant-type:device_code":
		if !g.approved {
			return map[string]any{"error": "authorization_pending"}
		}
		return g.pair()
	case form.Get("grant_type") == "refresh_token":
		expires, ok := g.renewal[form.Get("refresh_token")]
		if !ok || g.revoked || !g.now.Before(expires) {
			return map[string]any{"error": "bad_refresh_token"}
		}
		return g.pair()
	}
	return map[string]any{"error": "unsupported_grant_type"}
}

// terminalTool follows the published steps and nothing else: it is given only the backend.
type terminalTool struct {
	rig             *updateRig
	gh              *terminalGitHub
	clientID        string
	access, renewal string
	lapses          time.Time
	signIns         int
}

func newTerminalTool(t *testing.T) *terminalTool {
	t.Helper()
	gh := newTerminalGitHub()
	rig := newUpdateRig(t)
	rig.gh.issuedToken = gh.valid
	return &terminalTool{rig: rig, gh: gh}
}

func (tool *terminalTool) keep(t *testing.T, answer map[string]any) {
	t.Helper()
	access, ok := answer["access_token"].(string)
	if !ok {
		t.Fatalf("GitHub refused: %v", answer)
	}
	tool.access, tool.renewal = access, answer["refresh_token"].(string)
	tool.lapses = tool.gh.now.Add(8 * time.Hour)
}

func (tool *terminalTool) signIn(t *testing.T) {
	t.Helper()
	tool.signIns++
	status, got := tool.rig.send(t, setupReq("GET"))
	if status != http.StatusOK {
		t.Fatalf("setup request: %d %v", status, got)
	}
	tool.clientID = got["clientId"].(string)
	code := tool.gh.post("/login/device/code", url.Values{"client_id": {tool.clientID}})
	form := url.Values{"client_id": {tool.clientID}, "device_code": {code["device_code"].(string)},
		"grant_type": {"urn:ietf:params:oauth:grant-type:device_code"}}
	if first := tool.gh.post("/login/oauth/access_token", form); first["error"] != "authorization_pending" {
		t.Fatalf("before approval: %v", first)
	}
	tool.gh.approved = true
	tool.keep(t, tool.gh.post("/login/oauth/access_token", form))
}

// save renews a lapsed access token first, as the page says, and then saves.
func (tool *terminalTool) save(t *testing.T, day string) (int, map[string]any) {
	t.Helper()
	if !tool.gh.now.Before(tool.lapses) {
		answer := tool.gh.post("/login/oauth/access_token", url.Values{"client_id": {tool.clientID},
			"grant_type": {"refresh_token"}, "refresh_token": {tool.renewal}})
		if answer["error"] == nil {
			tool.keep(t, answer)
		}
	}
	r := updateReq(updateJSON(update(map[string]any{"day": day})))
	r.Headers["authorization"] = "Bearer " + tool.access
	return tool.rig.send(t, r)
}

func TestTerminalSignIn(t *testing.T) {
	t.Run("signs in from the backend's address, approves on GitHub and saves as that engineer (362:G15)", func(t *testing.T) {
		tool := newTerminalTool(t)
		tool.signIn(t)
		status, got := tool.save(t, "2026-12-24")
		if status != http.StatusOK || got["engineer"] != "ada" || tool.rig.only(t).Attrs["engineer"] != "U_ada" {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("saves on each of the next 30 days after one sign-in (362:G16)", func(t *testing.T) {
		tool := newTerminalTool(t)
		tool.signIn(t)
		for i := 0; i <= 30; i++ {
			day := tool.gh.now.Format(time.DateOnly)
			if status, got := tool.save(t, day); status != http.StatusOK {
				t.Fatalf("day %d: %d %v", i, status, got)
			}
			tool.gh.now = tool.gh.now.Add(24 * time.Hour)
		}
		if tool.signIns != 1 || len(tool.rig.kept(7)) != 31 {
			t.Errorf("sign-ins %d, kept %d", tool.signIns, len(tool.rig.kept(7)))
		}
	})

	t.Run("answers that a sign-in is needed once the sign-in is revoked (362:G10, 362:G18)", func(t *testing.T) {
		tool := newTerminalTool(t)
		tool.signIn(t)
		tool.gh.revoked = true
		status, got := tool.save(t, "2026-12-24")
		if !refusedWith(status, got, http.StatusUnauthorized, "sign-in-needed") || tool.rig.store.calls != 0 {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("the page gives the sign-in and renewal steps in order (362:G16, 362:G26)", func(t *testing.T) {
		page := flatten(docSection(t, dailyPage, "Sign in"))
		at := 0
		for _, want := range []string{"GET " + setupPath, "https://github.com/login/device/code", "user_code", "verification_uri",
			"https://github.com/login/oauth/access_token", "urn:ietf:params:oauth:grant-type:device_code",
			"authorization_pending", "slow_down", "expired_token", "access_denied", "grant_type=refresh_token"} {
			i := strings.Index(page[at:], want)
			if i < 0 {
				t.Fatalf("the sign-in steps lack %q after position %d", want, at)
			}
			at += i
		}
		for _, want := range []string{"8 hours", "6 months", "before you use the new", "one copy", "only the engineer can read",
			"only when GitHub refuses the renewal"} {
			if !strings.Contains(page, want) {
				t.Errorf("the sign-in steps lack %q", want)
			}
		}
	})

	t.Run("the published steps ask for no personal access token and no client secret (362:G19)", func(t *testing.T) {
		steps := docSection(t, dailyPage, "Sign in")
		for _, bad := range []string{"client_secret", "GITHUB_CLIENT_SECRET", "GITHUB_TERMINAL_CLIENT_SECRET"} {
			if strings.Contains(steps, bad) {
				t.Errorf("the sign-in steps send %q", bad)
			}
		}
		if !strings.Contains(flatten(steps), "You need no client secret and no personal access token") {
			t.Error("the sign-in steps do not say what is not needed")
		}
		tool := newTerminalTool(t)
		tool.signIn(t)
		tool.gh.now = tool.gh.now.Add(24 * time.Hour)
		tool.save(t, "2026-12-25")
		for _, form := range tool.gh.forms {
			if form.Has("client_secret") {
				t.Errorf("a step sent a client secret: %v", form)
			}
		}
	})

	t.Run("the page warns against a code you did not ask for and says how to revoke (362:G26)", func(t *testing.T) {
		page := flatten(readDoc(t, dailyPage))
		for _, want := range []string{"Never approve a code you did not ask for", "Authorized GitHub Apps", "Revoke",
			"`saving-not-set-up`", "Do not release or update a deployed backend"} {
			if !strings.Contains(page, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})
}

func TestTerminalAppCheck(t *testing.T) {
	t.Run("asks GitHub whether the terminal App issued the sign-in, before using it (362:G17)", func(t *testing.T) {
		rig := newUpdateRig(t)
		if status, got := rig.save(t, update()); status != http.StatusOK {
			t.Fatalf("%d %v", status, got)
		}
		want := appCheck{method: "POST", path: "/applications/" + terminalID + "/token", user: terminalID,
			password: terminalSecret, token: updateToken, order: 0}
		if !reflect.DeepEqual(rig.gh.checks, []appCheck{want}) {
			t.Errorf("checks %+v", rig.gh.checks)
		}
	})

	for name, answer := range map[string]struct {
		status int
		body   string
	}{
		"a token GitHub does not know for the App":      {404, `{"message":"Not Found"}`},
		"a token GitHub says another App issued":        {200, `{"app":{"client_id":"Iv1.x"}}`},
		"the web view's sign-in, a PAT or the gh CLI's": {404, ``},
	} {
		t.Run("refuses "+name+" as a missing sign-in (362:G17)", func(t *testing.T) {
			rig := newUpdateRig(t)
			rig.gh.checkStatus, rig.gh.checkRaw = answer.status, answer.body
			status, got := rig.save(t, update())
			if !refusedWith(status, got, http.StatusUnauthorized, "sign-in-needed") || rig.store.calls != 0 || len(rig.gh.queries) != 0 {
				t.Errorf("%d %v, store %d, queries %v", status, got, rig.store.calls, rig.gh.queries)
			}
		})
	}

	t.Run("property: only a sign-in the terminal App issued saves (362:G17)", func(t *testing.T) {
		check(t, func(other string, ours bool) bool {
			rig := newUpdateRig(t)
			issuer := terminalID
			if !ours {
				issuer = "Iv1." + other
			}
			body, _ := json.Marshal(map[string]any{"app": map[string]any{"client_id": issuer}})
			rig.gh.checkRaw = string(body)
			status, _ := rig.save(t, update())
			want := issuer == terminalID
			return (status == http.StatusOK) == want && (len(rig.kept(7)) == 1) == want
		})
	})

	for _, c := range []struct {
		name   string
		status int
		header map[string]string
		body   string
		want   int
		reason string
	}{
		{"an outage", 503, nil, "", 502, "github-unavailable"},
		{"an unreadable answer", 200, nil, "<html>", 502, "github-unavailable"},
		{"an answer that names no App", 200, nil, "{}", 502, "github-unavailable"},
		{"a forbidden check", 403, nil, "", 502, "github-unavailable"},
		{"a rejected request", 422, nil, "", 502, "github-unavailable"},
		{"the rate limit", 403, map[string]string{"x-ratelimit-remaining": "0"}, "", 429, "rate-limit"},
		{"too many requests", 429, nil, "", 429, "rate-limit"},
		{"rejected App settings", 401, nil, `{"message":"Bad credentials"}`, 503, "saving-not-set-up"},
	} {
		t.Run(c.name+" at the App check is not a missing sign-in (362:G18, 362:G27)", func(t *testing.T) {
			logs := captureLogs(t)
			rig := newUpdateRig(t)
			rig.gh.checkStatus, rig.gh.header, rig.gh.checkRaw = c.status, c.header, c.body
			status, got := rig.save(t, update())
			if !refusedWith(status, got, c.want, c.reason) || rig.store.calls != 0 {
				t.Errorf("%d %v, store %d", status, got, rig.store.calls)
			}
			if strings.Contains(logs.String(), terminalSecret) || strings.Contains(logs.String(), updateToken) {
				t.Errorf("logged a secret: %s", logs)
			}
		})
	}

	t.Run("a GitHub that cannot be reached is an outage (362:G27)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.h.Auth.APIURL = "http://127.0.0.1:1"
		status, got := rig.save(t, update())
		if !refusedWith(status, got, http.StatusBadGateway, "github-unavailable") {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("property: the sign-in and the App's secret go only to GitHub (362:G29, 362:G30)", func(t *testing.T) {
		logs := captureLogs(t)
		check(t, func(seed int64, which uint8, succeed bool) bool {
			token := "ghu_" + strconv.FormatInt(rand.New(rand.NewSource(seed)).Int63(), 36) + "private"
			rig := newUpdateRig(t)
			r := updateReq(updateJSON(update()))
			r.Headers["authorization"] = "Bearer " + token
			if !succeed {
				updateFailures[int(which)%len(updateFailures)].break_(rig, &r)
			}
			logs.Reset()
			res, err := rig.h.Handle(t.Context(), r)
			stored, _ := json.Marshal(rig.store.parts)
			headers, _ := json.Marshal(res.Headers)
			for _, c := range rig.gh.checks {
				if c.token != token {
					return false
				}
			}
			for _, secret := range []string{token, terminalSecret} {
				for _, out := range []string{string(stored), logs.String(), res.Body, string(headers)} {
					if strings.Contains(out, secret) {
						return false
					}
				}
			}
			return err == nil
		})
	})
}

func TestTerminalSetupRequest(t *testing.T) {
	t.Run("answers the terminal App's public ID and no other setting, with no sign-in (362:G24)", func(t *testing.T) {
		rig := newUpdateRig(t)
		status, got := rig.send(t, setupReq("GET"))
		if status != http.StatusOK || !reflect.DeepEqual(got, map[string]any{"clientId": terminalID}) {
			t.Errorf("%d %v", status, got)
		}
		if rig.store.calls != 0 || len(rig.gh.paths) != 0 || len(rig.gh.checks) != 0 {
			t.Error("the setup request read the store or GitHub")
		}
	})

	t.Run("property: the answer holds only the public ID, whatever the settings (362:G24, 362:G30)", func(t *testing.T) {
		check(t, func(n uint32) bool {
			id := "Iv23." + strconv.FormatUint(uint64(n), 36)
			rig := newUpdateRig(t)
			rig.h.Auth.TerminalClientID = id
			status, got := rig.send(t, setupReq("GET"))
			return status == http.StatusOK && reflect.DeepEqual(got, map[string]any{"clientId": id})
		})
	})

	t.Run("refuses a browser page, including the web view (362:G14)", func(t *testing.T) {
		for _, method := range []string{"GET", "OPTIONS"} {
			for _, origin := range []string{webOrigin, extOrigin, "https://evil.example", "null", ""} {
				rig := newUpdateRig(t)
				r := setupReq(method)
				r.Headers["origin"] = origin
				res, err := rig.h.Handle(context.Background(), r)
				if err != nil {
					t.Fatal(err)
				}
				if _, allowed := res.Headers["access-control-allow-origin"]; allowed || res.StatusCode != http.StatusForbidden ||
					res.Body != `{"error":"browser-not-accepted"}` {
					t.Errorf("%s from %q: %d %s", method, origin, res.StatusCode, res.Body)
				}
			}
		}
	})
}

// halfSettings is every way the terminal App's settings can be missing on a running backend.
var halfSettings = map[string]func(h *Handler){
	"no sign-in settings": func(h *Handler) { h.Auth = nil },
	"no terminal App":     func(h *Handler) { h.Auth.TerminalClientID, h.Auth.TerminalClientSecret = "", "" },
	"only the public ID":  func(h *Handler) { h.Auth.TerminalClientSecret = "" },
	"only the secret":     func(h *Handler) { h.Auth.TerminalClientID = "" },
}

func TestTerminalNotSetUp(t *testing.T) {
	for name, strip := range halfSettings {
		t.Run("with "+name+" a save and the setup request say saving is not set up (362:G20)", func(t *testing.T) {
			rig := newUpdateRig(t)
			strip(rig.h)
			status, got := rig.save(t, update())
			if !refusedWith(status, got, http.StatusServiceUnavailable, "saving-not-set-up") {
				t.Errorf("save: %d %v", status, got)
			}
			status, got = rig.send(t, setupReq("GET"))
			if !refusedWith(status, got, http.StatusServiceUnavailable, "saving-not-set-up") {
				t.Errorf("setup: %d %v", status, got)
			}
			if rig.store.calls != 0 || len(rig.gh.paths) != 0 || len(rig.gh.checks) != 0 {
				t.Error("saving that is off reached the store or GitHub")
			}
		})
	}

	t.Run("web view sign-in, planning requests and health work without the terminal App (362:G20)", func(t *testing.T) {
		gh := (&fakeGitHub{}).server()
		t.Cleanup(gh.Close)
		h := authHandler(gh)
		res, err := h.Handle(context.Background(), post("/auth/exchange", webOrigin,
			`{"code":"c","verifier":"v","redirect_uri":"`+webReturn+`"}`))
		if err != nil || res.StatusCode != http.StatusOK {
			t.Errorf("sign-in: %v %d %s", err, res.StatusCode, res.Body)
		}
		for _, save := range planningSaves() {
			res, _ := runSync(t, syncHandler(t, moveGitHub("ADMIN"), save.store), save.req)
			if res.StatusCode != http.StatusOK {
				t.Errorf("%s: %d %s", save.name, res.StatusCode, res.Body)
			}
		}
		if res, err := h.Handle(context.Background(), req("GET", "/health")); err != nil || res.StatusCode != http.StatusOK {
			t.Errorf("health: %v %d", err, res.StatusCode)
		}
	})
}

const oldSettings = `{"clientId":"Iv1.abc","allowedRedirects":["https://d1.cloudfront.net/"],"allowedOrigins":["https://d1.cloudfront.net"],"extensionId":""}`
const newSettings = `{"clientId":"Iv1.abc","allowedRedirects":["https://d1.cloudfront.net/"],"allowedOrigins":["https://d1.cloudfront.net"],"terminalClientId":"Iv23.terminal"}`

func TestTerminalSettingsStores(t *testing.T) {
	load := func(values map[string]string) (*AuthConfig, error) {
		return AuthFromStores(context.Background(), &fakeSecrets{values: values}, "secret", "settings", "terminal")
	}

	t.Run("settings stored before this epic still load and web view sign-in stays on (362:G21)", func(t *testing.T) {
		for _, values := range []map[string]string{
			{"secret": "s3cret", "settings": oldSettings},
			{"secret": "s3cret", "settings": oldSettings, "terminal": terminalSecret},
		} {
			a, err := load(values)
			if err != nil || a == nil || a.ClientID != "Iv1.abc" || a.ClientSecret != "s3cret" || a.savesUpdates() {
				t.Errorf("got %+v, %v", a, err)
			}
		}
	})

	t.Run("reads the terminal App's ID and secret, each from its own store (362:G15)", func(t *testing.T) {
		a, err := load(map[string]string{"secret": "s3cret", "settings": newSettings, "terminal": terminalSecret})
		if err != nil || a == nil || a.TerminalClientID != terminalID || a.TerminalClientSecret != terminalSecret ||
			a.ClientSecret != "s3cret" || !a.savesUpdates() {
			t.Errorf("got %+v, %v", a, err)
		}
	})

	t.Run("an empty terminal secret store leaves only saving off (362:G20)", func(t *testing.T) {
		a, err := load(map[string]string{"secret": "s3cret", "settings": newSettings})
		if err != nil || a == nil || a.savesUpdates() || a.ClientSecret != "s3cret" {
			t.Errorf("got %+v, %v", a, err)
		}
	})

	t.Run("a terminal secret store that cannot be read stops the instance (362:G20)", func(t *testing.T) {
		s := &failingStore{fakeSecrets: fakeSecrets{values: map[string]string{"secret": "s3cret", "settings": newSettings}}, failOn: "terminal"}
		if _, err := AuthFromStores(context.Background(), s, "secret", "settings", "terminal"); err == nil {
			t.Error("want an error")
		}
	})

	t.Run("the deployed function names the terminal store and a local run reads the environment (362:G15)", func(t *testing.T) {
		t.Setenv("GITHUB_CLIENT_SECRET", "env-secret")
		t.Setenv("GITHUB_TERMINAL_CLIENT_ID", "env-terminal-id")
		t.Setenv("GITHUB_TERMINAL_CLIENT_SECRET", "env-terminal-secret")
		t.Setenv(EnvClientSecretID, "")
		t.Setenv(EnvSignInSettingsID, "")
		t.Setenv(EnvTerminalSecretID, "")
		a, err := LoadAuth(context.Background(), nil)
		if err != nil || a == nil || a.TerminalClientID != "env-terminal-id" || a.TerminalClientSecret != "env-terminal-secret" {
			t.Errorf("local: %+v, %v", a, err)
		}
		t.Setenv(EnvClientSecretID, "secret")
		t.Setenv(EnvSignInSettingsID, "settings")
		t.Setenv(EnvTerminalSecretID, "terminal")
		s := &fakeSecrets{values: map[string]string{"secret": "s3cret", "settings": newSettings, "terminal": terminalSecret}}
		a, err = LoadAuth(context.Background(), func(context.Context) (SecretReader, error) { return s, nil })
		if err != nil || a == nil || a.TerminalClientSecret != terminalSecret {
			t.Errorf("deployed: %+v, %v", a, err)
		}
	})
}

// failingStore cannot read one of its stores.
type failingStore struct {
	fakeSecrets
	failOn string
}

func (f *failingStore) SecretString(ctx context.Context, id string) (string, bool, error) {
	if id == f.failOn {
		return "", false, errors.New("access denied")
	}
	return f.fakeSecrets.SecretString(ctx, id)
}

func TestSignInAsksForNoScope(t *testing.T) {
	t.Run("the terminal's steps send no scope (362:G31)", func(t *testing.T) {
		steps := docSection(t, dailyPage, "Sign in")
		if strings.Contains(steps, "scope=") {
			t.Error("a published step sends a scope")
		}
		tool := newTerminalTool(t)
		tool.signIn(t)
		tool.gh.now = tool.gh.now.Add(24 * time.Hour)
		tool.save(t, "2026-12-25")
		for _, form := range tool.gh.forms {
			if form.Has("scope") {
				t.Errorf("a step asked for a scope: %v", form)
			}
		}
	})

	t.Run("the web view's code exchange and renewal send no scope (362:G31)", func(t *testing.T) {
		var forms []url.Values
		gh := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_ = r.ParseForm()
			if r.URL.Path == "/user" {
				_, _ = w.Write([]byte(`{"login":"ada"}`))
				return
			}
			forms = append(forms, r.PostForm)
			_, _ = w.Write([]byte(`{"access_token":"a","refresh_token":"r","expires_in":1}`))
		}))
		t.Cleanup(gh.Close)
		h := authHandler(gh)
		for path, body := range map[string]string{
			"/auth/exchange": `{"code":"c","verifier":"v","redirect_uri":"` + webReturn + `"}`,
			"/auth/refresh":  `{"refresh_token":"r"}`,
		} {
			if res, err := h.Handle(context.Background(), post(path, webOrigin, body)); err != nil || res.StatusCode != http.StatusOK {
				t.Fatalf("%s: %v %d", path, err, res.StatusCode)
			}
		}
		if len(forms) != 2 || forms[0].Has("scope") || forms[1].Has("scope") {
			t.Errorf("forms %v", forms)
		}
	})
}

func TestTerminalAppGuide(t *testing.T) {
	t.Run("gives the App for terminals read-only Issues and Metadata and nothing else (362:G25, 362:G31)", func(t *testing.T) {
		section := docSection(t, appGuide, "App for terminals")
		var granted []string
		for _, line := range strings.Split(section, "\n") {
			if item, ok := strings.CutPrefix(strings.TrimSpace(line), "- **"); ok {
				granted = append(granted, item)
			}
		}
		if !reflect.DeepEqual(granted, []string{"Issues:** Read-only", "Metadata:** Read-only"}) {
			t.Errorf("granted %v", granted)
		}
		flat := flatten(section)
		for _, want := range []string{"no organization permission", "no other permission", "Enable Device Flow",
			"Expire user authorization tokens", "Webhook", "every repository where engineers save updates",
			"Never approve a code you did not ask for", "Revoke"} {
			if !strings.Contains(flat, want) {
				t.Errorf("the guide lacks %q", want)
			}
		}
		if strings.Contains(section, "Read and write") {
			t.Error("the App for terminals is given a write permission")
		}
	})

	t.Run("says to keep sign-in by typed code off on the team's existing App (362:G25)", func(t *testing.T) {
		register := flatten(docSection(t, appGuide, "Register the App"))
		if !strings.Contains(register, "Keep **Enable Device Flow** turned **off**") {
			t.Error("the guide does not keep device flow off on the main App")
		}
	})

	t.Run("the standards name the team's two Apps (362:G25)", func(t *testing.T) {
		std := flatten(readDoc(t, "docs/system/standards/standards.md"))
		for _, want := range []string{"two GitHub Apps", "Only the main App has write permissions", "Only the terminal App has device flow on"} {
			if !strings.Contains(std, want) {
				t.Errorf("the standards lack %q", want)
			}
		}
	})
}
