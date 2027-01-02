package handler

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"testing/quick"
	"time"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/featuregraph"
	"github.com/raiden/raiden/backend/internal/store"
)

const (
	graphPK   = "graph#42"
	mergeSHA  = "3333333333333333333333333333333333333333"
	secondSHA = "2222222222222222222222222222222222222222"
	buildBody = `{"owner":"acme","name":"widgets","build":true}`
)

type fakeMerge struct {
	sha, branch string
	age         time.Duration
}

func (m fakeMerge) pull(number int) map[string]any {
	at := time.Now().Add(-m.age).UTC().Format(time.RFC3339)
	return map[string]any{"number": number, "head": map[string]string{"ref": m.branch}, "merged_at": at, "updated_at": at, "merge_commit_sha": m.sha}
}

// buildGitHub is a repository as GitHub answers it during an opening and a build.
type buildGitHub struct {
	repo    reply
	heads   []string // newest commit per read; the last one repeats
	commits *reply
	pulls   *reply
	merges  []fakeMerge
	search  reply
	singles map[int]fakeMerge // pull requests read one at a time, by number
	compare map[string]reply  // by the merge commit; without one the commit contains the merge
	pages   map[string]string
	issues  map[string][]featuregraph.Issue // by label
	graphql *reply
	issueFn func() *reply

	mu    sync.Mutex
	paths []string
	sent  []string
	reads int
}

func newBuildGitHub() *buildGitHub {
	return &buildGitHub{
		repo:   reply{status: 200, body: `{"id":42,"default_branch":"main"}`},
		heads:  []string{headSHA},
		search: reply{status: 200, body: `{"incomplete_results":false,"items":[]}`},
		pages: map[string]string{
			"alpha.md": "---\ntitle: Alpha\ntouches: [beta]\n---\n\n# Alpha\n\nFirst.\n\n",
			"beta.md":  "---\ntitle: Beta\n---\n\n# Beta\n\nSecond.\n\n",
		},
		issues: map[string][]featuregraph.Issue{
			"feature": {{Number: 1, Title: "SECRETFEATURE", Open: true}},
			"epic":    {{Number: 2, Title: "An epic", Body: "feature_issue: \"#1\"\nconcepts: [alpha]\n"}},
		},
		compare: map[string]reply{},
	}
}

func (g *buildGitHub) serve(w http.ResponseWriter, r *http.Request) {
	raw, _ := io.ReadAll(r.Body)
	g.mu.Lock()
	defer g.mu.Unlock()
	g.paths = append(g.paths, r.Method+" "+r.URL.Path)
	g.sent = append(g.sent, string(raw))
	a := g.repo
	path := r.URL.Path
	switch {
	case path == "/graphql":
		a = g.query(raw)
	case path == "/search/issues":
		a = g.search
	case strings.HasSuffix(path, "/commits"):
		if g.commits != nil {
			a = *g.commits
			break
		}
		sha := g.heads[min(g.reads, len(g.heads)-1)]
		g.reads++
		a = reply{status: 200, body: `[{"sha":"` + sha + `"}]`}
	case strings.HasSuffix(path, "/pulls"):
		if g.pulls != nil {
			a = *g.pulls
			break
		}
		list := []map[string]any{}
		for i, m := range g.merges {
			list = append(list, m.pull(i+1))
		}
		b, _ := json.Marshal(list)
		a = reply{status: 200, body: string(b)}
	case strings.Contains(path, "/pulls/"):
		n, _ := strconv.Atoi(path[strings.LastIndex(path, "/")+1:])
		b, _ := json.Marshal(g.singles[n].pull(n))
		a = reply{status: 200, body: string(b)}
	case strings.Contains(path, "/compare/"):
		_, pair, _ := strings.Cut(path, "/compare/")
		_, head, _ := strings.Cut(pair, "...")
		var ok bool
		if a, ok = g.compare[pair]; ok {
			break
		}
		if a, ok = g.compare[head]; !ok {
			a = reply{status: 200, body: `{"status":"behind"}`}
		}
	}
	for k, v := range a.headers {
		w.Header().Set(k, v)
	}
	w.WriteHeader(a.status)
	_, _ = io.WriteString(w, a.body)
}

