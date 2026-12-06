package handler

import (
	"bytes"
	"log/slog"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

// Story #217: the lead creates a sprint in the linked project from Grooming (D3-D8).

// linkedGitHub has project P with iteration field F: one completed and one current iteration.
func linkedGitHub() *graphGitHub {
	return &graphGitHub{databaseID: 7, permission: "ADMIN", projects: []fakeProject{{ID: "P", Created: "2026-01-01T00:00:00Z", Fields: []fakeField{{
		ID: "F", Created: "2026-01-02T00:00:00Z", Name: "Sprint", Duration: 14,
		Iterations: []fakeIteration{{ID: "a2", Title: "Sprint 2", Start: "2026-11-16", Duration: 14}},
		Completed:  []fakeIteration{{ID: "a1", Title: "Sprint 1", Start: "2026-11-02", Duration: 14}},
	}}}}}
}

func create(t *testing.T, g *graphGitHub, s *memStore, title, start, end string) (int, sprintAnswer, string) {
	t.Helper()
	res, a := runSprint(t, syncHandler(t, g, s), sprintReq(webOrigin, secretToken, sprintBody(title, start, end)))
	return res.StatusCode, a, res.Body
}

func sentConfig(t *testing.T, g *graphGitHub) map[string]any {
	t.Helper()
	if len(g.writes) != 1 || g.writes[0]["op"] != "AddIteration" || g.writes[0]["field"] != "F" {
		t.Fatalf("writes %v", g.writes)
	}
	c, ok := g.writes[0]["config"].(map[string]any)
	if !ok {
		t.Fatalf("config %v", g.writes[0])
	}
	return c
}

// AC2, AC3, G6, G10, G11, D4, D5: one replace of the source's field holds every earlier iteration,
// current and completed, with its identity, and one new iteration with no identity.
func TestSprintCreateAddsAnIteration(t *testing.T) {
	g, s := linkedGitHub(), seeded()
	status, a, body := create(t, g, s, "  Sprint 3  ", "2026-11-30", "2026-12-13")
	if status != 200 {
		t.Fatalf("status %d body %s", status, body)
	}
	want := map[string]any{"startDate": "2026-11-02", "duration": float64(14), "iterations": []any{
		map[string]any{"id": "a1", "title": "Sprint 1", "startDate": "2026-11-02", "duration": float64(14)},
		map[string]any{"id": "a2", "title": "Sprint 2", "startDate": "2026-11-16", "duration": float64(14)},
		map[string]any{"title": "Sprint 3", "startDate": "2026-11-30", "duration": float64(14)},
	}}
	if got := sentConfig(t, g); !reflect.DeepEqual(got, want) {
		t.Fatalf("config %v", got)
	}
	if a.ID != "F#new2" || a.Name != "Sprint 3" || a.Start != "2026-11-30" || a.End != "2026-12-13" || a.Origin != "github" {
		t.Fatalf("answer %+v", a)
	}
	if !strings.Contains(body, `"field":"F"`) || !strings.Contains(body, `"iteration":"new2"`) {
		t.Fatalf("body %s", body)
	}
	wantAttrs := map[string]string{"origin": "github", "field": "F", "iteration": "new2", "name": "Sprint 3", "start": "2026-11-30", "end": "2026-12-13"}
	if got := s.parts["repo#7"][sprintPrefix+"F#new2"].Attrs; !reflect.DeepEqual(got, wantAttrs) {
		t.Fatalf("record %v", got)
	}
	if got := raidenSprints(s, "repo#7"); len(got) != 0 {
		t.Fatalf("made a Raiden sprint: %v", got)
	}
	// G5: every GitHub request is the lead's.
	for _, auth := range g.auths {
		if auth != "Bearer "+secretToken {
			t.Fatalf("authorization %q", auth)
		}
	}
	if strings.Contains(body, secretToken) {
		t.Fatal("answer holds the token")
	}
}

// D5: a one-day sprint lasts one day, and overlapping dates are sent as entered.
func TestSprintCreateSendsDatesAsEntered(t *testing.T) {
	g := linkedGitHub()
	status, _, body := create(t, g, seeded(), "Hotfix", "2026-11-20", "2026-11-20")
	if status != 200 {
		t.Fatalf("status %d body %s", status, body)
	}
	list := sentConfig(t, g)["iterations"].([]any)
	want := map[string]any{"title": "Hotfix", "startDate": "2026-11-20", "duration": float64(1)}
	if !reflect.DeepEqual(list[len(list)-1], want) {
		t.Fatalf("new iteration %v", list[len(list)-1])
	}
}

// D5: with no default length or no iterations, the values come from what there is.
func TestSprintCreateFieldDefaults(t *testing.T) {
	g := linkedGitHub()
	g.projects[0].Fields[0].Duration = 0
	g.projects[0].Fields[0].Completed[0].Duration = 7
	if status, _, body := create(t, g, seeded(), "S", "2026-12-01", "2026-12-14"); status != 200 {
		t.Fatalf("status %d body %s", status, body)
	}
	if c := sentConfig(t, g); c["duration"] != float64(7) || c["startDate"] != "2026-11-02" {
		t.Fatalf("config %v", c)
	}
	empty := linkedGitHub()
	f := &empty.projects[0].Fields[0]
	f.Iterations, f.Completed, f.Duration = nil, nil, 0
	if status, _, body := create(t, empty, seeded(), "S", "2026-12-01", "2026-12-03"); status != 200 {
		t.Fatalf("status %d body %s", status, body)
	}
	if c := sentConfig(t, empty); c["duration"] != float64(3) || c["startDate"] != "2026-12-01" {
		t.Fatalf("config %v", c)
	}
}

// G10: an issue can be moved into the new sprint at once, and the next sync changes no sprint.
func TestSprintCreateTakesMovesAndMatchesTheSync(t *testing.T) {
	g, s := linkedGitHub(), seeded()
	g.issueRepos = map[string]int{"I_1": 7}
	h := syncHandler(t, g, s)
	_, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 3", "2026-11-30", "2026-12-13")))
	before := snapshot(s)["repo#7"][sprintPrefix+a.ID]
	if res, _ := runSync(t, h, moveReq(webOrigin, secretToken, moveBody("I_1", sp(a.ID)))); res.StatusCode != 200 {
		t.Fatalf("move %d %s", res.StatusCode, res.Body)
	}
	_, sync := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if len(sync.Sprints) != 3 || !reflect.DeepEqual(before, s.parts["repo#7"][sprintPrefix+a.ID]) {
		t.Fatalf("sync sprints %+v", sync.Sprints)
	}
}

// G14, D7: once GitHub accepted, a failed record write still answers success.
func TestSprintCreateSucceedsWhenTheRecordWriteFails(t *testing.T) {
	s := seeded()
	s.failPut = true
	status, a, body := create(t, linkedGitHub(), s, "Sprint 3", "2026-11-30", "2026-12-13")
	if status != 200 || a.ID != "F#new2" {
		t.Fatalf("status %d body %s", status, body)
	}
}

// G11, G15, D6: an earlier iteration lost or changed, or not exactly one new one, is a fixed cause,
// records no sprint, and logs no name and no token.
func TestSprintCreatePreservationCheck(t *testing.T) {
	cases := map[string]func([]fakeIteration) []fakeIteration{
		"lost":         func(l []fakeIteration) []fakeIteration { return l[1:] },
		"renamed":      func(l []fakeIteration) []fakeIteration { l[0].Title = "Other"; return l },
		"moved":        func(l []fakeIteration) []fakeIteration { l[0].Start = "2026-10-01"; return l },
		"resized":      func(l []fakeIteration) []fakeIteration { l[1].Duration = 3; return l },
		"new identity": func(l []fakeIteration) []fakeIteration { l[0].ID = "other"; return l },
		"no new one":   func(l []fakeIteration) []fakeIteration { return l[:2] },
		"two new ones": func(l []fakeIteration) []fakeIteration {
			return append(l, fakeIteration{ID: "extra", Title: "X", Start: "2027-01-01", Duration: 1})
		},
	}
	for name, tamper := range cases {
		t.Run(name, func(t *testing.T) {
			var logs bytes.Buffer
			old := slog.Default()
			slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
			t.Cleanup(func() { slog.SetDefault(old) })
			g, s := linkedGitHub(), seeded()
			g.tamper = tamper
			before := snapshot(s)
			status, a, _ := create(t, g, s, "Secret name", "2026-11-30", "2026-12-13")
			if status != 502 || a.Error != "iterations-changed" || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("status %d cause %q", status, a.Error)
			}
			if !strings.Contains(logs.String(), "level=ERROR") {
				t.Fatalf("no error logged: %s", logs.String())
			}
			for _, secret := range []string{secretToken, "Secret name", "Sprint 1", "Sprint 2"} {
				if strings.Contains(logs.String(), secret) {
					t.Fatalf("log holds %q: %s", secret, logs.String())
				}
			}
		})
	}
}

