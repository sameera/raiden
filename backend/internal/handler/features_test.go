package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"
)

const (
	headSHA       = "1111111111111111111111111111111111111111"
	refusedText   = "Resource not accessible by integration"
	refusedAnswer = `{"message":"Resource not accessible by integration"}`
)

// reply is one canned answer of the fake GitHub.
type reply struct {
	status  int
	headers map[string]string
	body    string
}

// filesGitHub answers the reads the feature graph makes and records what it was asked.
type filesGitHub struct {
	repo, pulls, commits, compare, graphql reply

	mu    sync.Mutex
	paths []string
	auths []string
	sent  []string
}

func newFilesGitHub() *filesGitHub {
	return &filesGitHub{
		repo:    reply{status: 200, body: `{"id":42,"default_branch":"main"}`},
		pulls:   reply{status: 200, body: `[]`},
		commits: reply{status: 200, body: `[{"sha":"` + headSHA + `"}]`},
		compare: reply{status: 200, body: `{"status":"behind"}`},
		graphql: reply{status: 200, body: `{"data":{"repository":{"object":null}}}`},
	}
}

func refusal(permissions string) reply {
	return reply{status: 403, headers: map[string]string{"x-accepted-github-permissions": permissions}, body: refusedAnswer}
}

func (g *filesGitHub) client(t *testing.T) *graphClient {
	t.Helper()
	srv := g.server()
	t.Cleanup(srv.Close)
	return &graphClient{api: srv.URL, http: srv.Client(), token: secretToken}
}

func (g *filesGitHub) server() *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		g.mu.Lock()
		g.paths = append(g.paths, r.Method+" "+r.URL.Path)
		g.auths = append(g.auths, r.Header.Get("authorization"))
		g.sent = append(g.sent, string(body))
		g.mu.Unlock()
		a := g.repo
		switch {
		case r.URL.Path == "/graphql":
			a = g.graphql
		case strings.HasSuffix(r.URL.Path, "/pulls"):
			a = g.pulls
		case strings.HasSuffix(r.URL.Path, "/commits"):
			a = g.commits
		case strings.Contains(r.URL.Path, "/compare/"):
			a = g.compare
		}
		for k, v := range a.headers {
			w.Header().Set(k, v)
		}
		w.WriteHeader(a.status)
		_, _ = io.WriteString(w, a.body)
	}))
}

func featuresReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/features/graph"
	return r
}

// askGraph sends an opening, or a build with buildBody.
func askGraph(t *testing.T, g *filesGitHub, body string) (int, map[string]string) {
	t.Helper()
	srv := g.server()
	t.Cleanup(srv.Close)
	h := &Handler{DB: fakeDB{}, Store: newMemStore(), Auth: &AuthConfig{AllowedOrigins: []string{webOrigin}, APIURL: srv.URL, HTTP: srv.Client()}}
	res := answerOf(t, h, featuresReq(webOrigin, secretToken, body))
	var out map[string]string
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatal(err, res.Body)
	}
	return res.StatusCode, out
}