func (g *buildGitHub) query(raw []byte) reply {
	var q struct {
		Query     string         `json:"query"`
		Variables map[string]any `json:"variables"`
	}
	_ = json.Unmarshal(raw, &q)
	if g.graphql != nil {
		return *g.graphql
	}
	repo := map[string]any{}
	switch {
	case strings.Contains(q.Query, "ConceptList"):
		entries := []map[string]string{}
		for name := range g.pages {
			entries = append(entries, map[string]string{"name": name, "type": "blob"})
		}
		repo["object"] = map[string]any{"entries": entries}
	case strings.Contains(q.Query, "ConceptPages"):
		for k, v := range q.Variables {
			if i, found := strings.CutPrefix(k, "e"); found {
				expr := v.(string)
				repo["p"+i] = map[string]any{"text": g.pages[expr[strings.LastIndex(expr, "/")+1:]], "isTruncated": false}
			}
		}
	default:
		if g.issueFn != nil {
			if a := g.issueFn(); a != nil {
				return *a
			}
		}
		// Two issues a page, so that a list of three or more has a second page.
		all := g.issues[q.Variables["label"].(string)]
		from, _ := strconv.Atoi(fmt.Sprint(q.Variables["after"]))
		to := min(from+2, len(all))
		nodes := []map[string]any{}
		for _, i := range all[from:to] {
			state := "CLOSED"
			if i.Open {
				state = "OPEN"
			}
			nodes = append(nodes, map[string]any{"number": i.Number, "title": i.Title, "body": i.Body, "state": state})
		}
		repo["issues"] = map[string]any{"nodes": nodes, "pageInfo": map[string]any{"hasNextPage": to < len(all), "endCursor": strconv.Itoa(to)}}
	}
	b, _ := json.Marshal(map[string]any{"data": map[string]any{"repository": repo}})
	return reply{status: 200, body: string(b)}
}

func (g *buildGitHub) asked(part string) int {
	n := 0
	for _, p := range g.paths {
		if strings.Contains(p, part) {
			n++
		}
	}
	return n
}

// issueReads counts the reads of issues, one of which every build makes.
func (g *buildGitHub) issueReads() int {
	n := 0
	for _, s := range g.sent {
		if strings.Contains(s, "GraphIssues") {
			n++
		}
	}
	return n
}

func graphRig(t *testing.T) (*Handler, *buildGitHub, *memStore) {
	t.Helper()
	g, m := newBuildGitHub(), newMemStore()
	srv := httptest.NewServer(http.HandlerFunc(g.serve))
	t.Cleanup(srv.Close)
	return &Handler{DB: fakeDB{}, Store: m, Auth: &AuthConfig{AllowedOrigins: []string{webOrigin}, APIURL: srv.URL, HTTP: srv.Client()}}, g, m
}

type graphResult struct {
	status      int
	text        string
	State       string `json:"state"`
	Error       string `json:"error"`
	AlsoMissing string `json:"alsoMissing"`
	Graph       *struct {
		Commit  string                    `json:"commit"`
		BuiltAt time.Time                 `json:"builtAt"`
		Nodes   []featuregraph.Node       `json:"nodes"`
		Edges   []featuregraph.Edge       `json:"edges"`
		Epics   map[int]featuregraph.Epic `json:"epics"`
	} `json:"graph"`
}

