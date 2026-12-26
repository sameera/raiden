package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

const secretToken = "ghu_lead_token_secret"

// memStore is Raiden's table in memory. It counts every call, so a test can prove the store was
// never reached.
type memStore struct {
	parts map[string]map[string]store.Item
	calls int
	fail  bool
	// Every write fails, while reads still succeed (epic #149).
	failPut bool
	// Epic #263: runs just before each guarded save, so a test can land another write between the
	// read and the save it guards.
	beforeGuarded func()
}

func newMemStore() *memStore { return &memStore{parts: map[string]map[string]store.Item{}} }

func (m *memStore) Query(_ context.Context, pk string) ([]store.Item, error) {
	m.calls++
	if m.fail {
		return nil, context.DeadlineExceeded
	}
	var out []store.Item
	for _, it := range m.parts[pk] {
		out = append(out, it)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].SK < out[j].SK })
	return out, nil
}

func (m *memStore) Put(_ context.Context, pk string, it store.Item) error {
	m.calls++
	if m.failPut {
		return context.DeadlineExceeded
	}
	if m.parts[pk] == nil {
		m.parts[pk] = map[string]store.Item{}
	}
	m.parts[pk][it.SK] = it
	return nil
}

// PutGuarded enforces the same condition as the real store: the saved revision must still be `was`.
func (m *memStore) PutGuarded(_ context.Context, pk string, it store.Item, was string) error {
	m.calls++
	if m.beforeGuarded != nil {
		hook := m.beforeGuarded
		m.beforeGuarded = nil
		hook()
	}
	if m.failPut {
		return context.DeadlineExceeded
	}
	cur, ok := m.parts[pk][it.SK]
	if (was == "" && ok) || (was != "" && cur.Attrs[store.RevAttr] != was) {
		return store.ErrConflict
	}
	if m.parts[pk] == nil {
		m.parts[pk] = map[string]store.Item{}
	}
	m.parts[pk][it.SK] = it
	return nil
}

func (m *memStore) Delete(_ context.Context, pk, sk string) error {
	m.calls++
	delete(m.parts[pk], sk)
	return nil
}

type fakeIteration struct {
	ID, Title, Start string
	Duration         int
}

type fakeField struct {
	ID, Created, Name string
	Iterations        []fakeIteration
	Completed         []fakeIteration
	// The field's default iteration length, in days.
	Duration int
}

type fakeProject struct {
	ID, Created string
	Fields      []fakeField
}

type fakeMilestone struct {
	ID, Title, Due, Description, State, Closed string
	Number                                     int
}

// graphGitHub plays GitHub's GraphQL endpoint for the sync.
type graphGitHub struct {
	databaseID int
	// The caller's role on the repository, as GraphQL's viewerPermission names it.
	permission  string
	// Epic #393: the repository's GraphQL visibility. Empty means private, "NULL" answers null.
	visibility string
	// Errors GitHub returns beside a repository that the updates reads can still see.
	readerErrors []any
	// The owner's GraphQL type: "User" or "Organization". Empty means an organization.
	ownerType string
	// Story #292, R1: how GitHub refuses the linked-projects read. A status refuses the whole
	// request, projectsErrors adds GraphQL errors, and projectsNull answers a null list.
	projectsStatus int
	projectsErrors []any
	projectsNull   bool
	missingRepo    bool
	reject      bool
	rateLimited bool
	projects    []fakeProject
	// Projects the caller cannot read by identity.
	unreadable map[string]bool
	milestones []fakeMilestone
	// Milestones per page; 0 means all on one page.
	milestonePage int
	// The repository each issue identity belongs to, by GitHub's databaseId. An issue not named
	// here does not exist for the caller (story #114).
	issueRepos map[string]int
	// Epic #149: the project items of each issue, by project, and each item's iteration value.
	items map[string]map[string]string
	value map[string]string
	// GitHub refuses every project write, as it does without the permission.
	refuseWrite bool
	// Epic #214: the body of each REST milestone create, and what GitHub answers it when the status
	// is set. A created milestone also shows in later syncs.
	creates      []map[string]any
	createStatus int
	createBody   string
	createHeader map[string]string
	// Epic #214: what GitHub does to the earlier iterations while it replaces a field's list, and
	// whether it hides the sprint field from the caller.
	tamper      func([]fakeIteration) []fakeIteration
	hiddenField bool
	// The variables of each mutation, in order.
	writes  []map[string]any
	queries []string
	auths   []string
	methods []string
	paths   []string
}

func iterJSON(list []fakeIteration) []map[string]any {
	out := []map[string]any{}
	for _, it := range list {
		out = append(out, map[string]any{"id": it.ID, "title": it.Title, "startDate": it.Start, "duration": it.Duration})
	}
	return out
}

