package handler

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"reflect"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #311, story #313: the sprint placement save (D1, D4). Test names carry the epic-qualified
// guarantee IDs the record names.

func placeReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/place"
	return r
}

func placeBody(sprint, milestone string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "sprint": sprint, "milestone": milestone})
	return string(b)
}

// placed is a repository with two sprints, an open dated milestone, a closed one, an open one
// without a due date, and a second repository.
func placed() *memStore {
	s := seeded()
	s.parts["repo#7"]["milestone#M_1"] = store.Item{SK: "milestone#M_1", Attrs: map[string]string{"origin": "github", "number": "1", "title": "v1", "state": "OPEN", "due": "2026-12-01T00:00:00Z"}}
	s.parts["repo#7"]["milestone#M_2"] = store.Item{SK: "milestone#M_2", Attrs: map[string]string{"origin": "github", "number": "2", "title": "v2", "state": "OPEN", "due": "2027-01-01T00:00:00Z"}}
	s.parts["repo#7"]["milestone#M_closed"] = store.Item{SK: "milestone#M_closed", Attrs: map[string]string{"origin": "github", "number": "3", "title": "old", "state": "CLOSED", "due": "2026-10-01T00:00:00Z", "closed": "2026-10-02T00:00:00Z"}}
	s.parts["repo#7"]["milestone#M_open_undated"] = store.Item{SK: "milestone#M_open_undated", Attrs: map[string]string{"origin": "github", "number": "4", "title": "later", "state": "OPEN", "due": ""}}
	return s
}

func placeOf(s *memStore, sprint string) (string, bool) {
	it, ok := s.parts["repo#7"]["place#sprint#"+sprint]
	return it.Attrs["milestone"], ok
}