func TestMissingFileAccessAnswer(t *testing.T) {
	t.Run("a refused newest commit is answered as missing file access (444:G2)", func(t *testing.T) {
		g := newFilesGitHub()
		g.commits = refusal("contents=read")
		status, got := askGraph(t, g, buildBody)
		if status != 200 || got["state"] != "missing-file-access" {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("a refused comparison is missing file access (444:G2)", func(t *testing.T) {
		g := newFilesGitHub()
		g.compare = refusal("contents=read")
		if _, fail := commitContains(context.Background(), g.client(t), "acme", "widgets", headSHA, "2222"); fail != errFileAccess {
			t.Errorf("got %v", fail)
		}
	})

	t.Run("it differs from every other failure (444:G2)", func(t *testing.T) {
		limited := refusal("contents=read")
		limited.headers["x-ratelimit-remaining"] = "0"
		for name, change := range map[string]func(*filesGitHub){
			"no access to the repository": func(g *filesGitHub) { g.repo = reply{status: 404, body: `{"message":"Not Found"}`} },
			"a rejected sign-in":          func(g *filesGitHub) { g.repo = reply{status: 401} },
			"a rate limit":                func(g *filesGitHub) { g.commits = limited },
			"missing pull request access": func(g *filesGitHub) { g.commits = refusal("pull_requests=read") },
			"a general failure":           func(g *filesGitHub) { g.commits = reply{status: 500} },
		} {
			g := newFilesGitHub()
			change(g)
			if _, got := askGraph(t, g, buildBody); got["state"] == "missing-file-access" || got["error"] == errFileAccess.cause {
				t.Errorf("%s reads as missing file access: %v", name, got)
			}
		}
	})

	t.Run("only a 403 naming contents, not a rate limit, is missing file access (444:G2)", func(t *testing.T) {
		statuses := []int{400, 403, 404, 409, 422, 429, 500, 502}
		names := []string{"contents=read", "contents=write", "pull_requests=read", "metadata=read", "pull_requests=read; contents=read", ""}
		messages := []string{refusedText, "Not Found", "You have exceeded a secondary rate limit", "Repository access blocked"}
		check := func(s, n, m uint8, noneLeft, retry bool) bool {
			status, accepted, message := statuses[int(s)%len(statuses)], names[int(n)%len(names)], messages[int(m)%len(messages)]
			h := http.Header{}
			h.Set("x-accepted-github-permissions", accepted)
			if noneLeft {
				h.Set("x-ratelimit-remaining", "0")
			}
			if retry {
				h.Set("retry-after", "60")
			}
			got := laterRefusal(status, h, []byte(`{"message":"`+message+`"}`))
			limited := status == 429 || (status == 403 && (noneLeft || retry || strings.Contains(message, "rate limit")))
			want := errGitHub
			switch {
			case limited:
				want = errRateLimit
			case status == 403 && strings.Contains(accepted, "contents=") && message == refusedText:
				want = errFileAccess
			}
			return got == want
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 2000}); err != nil {
			t.Error(err)
		}
	})
}

func TestNoLaterRefusalEndsTheSignIn(t *testing.T) {
	t.Run("no status, header or body after the access read reads as a sign-in or access refusal (444:G3)", func(t *testing.T) {
		check := func(status uint16, accepted, remaining, body string) bool {
			h := http.Header{}
			h.Set("x-accepted-github-permissions", accepted)
			h.Set("x-ratelimit-remaining", remaining)
			got := laterRefusal(int(status), h, []byte(body))
			return got == errGitHub || got == errRateLimit || got == errFileAccess
		}
		if err := quick.Check(check, nil); err != nil {
			t.Error(err)
		}
	})

	t.Run("a refused commit, comparison or page read is never a 401 or cannot-read (444:G3)", func(t *testing.T) {
		for _, status := range []int{401, 403, 404, 500} {
			g := newFilesGitHub()
			g.commits, g.compare, g.graphql = reply{status: status}, reply{status: status}, reply{status: status}
			gh := g.client(t)
			ctx := context.Background()
			_, commit := readNewestCommit(ctx, gh, "acme", "widgets", "main")
			_, compare := commitContains(ctx, gh, "acme", "widgets", headSHA, "2222")
			_, list := listConceptPages(ctx, gh, "acme", "widgets", headSHA)
			_, pages := readConceptPages(ctx, gh, "acme", "widgets", headSHA, []string{"a.md"})
			for i, fail := range []*syncError{commit, list, pages} {
				if fail != errGitHub {
					t.Errorf("status %d, read %d: %v", status, i, fail)
				}
			}
			if status == 404 && compare != errUnknownCommit || status != 404 && compare != errGitHub {
				t.Errorf("status %d, comparison: %v", status, compare)
			}
			code, got := askGraph(t, g, buildBody)
			if code == 401 || got["error"] == errCannotRead.cause || got["error"] == errRejected.cause {
				t.Errorf("status %d answers %d %v", status, code, got)
			}
		}
	})
}

func TestFirstFileRefusalIsTheCommit(t *testing.T) {
	t.Run("the access read needs no file access, so the commit is refused first (444:G47)", func(t *testing.T) {
		g := newFilesGitHub()
		g.commits = refusal("contents=read")
		askGraph(t, g, buildBody)
		if !slices.Equal(g.paths, []string{"GET /repos/acme/widgets", "GET /repos/acme/widgets/pulls", "GET /repos/acme/widgets/commits"}) {
			t.Errorf("GitHub got %v", g.paths)
		}
		for _, a := range g.auths {
			if a != "Bearer "+secretToken {
				t.Error("a read did not use the caller's token")
			}
		}
	})

	t.Run("a comparison says whether the first commit holds the second (444:G47)", func(t *testing.T) {
		for status, want := range map[string]bool{"behind": true, "identical": true, "ahead": false, "diverged": false} {
			g := newFilesGitHub()
			g.compare.body = `{"status":"` + status + `"}`
			got, fail := commitContains(context.Background(), g.client(t), "acme", "widgets", "aaa", "bbb")
			if fail != nil || got != want || g.paths[0] != "GET /repos/acme/widgets/compare/aaa...bbb" {
				t.Errorf("%s: %v %v %v", status, got, fail, g.paths)
			}
		}
	})
}

// treeAnswer is GitHub's answer for the concept folder with the given entries.
func treeAnswer(entries []map[string]string) string {
	b, _ := json.Marshal(map[string]any{"data": map[string]any{"repository": map[string]any{
		"object": map[string]any{"__typename": "Tree", "entries": entries}}}})
	return string(b)
}

// expressions lists every file expression the fake GitHub was asked for.
func expressions(t *testing.T, g *filesGitHub) []string {
	t.Helper()
	var out []string
	for _, body := range g.sent {
		if body == "" {
			continue
		}
		var q struct {
			Variables map[string]any `json:"variables"`
		}
		if err := json.Unmarshal([]byte(body), &q); err != nil {
			t.Fatal(err)
		}
		for k, v := range q.Variables {
			if strings.HasPrefix(k, "e") {
				out = append(out, v.(string))
			}
		}
	}
	return out
}

func TestOnlyConceptPagesAreRead(t *testing.T) {
	t.Run("the list holds exactly the Markdown files directly in the concept folder (444:G6)", func(t *testing.T) {
		check := func(picks []uint8) bool {
			kinds := []string{"blob", "tree", "commit"}
			suffixes := []string{".md", ".yaml", "", ".md.bak"}
			entries := []map[string]string{}
			want := []string{}
			for i, p := range picks {
				name := "page" + strings.Repeat("x", i) + suffixes[int(p)%len(suffixes)]
				kind := kinds[int(p/8)%len(kinds)]
				entries = append(entries, map[string]string{"name": name, "type": kind})
				if kind == "blob" && strings.HasSuffix(name, ".md") {
					want = append(want, name)
				}
			}
			g := newFilesGitHub()
			g.graphql.body = treeAnswer(entries)
			srv := g.server()
			defer srv.Close()
			got, fail := listConceptPages(context.Background(), &graphClient{api: srv.URL, http: srv.Client()}, "acme", "widgets", headSHA)
			return fail == nil && slices.Equal(got, want) && slices.Equal(expressions(t, g), []string{headSHA + ":.nexus/concepts"})
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 50}); err != nil {
			t.Error(err)
		}
	})

	t.Run("pages are read at the given commit, in groups of up to 100 (444:G6)", func(t *testing.T) {
		var names []string
		for i := range 150 {
			names = append(names, "p"+strings.Repeat("x", i)+".md")
		}
		var asked []int
		var seen []string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var q struct {
				Variables map[string]string `json:"variables"`
			}
			_ = json.NewDecoder(r.Body).Decode(&q)
			repo := map[string]any{}
			n := 0
			for k, v := range q.Variables {
				if i, found := strings.CutPrefix(k, "e"); found {
					n++
					seen = append(seen, v)
					repo["p"+i] = map[string]any{"text": v, "isTruncated": false}
				}
			}
			asked = append(asked, n)
			_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"repository": repo}})
		}))
		defer srv.Close()
		got, fail := readConceptPages(context.Background(), &graphClient{api: srv.URL, http: srv.Client()}, "acme", "widgets", headSHA, names)
		if fail != nil || !slices.Equal(asked, []int{100, 50}) || len(got) != 150 || len(seen) != 150 {
			t.Fatalf("%v %v %d %d", fail, asked, len(got), len(seen))
		}
		for _, name := range names {
			if got[name] != headSHA+":.nexus/concepts/"+name {
				t.Errorf("%s holds %q", name, got[name])
			}
		}
	})

	t.Run("a page that did not arrive whole fails the read (444:G6)", func(t *testing.T) {
		for _, object := range []string{`null`, `{}`, `{"text":null,"isTruncated":false}`, `{"text":"a","isTruncated":true}`} {
			g := newFilesGitHub()
			g.graphql.body = `{"data":{"repository":{"p0":` + object + `}}}`
			if _, fail := readConceptPages(context.Background(), g.client(t), "acme", "widgets", headSHA, []string{"a.md"}); fail != errGitHub {
				t.Errorf("%s: %v", object, fail)
			}
		}
	})

	t.Run("an opening with no graph kept reads no file (444:G6)", func(t *testing.T) {
		g := newFilesGitHub()
		status, got := askGraph(t, g, widgets)
		if status != 200 || got["state"] != "build-due" {
			t.Errorf("%d %v", status, got)
		}
		if !slices.Equal(g.paths, []string{"GET /repos/acme/widgets"}) {
			t.Errorf("GitHub got %v", g.paths)
		}
	})
}