func decodeGraph(t *testing.T, res events.APIGatewayV2HTTPResponse) graphResult {
	t.Helper()
	text := res.Body
	if res.IsBase64Encoded {
		raw, err := base64.StdEncoding.DecodeString(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		z, err := gzip.NewReader(bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		plain, err := io.ReadAll(z)
		if err != nil {
			t.Fatal(err)
		}
		text = string(plain)
	}
	out := graphResult{status: res.StatusCode, text: text}
	if err := json.Unmarshal([]byte(text), &out); err != nil {
		t.Fatal(err, text)
	}
	return out
}

func open(t *testing.T, h *Handler) graphResult {
	t.Helper()
	return decodeGraph(t, answerOf(t, h, featuresReq(webOrigin, secretToken, widgets)))
}

func build(t *testing.T, h *Handler) graphResult {
	t.Helper()
	return decodeGraph(t, answerOf(t, h, featuresReq(webOrigin, secretToken, buildBody)))
}

func current(m *memStore) map[string]string { return m.parts[graphPK]["current"].Attrs }

func partKeys(m *memStore) []string {
	var out []string
	for sk := range m.parts[graphPK] {
		if strings.HasPrefix(sk, "part#") {
			out = append(out, sk)
		}
	}
	slices.Sort(out)
	return out
}

// claim puts a claim of another build on the current record.
func claim(m *memStore, until time.Duration) {
	attrs := map[string]string{}
	for k, v := range m.parts[graphPK]["current"].Attrs {
		attrs[k] = v
	}
	attrs["claimBy"], attrs["claimUntil"] = "other", time.Now().Add(until).UTC().Format(time.RFC3339)
	attrs[store.RevAttr] += "x"
	if m.parts[graphPK] == nil {
		m.parts[graphPK] = map[string]store.Item{}
	}
	m.parts[graphPK]["current"] = store.Item{SK: "current", Attrs: attrs}
}

// otherBuild runs a whole build of the same repository against another store, and gives a hook
// that lands its records in m just before m's next guarded save.
func otherBuild(t *testing.T, m *memStore, change func(*buildGitHub)) {
	t.Helper()
	h, g, theirs := graphRig(t)
	change(g)
	if got := build(t, h); got.State != "current" {
		t.Fatal(got.text)
	}
	m.beforeGuarded = func() { m.parts[graphPK] = theirs.parts[graphPK] }
}

func TestGraphIsBuiltOnceAndKept(t *testing.T) {
	t.Run("the first build reads, keeps and returns the graph (444:G10)", func(t *testing.T) {
		h, g, m := graphRig(t)
		if got := open(t, h); got.State != "build-due" || got.Graph != nil || len(m.parts) != 0 {
			t.Fatalf("opening: %s", got.text)
		}
		got := build(t, h)
		if got.State != "current" || got.Graph == nil || got.Graph.Commit != headSHA || len(got.Graph.Nodes) != 3 || len(got.Graph.Edges) != 2 {
			t.Fatalf("%d %s", got.status, got.text)
		}
		if len(partKeys(m)) != 1 || current(m)["claimBy"] != "" {
			t.Errorf("kept %v %v", partKeys(m), current(m))
		}
		before := g.issueReads()
		for _, again := range []graphResult{open(t, h), build(t, h)} {
			if again.State != "current" || !reflect.DeepEqual(again.Graph, got.Graph) {
				t.Errorf("%s", again.text)
			}
		}
		if g.issueReads() != before {
			t.Error("the kept graph was built again")
		}
	})

	t.Run("a build happens only when no usable graph is kept (444:G18)", func(t *testing.T) {
		check := func(asks []bool) bool {
			h, g, _ := graphRig(t)
			build(t, h)
			before := g.issueReads()
			for i, b := range asks[:min(len(asks), 5)] {
				g.heads = []string{strconv.Itoa(i) + secondSHA}
				ask := open
				if b {
					ask = build
				}
				if got := ask(t, h); got.State != "current" || got.Graph.Commit != headSHA {
					return false
				}
			}
			return g.issueReads() == before
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 10}); err != nil {
			t.Error(err)
		}
	})

	t.Run("every issue page is read (444:G10)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		for i := 10; i < 15; i++ {
			g.issues["feature"] = append(g.issues["feature"], featuregraph.Issue{Number: i})
		}
		if got := build(t, h); got.Graph == nil || len(got.Graph.Nodes) != 8 {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("anything not read completely keeps nothing (444:G10)", func(t *testing.T) {
		answers := []string{
			`{"data":{"repository":{"issues":null}}}`,
			`{"data":{"repository":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":true,"endCursor":""}}}}}`,
			`{"data":{"repository":{"issues":{"nodes":[null],"pageInfo":{"hasNextPage":false}}}}}`,
			`{"data":{"repository":{"issues":{"nodes":[]}}}}`,
			`{"data":{"repository":{"issues":{"nodes":[],"pageInfo":{"hasNextPage":false}}}},"errors":[{"type":"FORBIDDEN"}]}`,
			`{"data":{"repository":{"issues":{"nodes":[`,
		}
		check := func(pick uint8, after uint8) bool {
			h, g, m := graphRig(t)
			n, bad := 0, answers[int(pick)%len(answers)]
			g.issueFn = func() *reply {
				n++
				if n <= int(after)%2 {
					return nil
				}
				return &reply{status: 200, body: bad}
			}
			got := build(t, h)
			return got.status == 502 && got.Graph == nil && len(partKeys(m)) == 0 && current(m)["claimBy"] == "" && current(m)["build"] == ""
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 30}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a folder that could not be listed is not an empty folder (444:G11)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.graphql = &reply{status: 200, body: `{"data":{"repository":{"object":null}},"errors":[{"type":"FORBIDDEN"}]}`}
		if got := build(t, h); got.status != 502 || len(partKeys(m)) != 0 {
			t.Errorf("%s", got.text)
		}
		h, g, _ = graphRig(t)
		g.pages = nil
		if got := build(t, h); got.State != "current" || len(got.Graph.Nodes) != 1 {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("a repository with no commit keeps nothing (444:G10)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.commits = &reply{status: 409, body: `{"message":"Git Repository is empty."}`}
		if got := build(t, h); got.State != "nothing-to-show" || len(m.parts[graphPK]) != 0 {
			t.Errorf("%s", got.text)
		}
	})
}

func TestGraphCommit(t *testing.T) {
	t.Run("every page is read at the one commit, also when the branch moves (444:G9)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		g.heads = []string{headSHA, secondSHA}
		got := build(t, h)
		for _, body := range g.sent {
			if strings.Contains(body, "Concept") && !strings.Contains(body, headSHA+":.nexus/concepts") {
				t.Errorf("read %s", body)
			}
		}
		if got.Graph == nil || got.Graph.Commit != headSHA {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("the build time is when the issue read started (444:G29)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		var first time.Time
		g.issueFn = func() *reply {
			if first.IsZero() {
				first = time.Now()
				time.Sleep(1100 * time.Millisecond)
			}
			return nil
		}
		got := build(t, h)
		if got.Graph == nil || got.Graph.BuiltAt.After(first) || first.Sub(got.Graph.BuiltAt) > time.Second {
			t.Errorf("%v %v", first, got.text)
		}
	})

	t.Run("a commit that lacks a distill merge is read once more (444:G19)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.heads = []string{headSHA, secondSHA}
		g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Minute}}
		g.compare[mergeSHA] = reply{status: 200, body: `{"status":"ahead"}`}
		if got := build(t, h); got.status != 502 || got.Error != "merge-not-in-commit" || len(partKeys(m)) != 0 || g.reads != 2 {
			t.Errorf("a fresh merge missing: %s", got.text)
		}
	})

	t.Run("a graph contains every distill merge, unless it is over 10 minutes old (444:G19)", func(t *testing.T) {
		check := func(minutes uint8, missing, unknown, distill bool) bool {
			h, g, m := graphRig(t)
			age := time.Duration(int(minutes)%60)*time.Minute + 30*time.Second
			branch := "feature/x"
			if distill {
				branch = "distill/x"
			}
			g.merges = []fakeMerge{{mergeSHA, branch, age}}
			switch {
			case missing && unknown:
				g.compare[mergeSHA] = reply{status: 404, body: `{"message":"Not Found"}`}
			case missing:
				g.compare[mergeSHA] = reply{status: 200, body: `{"status":"diverged"}`}
			}
			got := build(t, h)
			if !distill {
				return got.State == "current" && g.asked("/compare/") == 0
			}
			if missing && age < 10*time.Minute {
				return got.status == 502 && len(partKeys(m)) == 0
			}
			var marks []mergeMark
			_ = json.Unmarshal([]byte(current(m)["marks"]), &marks)
			return got.State == "current" && len(marks) == 1 && marks[0].SHA == mergeSHA && marks[0].Contained == !missing
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 60}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a long list of closed pull requests is completed by search (444:G19)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		for range 100 {
			g.merges = append(g.merges, fakeMerge{secondSHA, "feature/x", time.Hour})
		}
		g.search = reply{status: 200, body: `{"incomplete_results":true,"items":[]}`}
		if got := build(t, h); got.status != 502 || g.asked("/search/issues") != 1 {
			t.Errorf("%s %v", got.text, g.paths)
		}
	})
}

func TestGraphAccess(t *testing.T) {
	t.Run("nothing of a kept graph is returned to a caller who cannot read the repository (444:G1)", func(t *testing.T) {
		h, g, m := graphRig(t)
		build(t, h)
		claim(m, time.Minute)
		check := func(status uint16, building bool) bool {
			code := 201 + int(status)%399
			if code == 204 || code == 304 || code < 200 {
				code = 404
			}
			g.repo = reply{status: code, body: `{"id":42,"default_branch":"main"}`}
			ask := open
			if building {
				ask = build
			}
			before := m.calls
			got := ask(t, h)
			return got.Graph == nil && got.State == "" && got.Error != "" && m.calls == before &&
				!strings.Contains(got.text, headSHA) && !strings.Contains(got.text, "SECRET")
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 100}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a refusal after the access read keeps the sign-in (444:G3)", func(t *testing.T) {
		check := func(which, status uint8) bool {
			h, g, _ := graphRig(t)
			bad := &reply{status: []int{401, 403, 404, 500}[int(status)%4]}
			switch which % 3 {
			case 0:
				g.pulls = bad
			case 1:
				g.commits = bad
			case 2:
				g.graphql = bad
			}
			got := build(t, h)
			return got.status == 502 && got.Error == errGitHub.cause
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 40}); err != nil {
			t.Error(err)
		}
	})

	t.Run("the access read and the merge list come before the first file read (444:G47)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		build(t, h)
		want := []string{"GET /repos/acme/widgets", "GET /repos/acme/widgets/pulls", "GET /repos/acme/widgets/commits"}
		if len(g.paths) < 3 || !slices.Equal(g.paths[:3], want) {
			t.Errorf("%v", g.paths)
		}
	})

	t.Run("a refused merge list is pull request access, and a build names both (444:G47)", func(t *testing.T) {
		h, g, m := graphRig(t)
		pulls := refusal("pull_requests=read")
		g.pulls = &pulls
		if got := build(t, h); got.State != "missing-pull-request-access" || got.AlsoMissing != "" {
			t.Errorf("%s", got.text)
		}
		commits := refusal("contents=read")
		g.commits = &commits
		if got := build(t, h); got.State != "missing-file-access" || got.AlsoMissing != "pull-request-access" || len(m.parts[graphPK]) != 0 {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("with no graph kept, an opening leaves every missing access to the build, which names both (444:G48, 444:G2)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		pulls, commits := refusal("pull_requests=read"), refusal("contents=read")
		g.pulls, g.commits = &pulls, &commits
		if got := open(t, h); got.status != 200 || got.State != "build-due" || got.Graph != nil || len(g.paths) != 1 {
			t.Errorf("opening: %s %v", got.text, g.paths)
		}
		if got := build(t, h); got.State != "missing-file-access" || got.AlsoMissing != "pull-request-access" {
			t.Errorf("build: %s", got.text)
		}
	})

	t.Run("file access refused after the claim still shows the graph kept meanwhile (444:G16, 444:G22)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Hour}}
		otherBuild(t, m, func(o *buildGitHub) { o.heads = []string{secondSHA} })
		g.compare[secondSHA+"..."+mergeSHA] = refusal("contents=read")
		got := build(t, h)
		if got.State != "missing-file-access" || got.Graph == nil || got.Graph.Commit != secondSHA || current(m)["claimBy"] != "" {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("a person without file access never takes the turn to build (444:G16)", func(t *testing.T) {
		for name, refuse := range map[string]func(*buildGitHub){
			"commit": func(g *buildGitHub) { r := refusal("contents=read"); g.commits = &r },
			"comparison": func(g *buildGitHub) {
				g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Hour}}
				g.compare[mergeSHA] = refusal("contents=read")
			},
		} {
			h, g, m := graphRig(t)
			refuse(g)
			if got := build(t, h); got.State != "missing-file-access" || len(m.parts[graphPK]) != 0 {
				t.Errorf("%s: %s", name, got.text)
			}
		}
	})

	t.Run("the token is never stored or returned (444:G44)", func(t *testing.T) {
		h, _, m := graphRig(t)
		got := build(t, h)
		if strings.Contains(got.text, secretToken) || strings.Contains(fmt.Sprint(m.parts), secretToken) {
			t.Error("the token leaked")
		}
	})

	t.Run("a build changes no planning record and no daily update (444:G45)", func(t *testing.T) {
		h, _, m := graphRig(t)
		m.parts["repo#42"] = map[string]store.Item{"sprint#1": {SK: "sprint#1", Attrs: map[string]string{"title": "S"}}}
		m.parts["updates#42"] = map[string]store.Item{"u": {SK: "u", Attrs: map[string]string{"words": "w"}}}
		build(t, h)
		if len(m.parts) != 3 || len(m.parts["repo#42"]) != 1 || len(m.parts["updates#42"]) != 1 {
			t.Errorf("%v", m.parts)
		}
	})
}

func TestBuildDurationIsLogged(t *testing.T) {
	var logs bytes.Buffer
	prev := slog.Default()
	// No level is set, so only info and above is written, as on the deployed backend.
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })
	h, g, _ := graphRig(t)
	logged := func(ask func(*testing.T, *Handler) graphResult) string {
		logs.Reset()
		ask(t, h)
		return logs.String()
	}
	const line = `level=INFO msg="feature graph build ended"`

	if got := logged(open); strings.Contains(got, line) {
		t.Errorf("an opening logs a build: %s", got)
	}
	g.graphql = &reply{status: 500}
	if got := logged(build); strings.Count(got, line) != 1 || !strings.Contains(got, "duration=") || !strings.Contains(got, "kept=false") {
		t.Errorf("a failed build: %s", got)
	}
	g.graphql = nil
	got := logged(build)
	if strings.Count(got, line) != 1 || !strings.Contains(got, "duration=") || !strings.Contains(got, "kept=true") {
		t.Errorf("a build: %s", got)
	}
	if strings.Contains(got, secretToken) || strings.Contains(got, "SECRETFEATURE") {
		t.Errorf("the log holds a token or a title: %s", got)
	}
	if got := logged(build); !strings.Contains(got, "kept=false") {
		t.Errorf("a build request that finds a current graph: %s", got)
	}
}