func (g *graphGitHub) server(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		g.methods = append(g.methods, r.Method)
		g.paths = append(g.paths, r.URL.Path)
		g.auths = append(g.auths, r.Header.Get("authorization"))
		if strings.HasPrefix(r.URL.Path, "/repos/") {
			g.createMilestone(w, r)
			return
		}
		var in struct {
			Query     string         `json:"query"`
			Variables map[string]any `json:"variables"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		g.queries = append(g.queries, in.Query)
		w.Header().Set("content-type", "application/json")
		if g.reject {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"message":"Bad credentials"}`))
			return
		}
		if g.rateLimited {
			w.Header().Set("x-ratelimit-remaining", "0")
			w.WriteHeader(http.StatusForbidden)
			return
		}
		write := func(v any) { _ = json.NewEncoder(w).Encode(v) }
		switch {
		case strings.HasPrefix(in.Query, "query GoalRepo"):
			if g.missingRepo {
				write(map[string]any{"data": map[string]any{"repository": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository"}}}})
				return
			}
			write(map[string]any{"data": map[string]any{"repository": map[string]any{
				"databaseId": g.databaseID, "viewerPermission": g.permission,
			}}})
		case strings.HasPrefix(in.Query, "query MoveCheck"):
			if g.missingRepo {
				write(map[string]any{"data": map[string]any{"repository": nil, "node": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository"}}}})
				return
			}
			repo := map[string]any{"databaseId": g.databaseID, "viewerPermission": g.permission}
			id, _ := in.Variables["issue"].(string)
			owner, ok := g.issueRepos[id]
			if !ok {
				write(map[string]any{"data": map[string]any{"repository": repo, "node": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"node"}}}})
				return
			}
			write(map[string]any{"data": map[string]any{"repository": repo,
				"node": map[string]any{"repository": map[string]any{"databaseId": owner}}}})
		case strings.HasPrefix(in.Query, "query SwitchRepo"), strings.HasPrefix(in.Query, "query Identity"):
			if g.missingRepo {
				write(map[string]any{"data": map[string]any{"repository": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository"}}}})
				return
			}
			ownerType := g.ownerType
			if ownerType == "" {
				ownerType = "Organization"
			}
			write(map[string]any{"data": map[string]any{"repository": map[string]any{
				"databaseId":       g.databaseID,
				"viewerPermission": g.permission,
				"owner":            map[string]any{"__typename": ownerType},
			}}})
		case strings.HasPrefix(in.Query, "query UpdatesRepo"):
			if g.missingRepo {
				write(map[string]any{"data": map[string]any{"repository": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository"}}}})
				return
			}
			write(g.withReaderErrors(map[string]any{"data": map[string]any{"repository": g.readerRepo()}}))
		case strings.HasPrefix(in.Query, "query IssueHistory"):
			g.history(write, in.Variables)
		case strings.HasPrefix(in.Query, "query Projects"):
			if g.projectsStatus != 0 {
				w.WriteHeader(g.projectsStatus)
				return
			}
			if g.projectsNull || len(g.projectsErrors) > 0 {
				var repo any
				if !g.projectsNull {
					repo = map[string]any{"projectsV2": nil}
				}
				write(map[string]any{"data": map[string]any{"repository": repo}, "errors": g.projectsErrors})
				return
			}
			projects := []any{}
			for _, p := range g.projects {
				fields := []any{}
				for _, f := range p.Fields {
					fields = append(fields, map[string]any{"id": f.ID, "createdAt": f.Created})
				}
				// A non-iteration field comes back as an empty object.
				fields = append(fields, map[string]any{})
				projects = append(projects, map[string]any{"id": p.ID, "createdAt": p.Created, "fields": map[string]any{"nodes": fields}})
			}
			write(map[string]any{"data": map[string]any{"repository": map[string]any{
				"projectsV2": map[string]any{"nodes": projects},
			}}})
		case strings.HasPrefix(in.Query, "query Milestones"):
			nodes := []any{}
			start := 0
			if c, ok := in.Variables["cursor"].(string); ok {
				start, _ = strconv.Atoi(c)
			}
			end := len(g.milestones)
			if g.milestonePage > 0 && start+g.milestonePage < end {
				end = start + g.milestonePage
			}
			var next any
			if end < len(g.milestones) {
				next = strconv.Itoa(end)
			}
			for _, m := range g.milestones[start:end] {
				var due any
				if m.Due != "" {
					due = m.Due
				}
				var closed any
				if m.Closed != "" {
					closed = m.Closed
				}
				nodes = append(nodes, map[string]any{"id": m.ID, "number": m.Number, "title": m.Title, "dueOn": due,
					"description": m.Description, "state": m.State, "closedAt": closed})
			}
			write(map[string]any{"data": map[string]any{"repository": map[string]any{"milestones": map[string]any{
				"pageInfo": map[string]any{"hasNextPage": next != nil, "endCursor": next}, "nodes": nodes,
			}}}})
		case strings.HasPrefix(in.Query, "query Source"):
			id, _ := in.Variables["id"].(string)
			if g.unreadable[id] {
				write(map[string]any{"data": map[string]any{"node": nil},
					"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"node"}}}})
				return
			}
			write(map[string]any{"data": map[string]any{"node": map[string]any{"id": id}}})
		case strings.HasPrefix(in.Query, "query SprintField"):
			id, _ := in.Variables["field"].(string)
			if f := g.field(id); f != nil && !g.hiddenField {
				write(map[string]any{"data": map[string]any{"node": fieldJSON(f)}})
				return
			}
			write(map[string]any{"data": map[string]any{"node": nil},
				"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"node"}}}})
		case strings.HasPrefix(in.Query, "query Iterations"):
			id, _ := in.Variables["id"].(string)
			for _, p := range g.projects {
				for _, f := range p.Fields {
					if f.ID == id {
						write(map[string]any{"data": map[string]any{"node": map[string]any{"id": f.ID, "name": f.Name, "configuration": map[string]any{
							"iterations": iterJSON(f.Iterations), "completedIterations": iterJSON(f.Completed),
						}}}})
						return
					}
				}
			}
			write(map[string]any{"data": map[string]any{"node": nil}})
		case strings.HasPrefix(in.Query, "query MoveItem"):
			id, _ := in.Variables["issue"].(string)
			nodes := []any{}
			for project, item := range g.items[id] {
				nodes = append(nodes, map[string]any{"id": item, "project": map[string]any{"id": project}})
			}
			write(map[string]any{"data": map[string]any{"node": map[string]any{"projectItems": map[string]any{"nodes": nodes}}}})
		case strings.HasPrefix(in.Query, "mutation "):
			vars := map[string]any{"op": strings.SplitN(strings.Fields(in.Query)[1], "(", 2)[0]}
			for k, v := range in.Variables {
				vars[k] = v
			}
			g.writes = append(g.writes, vars)
			if g.refuseWrite {
				write(map[string]any{"data": nil, "errors": []any{map[string]any{"type": "FORBIDDEN", "message": "Resource not accessible by integration " + "SECRET-DETAIL"}}})
				return
			}
			switch vars["op"] {
			case "AddIteration":
				id, _ := in.Variables["field"].(string)
				f := g.field(id)
				config, _ := in.Variables["config"].(map[string]any)
				list, _ := config["iterations"].([]any)
				var kept []fakeIteration
				for i, raw := range list {
					m, _ := raw.(map[string]any)
					it := fakeIteration{ID: "new" + strconv.Itoa(i)}
					if old, ok := m["id"].(string); ok {
						it.ID = old
					}
					it.Title, _ = m["title"].(string)
					it.Start, _ = m["startDate"].(string)
					d, _ := m["duration"].(float64)
					it.Duration = int(d)
					kept = append(kept, it)
				}
				if g.tamper != nil {
					kept = g.tamper(kept)
				}
				f.Iterations, f.Completed = kept, nil
				write(map[string]any{"data": map[string]any{"updateProjectV2Field": map[string]any{"projectV2Field": fieldJSON(f)}}})
			case "AddItem":
				content, _ := in.Variables["content"].(string)
				project, _ := in.Variables["project"].(string)
				if g.items == nil {
					g.items = map[string]map[string]string{}
				}
				if g.items[content] == nil {
					g.items[content] = map[string]string{}
				}
				g.items[content][project] = "IT_" + content
				write(map[string]any{"data": map[string]any{"addProjectV2ItemById": map[string]any{"item": map[string]any{"id": "IT_" + content}}}})
			case "SetIteration":
				item, _ := in.Variables["item"].(string)
				iter, _ := in.Variables["iteration"].(string)
				if g.value == nil {
					g.value = map[string]string{}
				}
				g.value[item] = iter
				write(map[string]any{"data": map[string]any{"updateProjectV2ItemFieldValue": map[string]any{"projectV2Item": map[string]any{"id": item}}}})
			case "ClearIteration":
				item, _ := in.Variables["item"].(string)
				delete(g.value, item)
				write(map[string]any{"data": map[string]any{"clearProjectV2ItemFieldValue": map[string]any{"projectV2Item": map[string]any{"id": item}}}})
			default:
				t.Errorf("unexpected mutation %q", in.Query)
				w.WriteHeader(http.StatusBadRequest)
			}
		default:
			t.Errorf("unexpected query %q", in.Query)
			w.WriteHeader(http.StatusBadRequest)
		}
	}))
}

// createMilestone plays GitHub's REST milestone create.
func (g *graphGitHub) createMilestone(w http.ResponseWriter, r *http.Request) {
	var body map[string]any
	_ = json.NewDecoder(r.Body).Decode(&body)
	g.creates = append(g.creates, body)
	w.Header().Set("content-type", "application/json")
	if g.createStatus != 0 {
		for k, v := range g.createHeader {
			w.Header().Set(k, v)
		}
		w.WriteHeader(g.createStatus)
		_, _ = w.Write([]byte(g.createBody))
		return
	}
	n := len(g.milestones) + 1
	str := func(k string) string { v, _ := body[k].(string); return v }
	m := fakeMilestone{ID: "MI_new" + strconv.Itoa(n), Number: n, Title: str("title"), Description: str("description"), State: "OPEN"}
	var due any
	// GitHub keeps the day it was sent and sets its own time of day.
	if d := str("due_on"); d != "" {
		m.Due = d[:10] + "T08:00:00Z"
		due = m.Due
	}
	g.milestones = append(g.milestones, m)
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]any{"node_id": m.ID, "number": m.Number, "title": m.Title, "due_on": due,
		"description": m.Description, "state": "open"})
}

func (g *graphGitHub) field(id string) *fakeField {
	for i := range g.projects {
		for j := range g.projects[i].Fields {
			if g.projects[i].Fields[j].ID == id {
				return &g.projects[i].Fields[j]
			}
		}
	}
	return nil
}

func fieldJSON(f *fakeField) map[string]any {
	return map[string]any{"id": f.ID, "name": f.Name, "configuration": map[string]any{
		"duration": f.Duration, "iterations": iterJSON(f.Iterations), "completedIterations": iterJSON(f.Completed),
	}}
}

func syncHandler(t *testing.T, g *graphGitHub, s *memStore) *Handler {
	srv := g.server(t)
	t.Cleanup(srv.Close)
	return &Handler{
		DB:    fakeDB{},
		Store: s,
		Auth: &AuthConfig{
			AllowedOrigins: []string{webOrigin, extOrigin},
			APIURL:         srv.URL,
			HTTP:           srv.Client(),
		},
	}
}

func syncReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := events.APIGatewayV2HTTPRequest{RawPath: "/grooming/sync", Body: body, Headers: map[string]string{}}
	r.RequestContext.HTTP.Method = "POST"
	if origin != "" {
		r.Headers["origin"] = origin
	}
	if token != "" {
		r.Headers["authorization"] = "Bearer " + token
	}
	return r
}

const widgets = `{"owner":"acme","name":"widgets"}`

type syncAnswer struct {
	Repository int `json:"repository"`
	Source     *struct {
		Project   string `json:"project"`
		Field     string `json:"field"`
		FieldName string `json:"fieldName"`
	} `json:"source"`
	Sprints []struct {
		ID        string `json:"id"`
		Field     string `json:"field"`
		Iteration string `json:"iteration"`
		Name      string `json:"name"`
		Start     string `json:"start"`
		End       string `json:"end"`
		Origin    string `json:"origin"`
	} `json:"sprints"`
	Milestones []struct {
		ID          string `json:"id"`
		Number      int    `json:"number"`
		Title       string `json:"title"`
		Due         string `json:"due"`
		Description string `json:"description"`
		State       string `json:"state"`
		Closed      string `json:"closed"`
		Origin      string `json:"origin"`
	} `json:"milestones"`
	Goals []struct {
		Sprint string `json:"sprint"`
		Text   string `json:"text"`
	} `json:"goals"`
	// Story #114: every sprint assignment record; a nil sprint is the no-sprint mark.
	Assignments []struct {
		Issue  string  `json:"issue"`
		Sprint *string `json:"sprint"`
	} `json:"assignments"`
	// Epic #149: every saved band order; a nil band is the no-sprint band.
	Orders  []orderAnswer `json:"orders"`
	MayEdit bool          `json:"mayEdit"`
	// Story #292: whether a user account owns the repository, and whether it is on a Raiden Project.
	OwnerUser bool `json:"ownerUser"`
	OnRaiden  bool `json:"onRaiden"`
	Error   string        `json:"error"`
}

type orderAnswer struct {
	Band   *string  `json:"band"`
	Issues []string `json:"issues"`
}

func runSync(t *testing.T, h *Handler, r events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, syncAnswer) {
	t.Helper()
	res, err := h.Handle(context.Background(), r)
	if err != nil {
		t.Fatal(err)
	}
	var a syncAnswer
	_ = json.Unmarshal([]byte(res.Body), &a)
	return res, a
}

func twoProjects() []fakeProject {
	return []fakeProject{
		{ID: "PVT_late", Created: "2025-06-01T00:00:00Z", Fields: []fakeField{{ID: "F_late", Created: "2025-06-01T00:00:00Z",
			Iterations: []fakeIteration{{ID: "x1", Title: "Wrong", Start: "2026-01-01", Duration: 14}}}}},
		{ID: "PVT_none", Created: "2024-01-01T00:00:00Z"},
		{ID: "PVT_early", Created: "2025-01-01T00:00:00Z", Fields: []fakeField{
			{ID: "F_second", Created: "2025-03-01T00:00:00Z", Iterations: []fakeIteration{{ID: "y1", Title: "Wrong too", Start: "2026-01-01", Duration: 7}}},
			{ID: "F_first", Created: "2025-02-01T00:00:00Z", Name: "Iteration",
				Iterations: []fakeIteration{{ID: "a2", Title: "Sprint 2", Start: "2026-11-16", Duration: 14}, {ID: "a3", Title: "Sprint 3", Start: "2026-11-30", Duration: 14}},
				Completed:  []fakeIteration{{ID: "a1", Title: "Sprint 1", Start: "2026-11-02", Duration: 14}}},
		}},
	}
}

// G3: the backend refuses an unknown origin, a missing origin, or a missing token before it reads
// Raiden's records or calls GitHub.
func TestSyncRefusesBeforeReading(t *testing.T) {
	cases := []struct {
		name, origin, token string
		want                int
	}{
		{"no origin", "", secretToken, 403},
		{"other origin", "https://evil.example", secretToken, 403},
		{"no token", webOrigin, "", 401},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, projects: twoProjects()}
			s := newMemStore()
			res, _ := runSync(t, syncHandler(t, g, s), syncReq(c.origin, c.token, widgets))
			if res.StatusCode != c.want {
				t.Fatalf("status %d, want %d", res.StatusCode, c.want)
			}
			if s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("store calls %d, GitHub calls %d; want none", s.calls, len(g.queries))
			}
		})
	}
}

// R3, D13: the preflight from a configured origin allows the token header.
func TestSyncPreflightAllowsTokenHeader(t *testing.T) {
	h := syncHandler(t, &graphGitHub{}, newMemStore())
	r := syncReq(extOrigin, "", "")
	r.RequestContext.HTTP.Method = "OPTIONS"
	res, _ := runSync(t, h, r)
	if res.StatusCode != 204 || res.Headers["access-control-allow-origin"] != extOrigin {
		t.Fatalf("preflight %d %v", res.StatusCode, res.Headers)
	}
	if !strings.Contains(res.Headers["access-control-allow-headers"], "authorization") {
		t.Fatalf("allow-headers %q lacks authorization", res.Headers["access-control-allow-headers"])
	}
}

func TestSyncIsOffWithoutConfig(t *testing.T) {
	h := &Handler{DB: fakeDB{}}
	res, _ := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 404 {
		t.Fatalf("status %d, want 404", res.StatusCode)
	}
}

func TestSyncRejectsBadRepositoryName(t *testing.T) {
	g := &graphGitHub{databaseID: 7}
	s := newMemStore()
	res, _ := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, `{"owner":"acme","name":"../x"}`))
	if res.StatusCode != 400 || s.calls != 0 || len(g.queries) != 0 {
		t.Fatalf("status %d, store %d, GitHub %d", res.StatusCode, s.calls, len(g.queries))
	}
}

// G4: GitHub refuses the caller for the repository, so no record is read or written.
func TestSyncCannotReadRepository(t *testing.T) {
	g := &graphGitHub{missingRepo: true}
	s := newMemStore()
	res, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 403 || a.Error != "cannot-read" || s.calls != 0 {
		t.Fatalf("status %d error %q store calls %d", res.StatusCode, a.Error, s.calls)
	}
}

// G6: rejected credentials come back as 401, so the client renews once and retries once.
func TestSyncRejectedToken(t *testing.T) {
	g := &graphGitHub{reject: true}
	s := newMemStore()
	res, _ := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 401 || s.calls != 0 {
		t.Fatalf("status %d store calls %d", res.StatusCode, s.calls)
	}
}

func TestSyncRateLimit(t *testing.T) {
	g := &graphGitHub{rateLimited: true}
	res, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 429 || a.Error != "rate-limit" {
		t.Fatalf("status %d error %q", res.StatusCode, a.Error)
	}
}

// Story #85 AC1, D3, G8, G10, G13: the earliest-created linked project with an iteration field
// supplies the sprints, active and completed, with GitHub's names and dates, marked as synced.
func TestSyncHoldsOneSprintPerIteration(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	res, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 {
		t.Fatalf("status %d body %s", res.StatusCode, res.Body)
	}
	if a.Repository != 7 || a.Source == nil || a.Source.Project != "PVT_early" || a.Source.Field != "F_first" {
		t.Fatalf("source %+v repository %d", a.Source, a.Repository)
	}
	got := []string{}
	for _, sp := range a.Sprints {
		got = append(got, sp.Name+" "+sp.Start+".."+sp.End+" "+sp.Origin+" "+sp.Field+"/"+sp.Iteration)
	}
	want := []string{
		"Sprint 1 2026-11-02..2026-11-15 github F_first/a1",
		"Sprint 2 2026-11-16..2026-11-29 github F_first/a2",
		"Sprint 3 2026-11-30..2026-12-13 github F_first/a3",
	}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("sprints\n got %v\nwant %v", got, want)
	}
	if len(s.parts["repo#7"]) != 4 {
		t.Fatalf("partition %v", s.parts["repo#7"])
	}
	// G13: a second lead, GitHub unchanged, gets the same project, and nothing is rewritten.
	before := s.calls
	_, b := runSync(t, h, syncReq(extOrigin, "another_token", widgets))
	if b.Source == nil || b.Source.Project != "PVT_early" || len(b.Sprints) != 3 {
		t.Fatalf("second sync %+v", b)
	}
	if s.calls != before+1 {
		t.Fatalf("an unchanged sync wrote records: %d calls", s.calls-before)
	}
}

