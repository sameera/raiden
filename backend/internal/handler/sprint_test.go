package handler

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"reflect"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Story #122: the lead creates a sprint in Raiden when the repository has no linked project that
// supplies sprints (D1, D3, D4, D6, D8).

func sprintReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/sprint"
	return r
}

func sprintBody(title, start, end string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "title": title, "start": start, "end": end})
	return string(b)
}

// sprintAnswer is the saved record a sprint write returns.
type sprintAnswer struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Start  string `json:"start"`
	End    string `json:"end"`
	Origin string `json:"origin"`
	Error  string `json:"error"`
}

func runSprint(t *testing.T, h *Handler, r events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, sprintAnswer) {
	t.Helper()
	res, _ := runSync(t, h, r)
	var a sprintAnswer
	_ = json.Unmarshal([]byte(res.Body), &a)
	return res, a
}

// unlinked is a repository partition with no recorded sync source, one milestone, and a second
// repository's partition, so a test can prove nothing else changed.
func unlinked() *memStore {
	s := newMemStore()
	s.parts["repo#7"] = map[string]store.Item{
		"milestone#M_1": {SK: "milestone#M_1", Attrs: map[string]string{"origin": "github", "number": "1", "title": "v1", "state": "OPEN"}},
	}
	s.parts["repo#8"] = map[string]store.Item{
		"sprint#raiden:other": {SK: "sprint#raiden:other", Attrs: map[string]string{"origin": "raiden", "name": "Elsewhere", "start": "2026-11-02", "end": "2026-11-08"}},
	}
	return s
}

// raidenSprints lists the Raiden sprint records of one partition.
func raidenSprints(s *memStore, pk string) []store.Item {
	var out []store.Item
	for sk, it := range s.parts[pk] {
		if strings.HasPrefix(sk, sprintPrefix) && it.Attrs["origin"] != originGitHub {
			out = append(out, it)
		}
	}
	return out
}

// The sprint write refuses an unknown origin, a missing origin or a missing token before it reads
// Raiden's records or calls GitHub.
func TestSprintRefusesBeforeReading(t *testing.T) {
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
			g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
			s := unlinked()
			res, _ := runSync(t, syncHandler(t, g, s), sprintReq(c.origin, c.token, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
			if res.StatusCode != c.want {
				t.Fatalf("status %d, want %d", res.StatusCode, c.want)
			}
			if s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("store calls %d, GitHub calls %d; want none", s.calls, len(g.queries))
			}
		})
	}
}

func TestSprintPreflightAllowsTokenHeader(t *testing.T) {
	r := sprintReq(webOrigin, "", "")
	r.RequestContext.HTTP.Method = "OPTIONS"
	res, _ := runSync(t, syncHandler(t, &graphGitHub{}, newMemStore()), r)
	if res.StatusCode != 204 || res.Headers["access-control-allow-origin"] != webOrigin ||
		!strings.Contains(res.Headers["access-control-allow-headers"], "authorization") {
		t.Fatalf("preflight %d %v", res.StatusCode, res.Headers)
	}
}

func TestSprintIsOffWithoutConfig(t *testing.T) {
	res, _ := runSync(t, &Handler{DB: fakeDB{}}, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
	if res.StatusCode != 404 {
		t.Fatalf("status %d, want 404", res.StatusCode)
	}
}

// AC2, AC3, G7, D1: a sprint editor's create writes one Raiden-owned sprint record under a new
// identity no GitHub identity can produce, returns it, and every later sync returns it.
func TestSprintCreate(t *testing.T) {
	for _, role := range []string{"ADMIN", "MAINTAIN"} {
		t.Run(role, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, permission: role}
			s := unlinked()
			h := syncHandler(t, g, s)
			res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("  Sprint 1  ", "2026-12-01", "2026-12-14")))
			if res.StatusCode != 200 {
				t.Fatalf("status %d body %s", res.StatusCode, res.Body)
			}
			if !strings.HasPrefix(a.ID, "raiden:") || strings.Contains(a.ID, "#") || len(a.ID) <= len("raiden:") {
				t.Fatalf("identity %q", a.ID)
			}
			if a.Name != "Sprint 1" || a.Start != "2026-12-01" || a.End != "2026-12-14" || a.Origin != "raiden" {
				t.Fatalf("answer %+v", a)
			}
			rec, ok := s.parts["repo#7"][sprintPrefix+a.ID]
			want := map[string]string{"origin": "raiden", "name": "Sprint 1", "start": "2026-12-01", "end": "2026-12-14"}
			if !ok || !reflect.DeepEqual(rec.Attrs, want) {
				t.Fatalf("record %v %v", rec, ok)
			}
			_, sync := runSync(t, h, syncReq(extOrigin, "another_lead", widgets))
			if len(sync.Sprints) != 1 || sync.Sprints[0].ID != a.ID || sync.Sprints[0].Origin != "raiden" || sync.Sprints[0].Name != "Sprint 1" {
				t.Fatalf("sync sprints %+v", sync.Sprints)
			}
		})
	}
}