func TestOneBuildAtATime(t *testing.T) {
	t.Run("a live claim answers being built and saves nothing (444:G14)", func(t *testing.T) {
		h, g, m := graphRig(t)
		claim(m, time.Minute)
		before := current(m)
		if got := open(t, h); got.State != "building" || len(g.paths) != 1 {
			t.Errorf("opening: %s %v", got.text, g.paths)
		}
		if got := build(t, h); got.State != "building" || g.issueReads() != 0 || !reflect.DeepEqual(current(m), before) {
			t.Errorf("build: %s", got.text)
		}
		claim(m, -time.Second)
		if got := build(t, h); got.State != "current" {
			t.Errorf("expired claim: %s", got.text)
		}
	})

	t.Run("the claim lasts past the backend's time limit (444:G14)", func(t *testing.T) {
		h, g, m := graphRig(t)
		var until time.Time
		g.issueFn = func() *reply {
			until, _ = time.Parse(time.RFC3339, current(m)["claimUntil"])
			return nil
		}
		build(t, h)
		if left := time.Until(until); left < 55*time.Second || left > 61*time.Second {
			t.Errorf("%v", left)
		}
	})

	t.Run("a graph kept meanwhile that holds the merges is the answer (444:G14)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Hour}}
		otherBuild(t, m, func(o *buildGitHub) {
			o.heads, o.merges = []string{secondSHA}, []fakeMerge{{mergeSHA, "distill/x", time.Hour}}
		})
		got := build(t, h)
		if got.State != "current" || got.Graph.Commit != secondSHA || g.issueReads() != 0 || current(m)["claimBy"] != "" {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("a graph kept meanwhile that lacks a merge is replaced, and stays as the previous one (444:G14, 444:G52)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Hour}}
		otherBuild(t, m, func(o *buildGitHub) { o.heads = []string{secondSHA} })
		// The other graph's commit does not contain the merge, and this build's commit does.
		g.compare[secondSHA+"..."+mergeSHA] = reply{status: 200, body: `{"status":"ahead"}`}
		got := build(t, h)
		if got.State != "current" || got.Graph.Commit != headSHA || g.issueReads() == 0 {
			t.Fatalf("%s", got.text)
		}
		previous := current(m)["prevBuild"]
		if previous == "" || !slices.Contains(partKeys(m), partKey(previous, 0)) || len(partKeys(m)) != 2 {
			t.Errorf("%v %v", partKeys(m), current(m))
		}
	})

	t.Run("a build that lost its turn keeps nothing (444:G14)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.issueFn = func() *reply {
			if current(m)["claimBy"] != "other" {
				claim(m, time.Minute)
			}
			return nil
		}
		got := build(t, h)
		if got.State != "building" || current(m)["claimBy"] != "other" || current(m)["build"] != "" || len(partKeys(m)) != 0 {
			t.Errorf("%s %v", got.text, partKeys(m))
		}
	})

	t.Run("a kept graph stays usable while another build runs (444:G22)", func(t *testing.T) {
		h, _, m := graphRig(t)
		build(t, h)
		claim(m, time.Minute)
		for _, got := range []graphResult{open(t, h), build(t, h)} {
			if got.State != "building" || got.Graph == nil || got.Graph.Commit != headSHA {
				t.Errorf("%s", got.text)
			}
		}
	})
}