// The answer names the source field as GitHub names it now, read with its iterations. The name is
// never stored, so a renamed field shows its new name and the sync writes nothing for it.
func TestSyncAnswersSourceFieldName(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if a.Source == nil || a.Source.FieldName != "Iteration" {
		t.Fatalf("source %+v", a.Source)
	}
	if _, ok := s.parts["repo#7"]["source"].Attrs["fieldName"]; ok {
		t.Fatalf("field name stored: %v", s.parts["repo#7"]["source"].Attrs)
	}
	g.projects[2].Fields[1].Name = "Sprint"
	before := s.calls
	_, b := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if b.Source == nil || b.Source.FieldName != "Sprint" || b.Source.Field != "F_first" {
		t.Fatalf("after rename %+v", b.Source)
	}
	if s.calls != before+1 {
		t.Fatalf("a field rename wrote records: %d calls", s.calls-before)
	}
}

// Story #85 AC2, D4, G10, G12, G17: added, renamed, re-dated and removed iterations are matched
// after the next sync, identity is kept, and records the sync does not own are never touched.
func TestSyncFollowsGitHubChanges(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	s.parts["repo#7"]["sprint#raiden#1"] = store.Item{SK: "sprint#raiden#1", Attrs: map[string]string{"origin": "raiden", "name": "Own", "start": "2027-01-01", "end": "2027-01-14"}}
	s.parts["repo#7"]["goal#sprint#F_first#a1"] = store.Item{SK: "goal#sprint#F_first#a1", Attrs: map[string]string{"text": "Ship it"}}
	f := &g.projects[2].Fields[1]
	f.Iterations = []fakeIteration{
		{ID: "a2", Title: "Sprint Two", Start: "2026-11-16", Duration: 14},
		{ID: "a3", Title: "Sprint 3", Start: "2026-12-01", Duration: 7},
		{ID: "a4", Title: "Sprint 4", Start: "2026-12-14", Duration: 14},
	}
	f.Completed = nil
	res, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 {
		t.Fatalf("status %d", res.StatusCode)
	}
	got := []string{}
	for _, sp := range a.Sprints {
		got = append(got, sp.ID+" "+sp.Name+" "+sp.Start+".."+sp.End+" "+sp.Origin)
	}
	want := []string{
		"F_first#a2 Sprint Two 2026-11-16..2026-11-29 github",
		"F_first#a3 Sprint 3 2026-12-01..2026-12-07 github",
		"F_first#a4 Sprint 4 2026-12-14..2026-12-27 github",
		"raiden#1 Own 2027-01-01..2027-01-14 raiden",
	}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("sprints\n got %v\nwant %v", got, want)
	}
	if _, ok := s.parts["repo#7"]["goal#sprint#F_first#a1"]; !ok {
		t.Fatal("a record keyed to a deleted sprint was deleted")
	}
}