// AC4, G13, D8: a refusal is a fixed cause and GitHub's text never reaches the page.
func TestSprintCreateRefusedByGitHub(t *testing.T) {
	refused := linkedGitHub()
	refused.refuseWrite = true
	hidden := linkedGitHub()
	hidden.hiddenField = true
	for name, g := range map[string]*graphGitHub{"write refused": refused, "field hidden": hidden} {
		s := seeded()
		before := snapshot(s)
		status, a, body := create(t, g, s, "Sprint 3", "2026-11-30", "2026-12-13")
		if status != http.StatusForbidden || a.Error != "project-write-refused" || strings.Contains(body, "SECRET-DETAIL") ||
			!reflect.DeepEqual(before, snapshot(s)) {
			t.Errorf("%s: status %d body %s", name, status, body)
		}
	}
}

// AC1, G4: a caller without the maintain or admin role is refused before any GitHub write.
func TestSprintCreateWithSourceRefusesNonEditors(t *testing.T) {
	g, s := linkedGitHub(), seeded()
	g.permission = "WRITE"
	status, a, _ := create(t, g, s, "Sprint 3", "2026-11-30", "2026-12-13")
	if status != 403 || a.Error != "not-editor" || len(g.writes) != 0 {
		t.Fatalf("status %d cause %q writes %v", status, a.Error, g.writes)
	}
}