func TestPlace(t *testing.T) {
	t.Run("refuses an unknown origin and a request with no token before it reads any record (311:G15)", func(t *testing.T) {
		for _, c := range []struct {
			name, origin, token string
			want                int
		}{{"no origin", "", secretToken, 403}, {"other origin", "https://evil.example", secretToken, 403}, {"no token", webOrigin, "", 401}} {
			g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
			s := placed()
			s.calls = 0
			res, _ := runSync(t, syncHandler(t, g, s), placeReq(c.origin, c.token, placeBody("F#a1", "M_1")))
			if res.StatusCode != c.want || s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("%s: status %d, store calls %d, GitHub calls %d", c.name, res.StatusCode, s.calls, len(g.queries))
			}
		}
	})

	t.Run("saves a choice only after GitHub reports the maintain or admin role with the caller's token (311:G10)", func(t *testing.T) {
		for _, role := range []string{"ADMIN", "MAINTAIN"} {
			g := &graphGitHub{databaseID: 7, permission: role}
			s := placed()
			res, _ := runSync(t, syncHandler(t, g, s), placeReq(webOrigin, secretToken, placeBody("F#a1", "M_1")))
			if got, ok := placeOf(s, "F#a1"); res.StatusCode != 200 || !ok || got != "M_1" {
				t.Fatalf("%s: status %d, saved %q %v", role, res.StatusCode, got, ok)
			}
			if len(g.queries) == 0 || g.auths[0] != "Bearer "+secretToken {
				t.Fatalf("GitHub was not asked with the caller's token: %v", g.auths)
			}
		}
		for _, c := range []struct {
			name string
			g    *graphGitHub
			want int
		}{
			{"write", &graphGitHub{databaseID: 7, permission: "WRITE"}, 403},
			{"triage", &graphGitHub{databaseID: 7, permission: "TRIAGE"}, 403},
			{"read", &graphGitHub{databaseID: 7, permission: "READ"}, 403},
			{"none", &graphGitHub{databaseID: 7}, 403},
			{"cannot read", &graphGitHub{missingRepo: true}, 403},
			{"rejected token", &graphGitHub{reject: true}, 401},
		} {
			s := placed()
			before := snapshot(s)
			s.calls = 0
			res, _ := runSync(t, syncHandler(t, c.g, s), placeReq(webOrigin, secretToken, placeBody("F#a1", "M_1")))
			if res.StatusCode != c.want || s.calls != 0 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%s: status %d, store calls %d", c.name, res.StatusCode, s.calls)
			}
		}
	})

	t.Run("refuses an unknown sprint, an unknown milestone, a closed one and one with no due date, and changes nothing (311:G11)", func(t *testing.T) {
		for _, c := range []struct{ sprint, milestone, reason string }{
			{"F#zz", "M_1", "unknown-sprint"},
			{"F#a1", "M_zz", "unknown-milestone"},
			{"F#a1", "M_closed", "milestone-closed"},
			{"F#a1", "M_open_undated", "milestone-undated"},
		} {
			s := placed()
			before := snapshot(s)
			res, a := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s), placeReq(webOrigin, secretToken, placeBody(c.sprint, c.milestone)))
			if res.StatusCode != 409 || a.Error != c.reason || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%s/%s: status %d error %q", c.sprint, c.milestone, res.StatusCode, a.Error)
			}
		}
		for _, bad := range []string{`{"owner":"acme","name":"widgets","sprint":"","milestone":"M_1"}`, `{"owner":"acme","name":"widgets","sprint":"F#a1"}`, `{"owner":"acme","name":"widgets","sprint":"F#a1","milestone":""}`, `nope`} {
			s := placed()
			before := snapshot(s)
			res, _ := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s), placeReq(webOrigin, secretToken, bad))
			if res.StatusCode != 400 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%q: status %d", bad, res.StatusCode)
			}
		}
	})

	t.Run("holds at most one choice per sprint, and a new drag replaces it (311:G1)", func(t *testing.T) {
		s := placed()
		h := syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s)
		for _, m := range []string{"M_1", "M_2", "M_1"} {
			if res, _ := runSync(t, h, placeReq(webOrigin, secretToken, placeBody("F#a1", m))); res.StatusCode != 200 {
				t.Fatalf("status %d", res.StatusCode)
			}
		}
		n := 0
		for sk := range s.parts["repo#7"] {
			if strings.HasPrefix(sk, "place#") {
				n++
			}
		}
		if got, _ := placeOf(s, "F#a1"); n != 1 || got != "M_1" || len(s.parts["repo#7"]["place#sprint#F#a1"].Attrs) != 1 {
			t.Fatalf("records %d, choice %q", n, got)
		}
	})

	t.Run("changes only that sprint's choice and sends no write to GitHub (311:G4, 311:G14)", func(t *testing.T) {
		var logs bytes.Buffer
		prev := slog.Default()
		slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
		t.Cleanup(func() { slog.SetDefault(prev) })
		g := &graphGitHub{databaseID: 7, permission: "MAINTAIN"}
		s := placed()
		before := snapshot(s)
		res, _ := runSync(t, syncHandler(t, g, s), placeReq(webOrigin, secretToken, placeBody("F#a2", "M_2")))
		if res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		after := snapshot(s)
		delete(after["repo#7"], "place#sprint#F#a2")
		if !reflect.DeepEqual(before, after) {
			t.Fatalf("other records changed:\n%v\n%v", before, after)
		}
		for i, q := range g.queries {
			if !strings.HasPrefix(q, "query ") || strings.Contains(q, "mutation") || g.methods[i] != "POST" || g.paths[i] != "/graphql" {
				t.Fatalf("call %d: %s %s %q", i, g.methods[i], g.paths[i], q)
			}
		}
		stored, _ := json.Marshal(s.parts)
		for name, text := range map[string]string{"response": res.Body, "logs": logs.String(), "store": string(stored)} {
			if strings.Contains(text, secretToken) {
				t.Fatalf("the token is in the %s (311:G15)", name)
			}
		}
	})

	t.Run("the sync answer carries every saved choice, so every reader sees the last save (311:G2)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "MAINTAIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		s.parts["repo#7"]["milestone#M_9"] = store.Item{SK: "milestone#M_9", Attrs: map[string]string{"origin": "github", "number": "9", "title": "v9", "state": "OPEN", "due": "2027-01-01T00:00:00Z"}}
		if res, _ := runSync(t, h, placeReq(webOrigin, secretToken, placeBody("F_first#a1", "M_9"))); res.StatusCode != 200 {
			t.Fatalf("save %d %s", res.StatusCode, res.Body)
		}
		g.permission = "READ"
		res, _ := runSync(t, h, syncReq(extOrigin, "another_token", widgets))
		var a struct {
			Placements []struct {
				Sprint    string  `json:"sprint"`
				Milestone *string `json:"milestone"`
			} `json:"placements"`
		}
		_ = json.Unmarshal([]byte(res.Body), &a)
		if len(a.Placements) != 1 || a.Placements[0].Sprint != "F_first#a1" || a.Placements[0].Milestone == nil || *a.Placements[0].Milestone != "M_9" {
			t.Fatalf("placements %+v", a.Placements)
		}
	})

	t.Run("a sync never creates, changes or deletes a saved choice, even when its sprint or milestone goes away (311:G12)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		s.parts["repo#7"]["place#sprint#F_first#a1"] = store.Item{SK: "place#sprint#F_first#a1", Attrs: map[string]string{"milestone": "M_gone"}}
		g.projects[2].Fields[1].Completed = nil
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if it, ok := s.parts["repo#7"]["place#sprint#F_first#a1"]; !ok || it.Attrs["milestone"] != "M_gone" || len(it.Attrs) != 1 {
			t.Fatalf("choice record %v %v", it, ok)
		}
	})

	t.Run("a choice survives renaming a milestone, moving its due date and closing it (311:G3)", func(t *testing.T) {
		s := placed()
		h := syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s)
		runSync(t, h, placeReq(webOrigin, secretToken, placeBody("F#a1", "M_1")))
		m := s.parts["repo#7"]["milestone#M_1"]
		m.Attrs = map[string]string{"origin": "github", "number": "1", "title": "renamed", "state": "CLOSED", "due": "2030-01-01T00:00:00Z", "closed": "2026-11-20T00:00:00Z"}
		s.parts["repo#7"]["milestone#M_1"] = m
		if got, ok := placeOf(s, "F#a1"); !ok || got != "M_1" {
			t.Fatalf("choice %q %v", got, ok)
		}
	})

	t.Run("the route is off without configuration", func(t *testing.T) {
		res, _ := runSync(t, &Handler{DB: fakeDB{}}, placeReq(webOrigin, secretToken, placeBody("F#a1", "M_1")))
		if res.StatusCode != 404 {
			t.Fatalf("status %d", res.StatusCode)
		}
	})
}