// Story #85 AC3, G15: no linked project means no synced sprints and no error.
func TestSyncNoLinkedProject(t *testing.T) {
	g := &graphGitHub{databaseID: 7}
	res, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 || a.Source != nil || len(a.Sprints) != 0 || a.Sprints == nil {
		t.Fatalf("status %d answer %+v", res.StatusCode, a)
	}
}

// G14: a lead who cannot read the recorded project deletes nothing, changes no pick, and gets the
// named cause.
func TestSyncCannotReadRecordedProject(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	snapshot, _ := json.Marshal(s.parts)
	g.unreadable = map[string]bool{"PVT_early": true}
	g.projects = g.projects[:1]
	res, a := runSync(t, h, syncReq(webOrigin, "outsider", widgets))
	if res.StatusCode != 403 || a.Error != "project-unreadable" {
		t.Fatalf("status %d error %q", res.StatusCode, a.Error)
	}
	after, _ := json.Marshal(s.parts)
	if !bytes.Equal(snapshot, after) {
		t.Fatalf("records changed:\n%s\n%s", snapshot, after)
	}
}

// D3: a reader who finds the recorded project unlinked clears the pick, deletes its synced
// sprints and picks again.
func TestSyncRepicksWhenProjectUnlinked(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	g.projects = g.projects[:2]
	_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if a.Source == nil || a.Source.Project != "PVT_late" || len(a.Sprints) != 1 || a.Sprints[0].Name != "Wrong" {
		t.Fatalf("answer %+v", a)
	}
	for sk := range s.parts["repo#7"] {
		if strings.Contains(sk, "F_first") {
			t.Fatalf("old sprint %s kept", sk)
		}
	}
	// The field is removed from the only project: the pick clears and nothing is held.
	g.projects[0].Fields = nil
	_, b := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if b.Source != nil || len(b.Sprints) != 0 {
		t.Fatalf("answer %+v", b)
	}
	if _, ok := s.parts["repo#7"]["source"]; ok {
		t.Fatal("source kept")
	}
}