// D1: every create makes a new identity, so two creates keep two sprints.
func TestSprintCreateMakesNewIdentity(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	s := unlinked()
	h := syncHandler(t, g, s)
	_, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
	_, b := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
	if a.ID == "" || a.ID == b.ID || len(raidenSprints(s, "repo#7")) != 2 {
		t.Fatalf("identities %q %q, records %d", a.ID, b.ID, len(raidenSprints(s, "repo#7")))
	}
}

// G8: a sprint made in Raiden never appears in another repository's Grooming.
func TestSprintStaysInItsRepository(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	s := unlinked()
	h := syncHandler(t, g, s)
	_, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
	if _, ok := s.parts["repo#8"][sprintPrefix+a.ID]; ok {
		t.Fatal("the sprint was written to another repository")
	}
	_, own := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	for _, sp := range own.Sprints {
		if sp.Name == "Elsewhere" {
			t.Fatal("another repository's sprint was returned")
		}
	}
	g.databaseID = 8
	_, other := runSync(t, h, syncReq(webOrigin, secretToken, `{"owner":"acme","name":"gadgets"}`))
	for _, sp := range other.Sprints {
		if sp.ID == a.ID {
			t.Fatal("the sprint shows in another repository's answer")
		}
	}
}

// G1, D3: a caller below maintain, or one GitHub refuses, is refused and nothing is read or written
// in Raiden's store.
func TestSprintRefusesNonEditors(t *testing.T) {
	cases := []struct {
		name string
		g    *graphGitHub
		want int
	}{
		{"write role", &graphGitHub{databaseID: 7, permission: "WRITE"}, 403},
		{"triage role", &graphGitHub{databaseID: 7, permission: "TRIAGE"}, 403},
		{"read role", &graphGitHub{databaseID: 7, permission: "READ"}, 403},
		{"no role", &graphGitHub{databaseID: 7}, 403},
		{"cannot read", &graphGitHub{missingRepo: true}, 403},
		{"rejected token", &graphGitHub{reject: true}, 401},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := unlinked()
			before := snapshot(s)
			s.calls = 0
			res, _ := runSync(t, syncHandler(t, c.g, s), sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
			if res.StatusCode != c.want {
				t.Fatalf("status %d, want %d", res.StatusCode, c.want)
			}
			if s.calls != 0 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("store touched: %d calls", s.calls)
			}
		})
	}
}

// AC5, G5, D4: a create for a repository whose last sync recorded a sync source is refused, and
// nothing is written.
func TestSprintCreateRefusedWithSyncSource(t *testing.T) {
	s := seeded()
	before := snapshot(s)
	res, a := runSprint(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s),
		sprintReq(webOrigin, secretToken, sprintBody("Sprint 9", "2026-12-01", "2026-12-14")))
	if res.StatusCode != 409 || a.Error != "linked-project" {
		t.Fatalf("status %d error %q", res.StatusCode, a.Error)
	}
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("store changed")
	}
}