func (m *memStore) QueryConsistent(_ context.Context, pk, prefix string) ([]store.Item, error) {
	m.calls++
	if m.fail {
		return nil, context.DeadlineExceeded
	}
	var out []store.Item
	for sk, it := range m.parts[pk] {
		if strings.HasPrefix(sk, prefix) {
			out = append(out, it)
		}
	}
	return out, nil
}

var errLost = errors.New("the answer was lost")

// lossyStore loses the answer of chosen guarded saves: the save is done, or not, and an error
// comes back either way.
type lossyStore struct {
	*memStore
	saves int
	lose  map[int]bool // the guarded save to answer with an error, and whether it was done
}

func (l *lossyStore) PutGuarded(ctx context.Context, pk string, it store.Item, was string) error {
	l.saves++
	done, lost := l.lose[l.saves]
	if !lost {
		return l.memStore.PutGuarded(ctx, pk, it, was)
	}
	if done {
		if err := l.memStore.PutGuarded(ctx, pk, it, was); err != nil {
			return err
		}
	}
	return errLost
}

// brokenGraph says the current record names a build whose parts are not all stored.
func brokenGraph(m *memStore) bool {
	attrs := current(m)
	if attrs["build"] == "" {
		return false
	}
	n, _ := strconv.Atoi(attrs["parts"])
	for i := range n {
		if _, ok := m.parts[graphPK][partKey(attrs["build"], i)]; !ok {
			return true
		}
	}
	return false
}