// G11: records are keyed by GitHub's permanent identity, so a renamed repository finds them.
func TestSyncKeysOnRepositoryIdentity(t *testing.T) {
	g := &graphGitHub{databaseID: 7, projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	s.parts["repo#7"]["sprint#raiden#1"] = store.Item{SK: "sprint#raiden#1", Attrs: map[string]string{"origin": "raiden", "name": "Own"}}
	_, a := runSync(t, h, syncReq(webOrigin, secretToken, `{"owner":"newco","name":"renamed"}`))
	if len(a.Sprints) != 4 || len(s.parts) != 1 {
		t.Fatalf("answer %+v partitions %d", a, len(s.parts))
	}
}

// G2, G5: the token goes only to GitHub's GraphQL endpoint, every call is a read, and the token
// is never returned or logged.
func TestSyncTokenStaysInRequest(t *testing.T) {
	var logs bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	g := &graphGitHub{databaseID: 7, projects: twoProjects(), milestones: []fakeMilestone{{ID: "M_1", Number: 1, Title: "v1", State: "OPEN"}}}
	s := newMemStore()
	res, _ := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 {
		t.Fatalf("status %d", res.StatusCode)
	}
	for i, q := range g.queries {
		if !strings.HasPrefix(q, "query ") || strings.Contains(q, "mutation") {
			t.Fatalf("call %d is not a read: %q", i, q)
		}
		if g.methods[i] != "POST" || g.paths[i] != "/graphql" || g.auths[i] != "Bearer "+secretToken {
			t.Fatalf("call %d: %s %s %q", i, g.methods[i], g.paths[i], g.auths[i])
		}
	}
	stored, _ := json.Marshal(s.parts)
	for name, text := range map[string]string{"response": res.Body, "logs": logs.String(), "store": string(stored)} {
		if strings.Contains(text, secretToken) {
			t.Fatalf("token found in %s", name)
		}
	}
}

// Story #86 AC1, D4, G9: one synced milestone per GitHub milestone, open and closed, with GitHub's
// title, due date and description.
func TestSyncHoldsOneMilestonePerGitHubMilestone(t *testing.T) {
	g := &graphGitHub{databaseID: 7, milestones: []fakeMilestone{
		{ID: "M_2", Number: 2, Title: "Beta", Due: "2026-12-31T08:00:00Z", Description: "Second", State: "OPEN"},
		{ID: "M_1", Number: 1, Title: "Alpha", Due: "2026-10-01T00:00:00Z", Description: "First", State: "CLOSED"},
		{ID: "M_3", Number: 3, Title: "Someday", State: "OPEN"},
	}}
	s := newMemStore()
	res, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 {
		t.Fatalf("status %d body %s", res.StatusCode, res.Body)
	}
	got := []string{}
	for _, m := range a.Milestones {
		got = append(got, m.ID+" #"+strconv.Itoa(m.Number)+" "+m.Title+" due="+m.Due+" "+m.Description+" "+m.State+" "+m.Origin)
	}
	want := []string{
		"M_1 #1 Alpha due=2026-10-01T00:00:00Z First CLOSED github",
		"M_2 #2 Beta due=2026-12-31T08:00:00Z Second OPEN github",
		"M_3 #3 Someday due=  OPEN github",
	}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("milestones\n got %v\nwant %v", got, want)
	}
}