// G15, D6: the backend refuses an empty name, a name over 100 characters, a date that is not a real
// calendar date, or an end before the start, before it reads anything.
func TestSprintRefusesBadInput(t *testing.T) {
	bad := []struct{ name, title, start, end string }{
		{"empty name", "", "2026-12-01", "2026-12-14"},
		{"blank name", "  \n ", "2026-12-01", "2026-12-14"},
		{"long name", strings.Repeat("a", 101), "2026-12-01", "2026-12-14"},
		{"long wide name", strings.Repeat("é", 101), "2026-12-01", "2026-12-14"},
		{"bad utf-8", "Sprint \xff", "2026-12-01", "2026-12-14"},
		{"no start", "Sprint 1", "", "2026-12-14"},
		{"no end", "Sprint 1", "2026-12-01", ""},
		{"not a day", "Sprint 1", "2026-02-30", "2026-03-14"},
		{"wrong form", "Sprint 1", "2026/12/01", "2026-12-14"},
		{"time of day", "Sprint 1", "2026-12-01T00:00:00Z", "2026-12-14"},
		{"end before start", "Sprint 1", "2026-12-14", "2026-12-13"},
	}
	for _, c := range bad {
		t.Run(c.name, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
			s := unlinked()
			before := snapshot(s)
			s.calls = 0
			body := sprintBody(c.title, c.start, c.end)
			if !utf8.ValidString(c.title) {
				// json.Marshal would replace the bad bytes, so the body is written by hand.
				body = `{"owner":"acme","name":"widgets","title":"` + c.title + `","start":"` + c.start + `","end":"` + c.end + `"}`
			}
			res, _ := runSync(t, syncHandler(t, g, s), sprintReq(webOrigin, secretToken, body))
			if res.StatusCode != 400 {
				t.Fatalf("status %d, want 400", res.StatusCode)
			}
			if s.calls != 0 || len(g.queries) != 0 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("store calls %d, GitHub calls %d", s.calls, len(g.queries))
			}
		})
	}
	for _, body := range []string{`not json`, `{"owner":"acme","name":"..","title":"S","start":"2026-12-01","end":"2026-12-01"}`} {
		res, _ := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, unlinked()), sprintReq(webOrigin, secretToken, body))
		if res.StatusCode != 400 {
			t.Fatalf("%s: status %d", body, res.StatusCode)
		}
	}
}

// D6: a name of 100 characters, a one-day sprint and an overlapping sprint are accepted, and a line
// break in the name becomes a space.
func TestSprintAcceptsEdges(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	s := unlinked()
	h := syncHandler(t, g, s)
	full := strings.Repeat("é", 100)
	if res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody(full, "2026-12-01", "2026-12-01"))); res.StatusCode != 200 || a.Name != full {
		t.Fatalf("100 characters, one day: %d %+v", res.StatusCode, a)
	}
	if res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("two\r\nlines", "2026-11-25", "2026-12-05"))); res.StatusCode != 200 || a.Name != "two lines" {
		t.Fatalf("overlap, line break: %d %+v", res.StatusCode, a)
	}
}

// G9, G6 (the record survives), D1: a sync never changes or deletes a Raiden sprint, also when a
// project is linked later and when it is unlinked again.
func TestSyncKeepsRaidenSprints(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	s := unlinked()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	_, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Own sprint", "2026-12-01", "2026-12-14")))
	own := s.parts["repo#7"][sprintPrefix+a.ID]
	g.projects = twoProjects()
	_, linked := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if linked.Source == nil || len(linked.Sprints) != 4 {
		t.Fatalf("linked answer %+v", linked)
	}
	if got := s.parts["repo#7"][sprintPrefix+a.ID]; !reflect.DeepEqual(got, own) {
		t.Fatalf("Raiden sprint changed: %v", got)
	}
	g.projects = nil
	_, again := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if got := s.parts["repo#7"][sprintPrefix+a.ID]; !reflect.DeepEqual(got, own) || len(again.Sprints) != 1 || again.Sprints[0].ID != a.ID {
		t.Fatalf("Raiden sprint after unlink: %v, answer %+v", got, again.Sprints)
	}
}

