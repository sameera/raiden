package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #337, story #339: the sprint-records check confirms each repository with GitHub as the
// person before it reads any record of it (D4).

// confirmGitHub plays GitHub's answer to the aliased confirm query: a repository the person can
// read has an identity, any other is null with a NOT_FOUND error at its alias.
type confirmGitHub struct {
	readable map[string]int // "owner/name" -> databaseId
	queries  []string
	auths    []string
	status   int
}

func (c *confirmGitHub) handler(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Query     string         `json:"query"`
			Variables map[string]any `json:"variables"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		c.queries = append(c.queries, in.Query)
		c.auths = append(c.auths, r.Header.Get("authorization"))
		if c.status != 0 {
			w.WriteHeader(c.status)
			return
		}
		data := map[string]any{}
		var errs []any
		for i := 0; ; i++ {
			o, ok := in.Variables[fmt.Sprintf("o%d", i)].(string)
			if !ok {
				break
			}
			n, _ := in.Variables[fmt.Sprintf("n%d", i)].(string)
			alias := fmt.Sprintf("r%d", i)
			if id, ok := c.readable[o+"/"+n]; ok {
				data[alias] = map[string]any{"databaseId": id, "name": n, "owner": map[string]any{"login": o}}
			} else {
				data[alias] = nil
				errs = append(errs, map[string]any{"type": "NOT_FOUND", "path": []any{alias}})
			}
		}
		w.Header().Set("content-type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"data": data, "errors": errs})
	}))
}

func recordsHandler(t *testing.T, g *confirmGitHub, s *memStore) *Handler {
	srv := g.handler(t)
	t.Cleanup(srv.Close)
	return &Handler{DB: fakeDB{}, Store: s, Auth: &AuthConfig{AllowedOrigins: []string{webOrigin}, APIURL: srv.URL, HTTP: srv.Client()}}
}

func recordsReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/records"
	return r
}

func runRecords(t *testing.T, h *Handler, body string) events.APIGatewayV2HTTPResponse {
	t.Helper()
	res, err := h.Handle(context.Background(), recordsReq(webOrigin, secretToken, body))
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func heldSprint(origin string) store.Item {
	return store.Item{SK: "sprint#F#a1", Attrs: map[string]string{"origin": origin, "field": "F", "iteration": "a1", "name": "S1", "start": "2026-11-02", "end": "2026-11-15"}}
}

func answerRepos(t *testing.T, res events.APIGatewayV2HTTPResponse) []string {
	t.Helper()
	if res.StatusCode != 200 {
		t.Fatalf("status %d: %s", res.StatusCode, res.Body)
	}
	var out struct {
		Repositories []repoRef `json:"repositories"`
	}
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, r := range out.Repositories {
		names = append(names, r.Owner+"/"+r.Name)
	}
	return names
}

func body(repos ...string) string {
	var list []repoRef
	for _, r := range repos {
		p := strings.SplitN(r, "/", 2)
		list = append(list, repoRef{p[0], p[1]})
	}
	b, _ := json.Marshal(map[string]any{"repositories": list})
	return string(b)
}

// A repository GitHub does not return is never looked up in Raiden's records, so its partition is
// never read and its name never answered, even when it holds sprint records (337:G6, 337:G7).
func TestRecordsCheckReadsNoRecordOfARepositoryGitHubRefuses(t *testing.T) {
	g := &confirmGitHub{readable: map[string]int{"acme/open": 1}}
	s := newMemStore()
	s.parts["repo#1"] = map[string]store.Item{"sprint#F#a1": heldSprint("github")}
	s.parts["repo#2"] = map[string]store.Item{"sprint#F#a1": heldSprint("github")}
	h := recordsHandler(t, g, s)
	res := runRecords(t, h, body("acme/open", "acme/secret"))
	got := answerRepos(t, res)
	if len(got) != 1 || got[0] != "acme/open" || strings.Contains(res.Body, "secret") {
		t.Fatalf("answer %v / %s", got, res.Body)
	}
	if s.calls != 1 {
		t.Fatalf("read %d partitions, want only the confirmed one", s.calls)
	}
	if g.auths[0] != "Bearer "+secretToken {
		t.Fatalf("GitHub was read with %q", g.auths[0])
	}
}

// For any set of readable and unreadable repositories, the answer is a subset of the readable ones
// and the check reads exactly one partition per readable repository (337:G6, 337:G8).
func TestRecordsCheckAnswersOnlyConfirmedRepositoriesProperty(t *testing.T) {
	prop := func(mask uint16) bool {
		g := &confirmGitHub{readable: map[string]int{}}
		s := newMemStore()
		var asked []string
		readable := map[string]bool{}
		for i := 0; i < 12; i++ {
			name := fmt.Sprintf("acme/r%d", i)
			asked = append(asked, name)
			s.parts[fmt.Sprintf("repo#%d", i+1)] = map[string]store.Item{"sprint#F#a1": heldSprint("github")}
			if mask&(1<<i) != 0 {
				g.readable[name] = i + 1
				readable[name] = true
			}
		}
		res := runRecords(t, recordsHandler(t, g, s), body(asked...))
		if res.StatusCode != 200 {
			return false
		}
		got := answerRepos(t, res)
		for _, n := range got {
			if !readable[n] {
				return false
			}
		}
		return len(got) == len(readable) && s.calls == len(readable)
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 40}); err != nil {
		t.Fatal(err)
	}
}

// Only a repository that holds a sprint its own page would show is included, and a check writes
// nothing, so it never creates a first sprint record (337:G9).
func TestRecordsCheckIncludesOnlyRepositoriesWithSprintsAndWritesNothing(t *testing.T) {
	g := &confirmGitHub{readable: map[string]int{"a/with": 1, "a/none": 2, "a/milestones": 3, "a/onraiden": 4, "a/own": 5}}
	s := newMemStore()
	s.parts["repo#1"] = map[string]store.Item{"sprint#F#a1": heldSprint("github")}
	s.parts["repo#3"] = map[string]store.Item{"milestone#M1": {SK: "milestone#M1", Attrs: map[string]string{"origin": "github"}}}
	// On a Raiden Project a leftover synced sprint is not shown, so it does not count.
	s.parts["repo#4"] = map[string]store.Item{"sprint#F#a1": heldSprint("github"), planningKey: planningItem()}
	s.parts["repo#5"] = map[string]store.Item{"sprint#own1": heldSprint("raiden"), planningKey: planningItem()}
	h := recordsHandler(t, g, s)
	got := answerRepos(t, runRecords(t, h, body("a/with", "a/none", "a/milestones", "a/onraiden", "a/own")))
	if strings.Join(got, ",") != "a/own,a/with" {
		t.Fatalf("answer %v", got)
	}
	if _, made := s.parts["repo#2"]; made {
		t.Fatal("the check created a partition")
	}
	// Nothing to name in a check with no repository.
	if got := answerRepos(t, runRecords(t, h, `{"repositories":[]}`)); len(got) != 0 {
		t.Fatalf("empty check answered %v", got)
	}
}

// With no repository with sprints, the answer is an empty list, and a failure of GitHub or of the
// records is a failure, never an empty list (337:G10).
func TestRecordsCheckFailureIsNeverAnEmptyAnswer(t *testing.T) {
	g := &confirmGitHub{readable: map[string]int{"a/x": 1}}
	s := newMemStore()
	if res := runRecords(t, recordsHandler(t, g, s), body("a/x")); res.StatusCode != 200 || !strings.Contains(res.Body, `"repositories":[]`) {
		t.Fatalf("no-sprint answer: %d %s", res.StatusCode, res.Body)
	}
	s.fail = true
	if res := runRecords(t, recordsHandler(t, g, s), body("a/x")); res.StatusCode != 503 || strings.Contains(res.Body, "repositories") {
		t.Fatalf("records failure: %d %s", res.StatusCode, res.Body)
	}
	for status, want := range map[int]int{401: 401, 429: 429, 500: 502} {
		bad := &confirmGitHub{readable: map[string]int{"a/x": 1}, status: status}
		res := runRecords(t, recordsHandler(t, bad, newMemStore()), body("a/x"))
		if res.StatusCode != want || strings.Contains(res.Body, "repositories") {
			t.Fatalf("GitHub %d: %d %s", status, res.StatusCode, res.Body)
		}
	}
}

// Confirmation goes in batches of up to 100 repositories (337:G6).
func TestRecordsCheckConfirmsInBatchesOfAHundred(t *testing.T) {
	g := &confirmGitHub{readable: map[string]int{}}
	var asked []string
	for i := 0; i < 250; i++ {
		asked = append(asked, fmt.Sprintf("a/r%d", i))
	}
	runRecords(t, recordsHandler(t, g, newMemStore()), body(asked...))
	if len(g.queries) != 3 {
		t.Fatalf("%d confirm requests, want 3", len(g.queries))
	}
}

// A request with no token, an unknown origin or a bad body reaches neither GitHub nor a record, and
// the token never appears in an answer (337:G24).
func TestRecordsCheckRefusesBeforeAnyReadAndKeepsTheTokenOut(t *testing.T) {
	cases := []struct {
		name, origin, token, body string
		want                      int
	}{
		{"unknown origin", "https://evil.example", secretToken, body("a/x"), 403},
		{"no token", webOrigin, "", body("a/x"), 401},
		{"bad name", webOrigin, secretToken, `{"repositories":[{"owner":"..","name":"x"}]}`, 400},
		{"not json", webOrigin, secretToken, `nope`, 400},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			g, s := &confirmGitHub{readable: map[string]int{"a/x": 1}}, newMemStore()
			res, _ := recordsHandler(t, g, s).Handle(context.Background(), recordsReq(c.origin, c.token, c.body))
			if res.StatusCode != c.want || s.calls != 0 || len(g.queries) != 0 || strings.Contains(res.Body, secretToken) {
				t.Fatalf("status %d calls %d queries %d body %s", res.StatusCode, s.calls, len(g.queries), res.Body)
			}
		})
	}
	g, s := &confirmGitHub{readable: map[string]int{"a/x": 1}}, newMemStore()
	if res := runRecords(t, recordsHandler(t, g, s), body("a/x")); strings.Contains(res.Body, secretToken) {
		t.Fatal("the token is in the answer")
	}
}