// Epic #264 D3, R1 (264:G6): after a load every closed milestone's record carries the moment GitHub
// reports it closed, and an open milestone's carries none, even when GitHub reports a stale one. A
// record written before the field existed is filled by the next load.
func TestSyncKeepsTheCloseDateOfClosedMilestones(t *testing.T) {
	t.Run("every closed milestone carries its close date and an open one none (264:G6)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, milestones: []fakeMilestone{
			{ID: "M_1", Number: 1, Title: "Alpha", Due: "2026-10-01T00:00:00Z", State: "CLOSED", Closed: "2026-09-28T10:00:00Z"},
			{ID: "M_2", Number: 2, Title: "Beta", Due: "2026-12-31T00:00:00Z", State: "OPEN", Closed: "2026-01-01T00:00:00Z"},
		}}
		s := newMemStore()
		h := syncHandler(t, g, s)
		_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if len(a.Milestones) != 2 || a.Milestones[0].Closed != "2026-09-28T10:00:00Z" || a.Milestones[1].Closed != "" {
			t.Fatalf("milestones %+v", a.Milestones)
		}
		// A record from before the field existed has no "closed" attribute; the next load fills it.
		old := s.parts["repo#7"][milestonePrefix+"M_1"]
		delete(old.Attrs, "closed")
		s.parts["repo#7"][milestonePrefix+"M_1"] = old
		_, a = runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if a.Milestones[0].Closed != "2026-09-28T10:00:00Z" || s.parts["repo#7"][milestonePrefix+"M_1"].Attrs["closed"] != "2026-09-28T10:00:00Z" {
			t.Fatalf("close date not filled: %+v", a.Milestones[0])
		}
		// Reopened: the record carries none.
		g.milestones[0].State, g.milestones[0].Closed = "OPEN", ""
		_, a = runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if a.Milestones[0].Closed != "" || s.parts["repo#7"][milestonePrefix+"M_1"].Attrs["closed"] != "" {
			t.Fatalf("reopened milestone kept a close date: %+v", a.Milestones[0])
		}
	})
}