func TestNoStoredPartOfAKeptGraphIsLost(t *testing.T) {
	t.Run("losing the answer to any save never deletes a kept part (444:G52, 444:G12)", func(t *testing.T) {
		check := func(mask, done uint8) bool {
			h, _, m := graphRig(t)
			l := &lossyStore{memStore: m, lose: map[int]bool{}}
			for i := range 4 {
				if mask&(1<<i) != 0 {
					l.lose[i+1] = done&(1<<i) != 0
				}
			}
			h.Store = l
			got := build(t, h)
			if brokenGraph(m) {
				return false
			}
			if current(m)["build"] != "" {
				return got.State == "current" && got.Graph != nil && open(t, h).Graph != nil
			}
			// Nothing was kept, so the answer holds no graph.
			return got.Graph == nil
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 120}); err != nil {
			t.Error(err)
		}
	})

	t.Run("the graph kept until now stays, and the one before it goes (444:G52, 444:G12)", func(t *testing.T) {
		h, _, m := graphRig(t)
		var first string
		for i := range 3 {
			if i > 0 {
				// An unknown format counts as no kept graph, so the next build replaces it.
				m.parts[graphPK]["current"].Attrs["format"] = "0"
			}
			if got := build(t, h); got.State != "current" {
				t.Fatalf("%s", got.text)
			}
			if i == 0 {
				first = current(m)["build"]
			}
		}
		keys := partKeys(m)
		if len(keys) != 2 || slices.Contains(keys, partKey(first, 0)) || current(m)["prevBuild"] == "" ||
			!slices.Contains(keys, partKey(current(m)["prevBuild"], 0)) {
			t.Errorf("%v %v", keys, current(m))
		}
	})

	t.Run("a failed build leaves the earlier graph and releases its turn (444:G21, 444:G52)", func(t *testing.T) {
		h, _, m := graphRig(t)
		build(t, h)
		m.parts[graphPK]["current"].Attrs["format"] = "0"
		before := partKeys(m)
		h.Store = &lossyStore{memStore: m, lose: map[int]bool{2: false, 3: false}}
		got := build(t, h)
		if got.Error != errStore.cause || current(m)["claimBy"] != "" || !slices.Equal(partKeys(m), before) {
			t.Errorf("%s %v %v", got.text, partKeys(m), current(m))
		}
		h.Store = m
		if got := build(t, h); got.State != "current" {
			t.Errorf("the next build: %s", got.text)
		}
	})
}