// G10, D1: a Raiden sprint takes a goal and receives issues through the moves of epic #83.
func TestRaidenSprintTakesGoalAndMoves(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN", issueRepos: map[string]int{"I_1": 7}}
	s := unlinked()
	h := syncHandler(t, g, s)
	_, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Own sprint", "2026-12-01", "2026-12-14")))
	if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody(a.ID, "Ship it"))); res.StatusCode != 200 {
		t.Fatalf("goal %d %s", res.StatusCode, res.Body)
	}
	move, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "issue": "I_1", "sprint": a.ID})
	r := syncReq(webOrigin, secretToken, string(move))
	r.RawPath = "/grooming/move"
	if res, _ := runSync(t, h, r); res.StatusCode != 200 {
		t.Fatalf("move %d %s", res.StatusCode, res.Body)
	}
	_, sync := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if len(sync.Goals) != 1 || sync.Goals[0].Sprint != a.ID || len(sync.Assignments) != 1 || sync.Assignments[0].Sprint == nil || *sync.Assignments[0].Sprint != a.ID {
		t.Fatalf("goals %+v assignments %+v", sync.Goals, sync.Assignments)
	}
}

// G3, G19, G20, D8: the role is asked of GitHub with the caller's token on every write, every call
// is a read, and the token is never stored, logged or returned.
func TestSprintTokenStaysInRequest(t *testing.T) {
	var logs bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	g := &graphGitHub{databaseID: 7, permission: "MAINTAIN"}
	s := unlinked()
	h := syncHandler(t, g, s)
	var bodies []string
	for i := 0; i < 2; i++ {
		res, _ := runSync(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
		if res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		bodies = append(bodies, res.Body)
	}
	if len(g.queries) != 2 {
		t.Fatalf("GitHub calls %d, want one role read per write", len(g.queries))
	}
	for i, q := range g.queries {
		if !strings.HasPrefix(q, "query GoalRepo") || strings.Contains(q, "mutation") || g.methods[i] != "POST" || g.paths[i] != "/graphql" || g.auths[i] != "Bearer "+secretToken {
			t.Fatalf("call %d: %s %s %q %q", i, g.methods[i], g.paths[i], g.auths[i], q)
		}
	}
	stored, _ := json.Marshal(s.parts)
	for name, text := range map[string]string{"response": strings.Join(bodies, ""), "logs": logs.String(), "store": string(stored)} {
		if strings.Contains(text, secretToken) {
			t.Fatalf("token found in %s", name)
		}
	}
}

// Story #123: the lead edits the name and dates of a sprint made in Raiden (D2, D5).

func editBody(id, title, start, end string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "id": id, "title": title, "start": start, "end": end})
	return string(b)
}

// withRaidenSprint is the unlinked partition with one Raiden sprint, its goal and one issue
// assigned to it.
func withRaidenSprint() *memStore {
	s := unlinked()
	s.parts["repo#7"]["sprint#raiden:own"] = store.Item{SK: "sprint#raiden:own", Attrs: map[string]string{"origin": "raiden", "name": "Own", "start": "2026-12-01", "end": "2026-12-14"}}
	s.parts["repo#7"]["goal#sprint#raiden:own"] = store.Item{SK: "goal#sprint#raiden:own", Attrs: map[string]string{"text": "Ship it"}}
	s.parts["repo#7"]["assign#I_1"] = store.Item{SK: "assign#I_1", Attrs: map[string]string{"sprint": "raiden:own"}}
	return s
}