func TestAbsentConceptFolder(t *testing.T) {
	t.Run("the folder is absent only when GitHub says so without an error (444:G11)", func(t *testing.T) {
		repos := []string{`null`, `{}`, `{"object":null}`, `{"object":{"__typename":"Tree","entries":[]}}`}
		errs := []string{``, `,"errors":[{"type":"NOT_FOUND","path":["repository","object"]}]`, `,"errors":[{"type":"FORBIDDEN"}]`}
		check := func(r, e uint8) bool {
			repo, failure := repos[int(r)%len(repos)], errs[int(e)%len(errs)]
			g := newFilesGitHub()
			g.graphql.body = `{"data":{"repository":` + repo + `}` + failure + `}`
			srv := g.server()
			defer srv.Close()
			got, fail := listConceptPages(context.Background(), &graphClient{api: srv.URL, http: srv.Client()}, "acme", "widgets", headSHA)
			answered := failure == "" && (repo == repos[2] || repo == repos[3])
			if !answered {
				return errors.Is(fail, errGitHub)
			}
			return fail == nil && len(got) == 0
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 100}); err != nil {
			t.Error(err)
		}
	})
}

func TestOtherPagesNeedNoFileAccess(t *testing.T) {
	t.Run("the other data requests read no repository file (444:G4)", func(t *testing.T) {
		for _, path := range []string{"/grooming/sync", "/grooming/choice"} {
			h, _, g := membersRig(t, "PRIVATE", "ADMIN")
			r := syncReq(webOrigin, secretToken, widgets)
			r.RawPath = path
			if res := answerOf(t, h, r); res.StatusCode != 200 {
				t.Errorf("%s: %d %s", path, res.StatusCode, res.Body)
			}
			for _, p := range g.paths {
				if p != "/graphql" {
					t.Errorf("%s asks %s", path, p)
				}
			}
			for _, q := range g.queries {
				if strings.Contains(q, "object(") || strings.Contains(q, "history(") {
					t.Errorf("%s reads files: %s", path, q)
				}
			}
		}
		c := &confirmGitHub{readable: map[string]int{"acme/widgets": 42}}
		if res := runRecords(t, recordsHandler(t, c, newMemStore()), `{"repositories":[`+widgets+`]}`); res.StatusCode != 200 {
			t.Errorf("records: %d %s", res.StatusCode, res.Body)
		}
		for _, q := range c.queries {
			if strings.Contains(q, "object(") {
				t.Errorf("records reads files: %s", q)
			}
		}
	})
}

func TestFeaturesRequestIsGuarded(t *testing.T) {
	for name, tc := range map[string]struct {
		origin, token, body string
		status              int
	}{
		"an unknown origin": {"https://evil.example", secretToken, widgets, 403},
		"no token":          {webOrigin, "", widgets, 401},
		"a bad name":        {webOrigin, secretToken, `{"owner":"..","name":"widgets"}`, 400},
	} {
		g := newFilesGitHub()
		srv := g.server()
		h := &Handler{DB: fakeDB{}, Store: newMemStore(), Auth: &AuthConfig{AllowedOrigins: []string{webOrigin}, APIURL: srv.URL, HTTP: srv.Client()}}
		if res := answerOf(t, h, featuresReq(tc.origin, tc.token, tc.body)); res.StatusCode != tc.status || len(g.paths) != 0 {
			t.Errorf("%s: %d %v", name, res.StatusCode, g.paths)
		}
		srv.Close()
	}
}