// Story #86 AC2, G9, G10, G12: added, edited and deleted milestones are matched after the next
// sync; an edited milestone keeps its record; Raiden-owned milestones are never touched.
func TestSyncFollowsMilestoneChanges(t *testing.T) {
	g := &graphGitHub{databaseID: 7, milestones: []fakeMilestone{
		{ID: "M_1", Number: 1, Title: "Alpha", Due: "2026-10-01T00:00:00Z", State: "OPEN"},
		{ID: "M_2", Number: 2, Title: "Beta", State: "OPEN"},
	}}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	s.parts["repo#7"]["milestone#raiden#1"] = store.Item{SK: "milestone#raiden#1", Attrs: map[string]string{"origin": "raiden", "title": "Own", "number": "0", "state": "OPEN"}}
	g.milestones = []fakeMilestone{
		{ID: "M_1", Number: 1, Title: "Alpha 1.0", Due: "2026-10-15T00:00:00Z", Description: "Now described", State: "CLOSED"},
		{ID: "M_4", Number: 4, Title: "Gamma", State: "OPEN"},
	}
	_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	got := []string{}
	for _, m := range a.Milestones {
		got = append(got, m.ID+" "+m.Title+" "+m.Due+" "+m.Description+" "+m.State+" "+m.Origin)
	}
	want := []string{
		"M_1 Alpha 1.0 2026-10-15T00:00:00Z Now described CLOSED github",
		"M_4 Gamma   OPEN github",
		"raiden#1 Own   OPEN raiden",
	}
	if strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("milestones\n got %v\nwant %v", got, want)
	}
}

// Story #86 AC3, G16: no milestones means no synced milestones and no error.
func TestSyncNoMilestones(t *testing.T) {
	g := &graphGitHub{databaseID: 7}
	res, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
	if res.StatusCode != 200 || a.Milestones == nil || len(a.Milestones) != 0 {
		t.Fatalf("status %d milestones %v", res.StatusCode, a.Milestones)
	}
}

// Story #86: every milestone page is read, so a repository with more than one page keeps them all.
func TestSyncReadsEveryMilestonePage(t *testing.T) {
	g := &graphGitHub{databaseID: 7, milestonePage: 2}
	for i := 1; i <= 5; i++ {
		g.milestones = append(g.milestones, fakeMilestone{ID: "M_" + strconv.Itoa(i), Number: i, Title: "m", State: "OPEN"})
	}
	_, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
	if len(a.Milestones) != 5 {
		t.Fatalf("milestones %d, want 5", len(a.Milestones))
	}
}

// backlogProjectOf runs one sync and returns the backlog project the answer names, "" for none.
func backlogProjectOf(t *testing.T, g *graphGitHub, s *memStore, token string) (string, *syncAnswer) {
	t.Helper()
	res, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, token, widgets))
	if res.StatusCode != 200 {
		t.Fatalf("status %d body %s", res.StatusCode, res.Body)
	}
	var raw map[string]any
	_ = json.Unmarshal([]byte(res.Body), &raw)
	v, ok := raw["backlogProject"]
	if !ok {
		t.Fatalf("answer has no backlogProject: %s", res.Body)
	}
	if v == nil {
		return "", &a
	}
	return v.(string), &a
}

// Story #207, D1.
func TestBacklogProjectOfSingleReadableProject(t *testing.T) {
	t.Run("one linked project without an iteration field is the backlog project (206:G1)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: []fakeProject{{ID: "PVT_only", Created: "2025-01-01T00:00:00Z"}}}
		id, a := backlogProjectOf(t, g, newMemStore(), secretToken)
		if id != "PVT_only" || a.Source != nil {
			t.Fatalf("backlog project %q source %+v", id, a.Source)
		}
	})
	t.Run("one linked project that supplies sprints is the backlog project (206:G1)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects()[2:]}
		id, a := backlogProjectOf(t, g, newMemStore(), secretToken)
		if id != "PVT_early" || a.Source == nil || a.Source.Project != id {
			t.Fatalf("backlog project %q source %+v", id, a.Source)
		}
	})
}

func TestBacklogProjectIsSprintProject(t *testing.T) {
	t.Run("several linked projects: the project supplying sprints in the same load (206:G2)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects()}
		id, a := backlogProjectOf(t, g, newMemStore(), secretToken)
		if a.Source == nil || id != a.Source.Project || id != "PVT_early" {
			t.Fatalf("backlog project %q source %+v", id, a.Source)
		}
	})
	t.Run("a recorded sprint project that is not the earliest still wins (206:G2)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects()}
		s := newMemStore()
		s.parts["repo#7"] = map[string]store.Item{"source": {SK: "source", Attrs: map[string]string{
			"origin": originGitHub, "project": "PVT_late", "field": "F_late"}}}
		id, a := backlogProjectOf(t, g, s, secretToken)
		if id != "PVT_late" || a.Source == nil || a.Source.Project != "PVT_late" {
			t.Fatalf("backlog project %q source %+v", id, a.Source)
		}
	})
}