// AC1, AC2, AC3, G11, G12, D2: an edit keeps the identity, rewrites only the name, start and end,
// returns the saved record, and leaves the goal, the issues and every other record alone.
func TestSprintEdit(t *testing.T) {
	for _, role := range []string{"ADMIN", "MAINTAIN"} {
		t.Run(role, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, permission: role}
			s := withRaidenSprint()
			h := syncHandler(t, g, s)
			before := snapshot(s)
			res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, editBody("raiden:own", " Renamed ", "2026-12-08", "2026-12-21")))
			if res.StatusCode != 200 {
				t.Fatalf("status %d body %s", res.StatusCode, res.Body)
			}
			if a.ID != "raiden:own" || a.Name != "Renamed" || a.Start != "2026-12-08" || a.End != "2026-12-21" || a.Origin != "raiden" {
				t.Fatalf("answer %+v", a)
			}
			after := snapshot(s)
			want := map[string]string{"origin": "raiden", "name": "Renamed", "start": "2026-12-08", "end": "2026-12-21"}
			if got := after["repo#7"]["sprint#raiden:own"].Attrs; !reflect.DeepEqual(got, want) {
				t.Fatalf("record %v", got)
			}
			delete(after["repo#7"], "sprint#raiden:own")
			delete(before["repo#7"], "sprint#raiden:own")
			if !reflect.DeepEqual(before, after) {
				t.Fatalf("other records changed:\n%v\n%v", before, after)
			}
			_, sync := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
			if len(sync.Sprints) != 1 || sync.Sprints[0].ID != "raiden:own" || sync.Sprints[0].Name != "Renamed" ||
				len(sync.Goals) != 1 || sync.Goals[0].Sprint != "raiden:own" || len(sync.Assignments) != 1 || *sync.Assignments[0].Sprint != "raiden:own" {
				t.Fatalf("sync %+v", sync)
			}
		})
	}
}

// G6, D4: a Raiden sprint stays editable after the repository gains a linked project.
func TestSprintEditWithSyncSource(t *testing.T) {
	s := withRaidenSprint()
	s.parts["repo#7"]["source"] = store.Item{SK: "source", Attrs: map[string]string{"origin": "github", "project": "P", "field": "F"}}
	res, a := runSprint(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s),
		sprintReq(webOrigin, secretToken, editBody("raiden:own", "Still mine", "2026-12-01", "2026-12-14")))
	if res.StatusCode != 200 || a.Name != "Still mine" || s.parts["repo#7"]["sprint#raiden:own"].Attrs["name"] != "Still mine" {
		t.Fatalf("status %d answer %+v", res.StatusCode, a)
	}
}

// G13, D5: an edit of a synced sprint, of another repository's sprint, or of an unknown identity
// is refused, and nothing is written.
func TestSprintEditRefusesOtherSprints(t *testing.T) {
	s := withRaidenSprint()
	s.parts["repo#7"]["sprint#F#a1"] = store.Item{SK: "sprint#F#a1", Attrs: map[string]string{"origin": "github", "field": "F", "iteration": "a1", "name": "Synced", "start": "2026-11-02", "end": "2026-11-15"}}
	for _, id := range []string{"F#a1", "raiden:other", "raiden:missing", "M_1"} {
		t.Run(id, func(t *testing.T) {
			before := snapshot(s)
			res, a := runSprint(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s),
				sprintReq(webOrigin, secretToken, editBody(id, "Taken", "2026-12-01", "2026-12-14")))
			if res.StatusCode != 409 || a.Error != "unknown-sprint" {
				t.Fatalf("status %d error %q", res.StatusCode, a.Error)
			}
			if !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatal("store changed")
			}
		})
	}
}

// G1, G15, G16: an edit from a caller below maintain, or with bad input, is refused and the sprint
// keeps its previous values.
func TestSprintEditRefusesNonEditorsAndBadInput(t *testing.T) {
	cases := []struct {
		name string
		g    *graphGitHub
		body string
		want int
	}{
		{"write role", &graphGitHub{databaseID: 7, permission: "WRITE"}, editBody("raiden:own", "X", "2026-12-01", "2026-12-14"), 403},
		{"empty name", &graphGitHub{databaseID: 7, permission: "ADMIN"}, editBody("raiden:own", " ", "2026-12-01", "2026-12-14"), 400},
		{"end before start", &graphGitHub{databaseID: 7, permission: "ADMIN"}, editBody("raiden:own", "X", "2026-12-14", "2026-12-01"), 400},
		{"empty identity", &graphGitHub{databaseID: 7, permission: "ADMIN"}, editBody("", "X", "2026-12-01", "2026-12-14"), 400},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := withRaidenSprint()
			before := snapshot(s)
			res, _ := runSync(t, syncHandler(t, c.g, s), sprintReq(webOrigin, secretToken, c.body))
			if res.StatusCode != c.want || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("status %d, want %d; store changed %v", res.StatusCode, c.want, !reflect.DeepEqual(before, snapshot(s)))
			}
		})
	}
}