// noise makes text that does not compress away.
func noise(seed int64, n int) string {
	b := make([]byte, n)
	rand.New(rand.NewSource(seed)).Read(b)
	return base64.StdEncoding.EncodeToString(b)
}

func TestGraphParts(t *testing.T) {
	t.Run("no part exceeds one record, and the parts join to the whole (444:G13)", func(t *testing.T) {
		check := func(size uint32) bool {
			text := noise(int64(size), int(size%1_500_000))
			parts := splitParts(text)
			for _, p := range parts {
				if len(p) == 0 || len(p) > partSize || partSize > 390*1024 {
					return false
				}
			}
			return strings.Join(parts, "") == text
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 40}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a graph of several parts is kept and served whole (444:G13, 444:G12)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.issues["feature"][0].Body = noise(1, 700_000)
		got := build(t, h)
		if len(partKeys(m)) < 2 || !reflect.DeepEqual(open(t, h).Graph, got.Graph) {
			t.Errorf("%d parts: %d", len(partKeys(m)), got.status)
		}
	})

	t.Run("a graph too big for one answer fails and leaves the earlier one (444:G13)", func(t *testing.T) {
		h, g, m := graphRig(t)
		build(t, h)
		m.parts[graphPK]["current"].Attrs["format"] = "0"
		before := partKeys(m)
		g.issues["feature"][0].Body = noise(2, 5_000_000)
		got := build(t, h)
		if got.Error != "graph-too-large" || !slices.Equal(partKeys(m), before) || current(m)["claimBy"] != "" {
			t.Errorf("%s %v", got.Error, partKeys(m))
		}
	})

	t.Run("a damaged, incomplete or unknown graph counts as none (444:G17)", func(t *testing.T) {
		h, g, m := graphRig(t)
		g.issues["feature"][0].Body = noise(3, 400_000)
		build(t, h)
		kept := m.parts[graphPK]
		check := func(which uint8, at uint32) bool {
			copied := map[string]store.Item{}
			for sk, it := range kept {
				attrs := map[string]string{}
				for k, v := range it.Attrs {
					attrs[k] = v
				}
				copied[sk] = store.Item{SK: sk, Attrs: attrs}
			}
			m.parts[graphPK] = copied
			attrs := copied["current"].Attrs
			key := partKey(attrs["build"], 0)
			data := []byte(copied[key].Attrs["data"])
			switch which % 5 {
			case 0:
				delete(copied, key)
			case 1:
				i := int(at) % len(data)
				data[i] ^= 1
				copied[key].Attrs["data"] = string(data)
			case 2:
				copied[key].Attrs["data"] = string(data[:int(at)%len(data)])
			case 3:
				attrs["format"] = "2"
			case 4:
				attrs["parts"] = strconv.Itoa(int(at%5) * 7)
			}
			got := open(t, h)
			return got.State == "build-due" && got.Graph == nil
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 60}); err != nil {
			t.Error(err)
		}
		if got := build(t, h); got.State != "current" || got.Graph == nil {
			t.Errorf("%s", got.text)
		}
	})
}