func TestBacklogProjectEarliestWhenNoSprintProject(t *testing.T) {
	t.Run("several linked projects, none supplying sprints: the earliest-created (206:G3)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: []fakeProject{
			{ID: "PVT_b", Created: "2025-06-01T00:00:00Z"},
			{ID: "PVT_a", Created: "2025-01-01T00:00:00Z"},
			{ID: "PVT_c", Created: "2025-03-01T00:00:00Z"},
		}}
		id, a := backlogProjectOf(t, g, newMemStore(), secretToken)
		if id != "PVT_a" || a.Source != nil {
			t.Fatalf("backlog project %q source %+v", id, a.Source)
		}
	})
	t.Run("the rule over any linked projects (property) (206:G1, 206:G2, 206:G3)", func(t *testing.T) {
		check := func(created []uint8, withField []bool, useSource bool) bool {
			var projects []linkedProject
			for i, c := range created {
				p := linkedProject{ID: "P" + strconv.Itoa(i), CreatedAt: "2025-01-" + strconv.Itoa(10+int(c)%20)}
				if i < len(withField) && withField[i] {
					p.Fields.Nodes = append(p.Fields.Nodes, struct {
						ID        string `json:"id"`
						CreatedAt string `json:"createdAt"`
					}{ID: "F" + strconv.Itoa(i), CreatedAt: p.CreatedAt})
				}
				projects = append(projects, p)
			}
			var source *syncSource
			if useSource {
				source = pickSource(projects)
			}
			got := pickBacklogProject(source, projects)
			switch {
			case source != nil:
				return got == source.Project
			case len(projects) == 0:
				return got == ""
			}
			for _, p := range projects {
				if got == p.ID {
					for _, q := range projects {
						if q.CreatedAt < p.CreatedAt || (q.CreatedAt == p.CreatedAt && q.ID < p.ID) {
							return false
						}
					}
					return true
				}
			}
			return false
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 500}); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("no linked project names none (206:G3)", func(t *testing.T) {
		id, _ := backlogProjectOf(t, &graphGitHub{databaseID: 7}, newMemStore(), secretToken)
		if id != "" {
			t.Fatalf("backlog project %q", id)
		}
	})
}

func TestBacklogProjectUnreadableSprintProject(t *testing.T) {
	t.Run("a recorded sprint project the lead cannot read fails the sync with project-unreadable (206:G5)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		g.unreadable = map[string]bool{"PVT_early": true}
		g.projects = g.projects[:1]
		res, a := runSync(t, h, syncReq(webOrigin, "outsider", widgets))
		if res.StatusCode != 403 || a.Error != "project-unreadable" {
			t.Fatalf("status %d error %q", res.StatusCode, a.Error)
		}
		if strings.Contains(res.Body, "backlogProject") {
			t.Fatalf("a failed answer names a backlog project: %s", res.Body)
		}
	})
}

// Epic #264 G31: a load never creates, changes or deletes a Raiden-owned record or a record keyed to
// a sprint, so goals, objectives, assignments, orders and Raiden-owned sprints and milestones come
// through every load untouched, and a second load writes nothing.
func TestSyncLeavesRaidenOwnedRecordsAlone(t *testing.T) {
	t.Run("keeps goals, objectives, assignments, orders and Raiden-owned records as they were (264:G31)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects(), milestones: []fakeMilestone{
			{ID: "M_1", Number: 1, Title: "Alpha", Due: "2026-10-01T00:00:00Z", State: "CLOSED", Closed: "2026-09-28T10:00:00Z"},
		}}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		owned := map[string]store.Item{
			goalPrefix + "F_first#a2":       {SK: goalPrefix + "F_first#a2", Attrs: map[string]string{"text": "Ship it"}},
			objectivesPrefix + "F_first#a2": {SK: objectivesPrefix + "F_first#a2", Attrs: map[string]string{"items": "[]"}},
			assignPrefix + "1":              {SK: assignPrefix + "1", Attrs: map[string]string{"sprint": "F_first#a2"}},
			orderPrefix + "F_first#a2":      {SK: orderPrefix + "F_first#a2", Attrs: map[string]string{"order": "1,2"}},
			sprintPrefix + "raiden#1":       {SK: sprintPrefix + "raiden#1", Attrs: map[string]string{"origin": "raiden", "name": "Own sprint", "start": "2026-12-14", "end": "2026-12-27"}},
			milestonePrefix + "raiden#1":    {SK: milestonePrefix + "raiden#1", Attrs: map[string]string{"origin": "raiden", "title": "Own", "number": "0", "state": "OPEN"}},
		}
		for sk, it := range owned {
			s.parts["repo#7"][sk] = it
		}
		before := snapshot(s)
		// GitHub changes under the records; the load follows GitHub and touches nothing Raiden owns.
		g.milestones[0].Title = "Alpha 1.0"
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		for sk, want := range owned {
			if got, ok := s.parts["repo#7"][sk]; !ok || !reflect.DeepEqual(got.Attrs, want.Attrs) {
				t.Fatalf("%s changed: %+v want %+v", sk, got, want)
			}
		}
		after := snapshot(s)
		for sk := range before["repo#7"] {
			if strings.HasPrefix(sk, goalPrefix) || strings.HasPrefix(sk, objectivesPrefix) || strings.HasPrefix(sk, assignPrefix) || strings.HasPrefix(sk, orderPrefix) {
				if !reflect.DeepEqual(before["repo#7"][sk], after["repo#7"][sk]) {
					t.Fatalf("%s changed", sk)
				}
			}
		}
		if len(after["repo#7"]) != len(before["repo#7"]) {
			t.Fatalf("a record was created or deleted: %d then %d", len(before["repo#7"]), len(after["repo#7"]))
		}
	})
}