// G6: nothing the page sends can name another project, field or iteration.
func TestSprintCreateIgnoresATargetFromThePage(t *testing.T) {
	g := linkedGitHub()
	body := `{"owner":"acme","name":"widgets","title":"S","start":"2026-12-01","end":"2026-12-02","project":"Q","field":"G","iteration":"a1"}`
	res, _ := runSprint(t, syncHandler(t, g, seeded()), sprintReq(webOrigin, secretToken, body))
	if res.StatusCode != 200 {
		t.Fatalf("status %d body %s", res.StatusCode, res.Body)
	}
	list := sentConfig(t, g)["iterations"].([]any)
	if _, named := list[len(list)-1].(map[string]any)["id"]; named {
		t.Fatalf("new iteration names an identity: %v", list)
	}
}

// AC5, G12: with no recorded sync source, including a linked project with no iteration field, the
// create makes a Raiden sprint and sends GitHub no write.
func TestSprintCreateWithoutAnIterationFieldStaysInRaiden(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: []fakeProject{{ID: "P", Created: "2026-01-01T00:00:00Z"}}}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Sprint 1", "2026-12-01", "2026-12-14")))
	if res.StatusCode != 200 || a.Origin != "raiden" || len(g.writes) != 0 {
		t.Fatalf("status %d answer %+v writes %v", res.StatusCode, a, g.writes)
	}
}
