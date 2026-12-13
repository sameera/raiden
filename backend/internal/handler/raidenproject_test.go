package handler

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"
)

// Story #292 (epic #291): a lead switches a personal repository to a Raiden Project.

func switchReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/switch"
	return r
}

func personal(permission string) *graphGitHub {
	return &graphGitHub{databaseID: 7, permission: permission, ownerType: "User"}
}

func runSwitch(t *testing.T, h *Handler, body string) events.APIGatewayV2HTTPResponse {
	t.Helper()
	res, err := h.Handle(context.Background(), switchReq(webOrigin, secretToken, body))
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func mutations(g *graphGitHub) int { return len(g.writes) + len(g.creates) }

// A switch saves one planning choice, and the next sync answers that the repository is on a Raiden
// Project. Sending the same switch twice leaves one record and succeeds both times
// (291:G1, 291:G3).
func TestSwitchSavesTheChoiceOnceAndIsRepeatable(t *testing.T) {
	g, s := personal("ADMIN"), newMemStore()
	h := syncHandler(t, g, s)
	for i := 0; i < 2; i++ {
		if res := runSwitch(t, h, widgets); res.StatusCode != 200 {
			t.Fatalf("switch %d: status %d %s", i, res.StatusCode, res.Body)
		}
	}
	if len(s.parts["repo#7"]) != 1 {
		t.Fatalf("records after two switches: %v", s.parts["repo#7"])
	}
	if _, ok := s.parts["repo#7"][planningKey]; !ok {
		t.Fatalf("no planning record: %v", s.parts["repo#7"])
	}
	_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	if !a.OnRaiden || !a.OwnerUser {
		t.Fatalf("sync answer onRaiden=%v ownerUser=%v", a.OnRaiden, a.OwnerUser)
	}
}

// The choice is keyed to GitHub's permanent identity, so it holds after a rename or a transfer to
// an organization, and it is the same for every person who reads the repository (291:G1, 291:G2).
func TestChoiceSurvivesRenameAndTransferAndIsShared(t *testing.T) {
	g, s := personal("ADMIN"), newMemStore()
	if res := runSwitch(t, syncHandler(t, g, s), widgets); res.StatusCode != 200 {
		t.Fatal(res.Body)
	}
	moved := &graphGitHub{databaseID: 7, permission: "READ", ownerType: "Organization"}
	_, a := runSync(t, syncHandler(t, moved, s), syncReq(webOrigin, secretToken, `{"owner":"widgets-org","name":"gadgets"}`))
	if !a.OnRaiden || a.OwnerUser {
		t.Fatalf("after a transfer onRaiden=%v ownerUser=%v", a.OnRaiden, a.OwnerUser)
	}
}

// A sync of a repository that never switched answers not on, and the sync never writes the choice
// (291:G1).
func TestSyncNeverWritesTheChoice(t *testing.T) {
	g, s := personal("ADMIN"), newMemStore()
	_, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if a.OnRaiden || !a.OwnerUser || !a.MayEdit {
		t.Fatalf("onRaiden=%v ownerUser=%v mayEdit=%v", a.OnRaiden, a.OwnerUser, a.MayEdit)
	}
	if _, ok := s.parts["repo#7"][planningKey]; ok {
		t.Fatal("sync wrote a planning record")
	}
}

// A switch adds the choice and leaves every saved sprint, goal, move and order as it was
// (291:G10).
func TestSwitchLeavesEverySavedRecordAlone(t *testing.T) {
	g, s := personal("MAINTAIN"), seeded()
	before := snapshot(s)
	if res := runSwitch(t, syncHandler(t, g, s), widgets); res.StatusCode != 200 {
		t.Fatal(res.Body)
	}
	after := snapshot(s)
	if _, ok := after["repo#7"][planningKey]; !ok {
		t.Fatal("no planning record")
	}
	delete(after["repo#7"], planningKey)
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("records changed:\nbefore %v\nafter  %v", before, after)
	}
	if mutations(g) != 0 {
		t.Fatalf("a switch wrote to GitHub: %v", g.writes)
	}
}

// The server accepts a switch only for a user-account owner and the maintain or admin role, for
// every owner type and role GitHub can report (291:G4).
func TestSwitchAcceptsOnlyUserOwnerWithMaintainOrAdmin(t *testing.T) {
	owners := []string{"User", "Organization", "Bot", ""}
	roles := []string{"ADMIN", "MAINTAIN", "WRITE", "TRIAGE", "READ", "", "admin"}
	check := func(o, r uint8) bool {
		owner, role := owners[int(o)%len(owners)], roles[int(r)%len(roles)]
		g, s := &graphGitHub{databaseID: 7, permission: role, ownerType: owner}, newMemStore()
		res := runSwitch(t, syncHandler(t, g, s), widgets)
		want := owner == "User" && (role == "ADMIN" || role == "MAINTAIN")
		_, saved := s.parts["repo#7"][planningKey]
		return (res.StatusCode == 200) == want && saved == want
	}
	if err := quick.Check(check, &quick.Config{MaxCount: 200}); err != nil {
		t.Fatal(err)
	}
}

// A refused or failed switch changes no record in Raiden and nothing in GitHub (291:G4, 291:G6).
func TestRefusedSwitchChangesNothing(t *testing.T) {
	cases := []struct {
		name string
		g    *graphGitHub
		want int
	}{
		{"organization owner", &graphGitHub{databaseID: 7, permission: "ADMIN", ownerType: "Organization"}, 403},
		{"write role", personal("WRITE"), 403},
		{"read role", personal("READ"), 403},
		{"repository hidden", &graphGitHub{databaseID: 7, missingRepo: true}, 403},
		{"credentials rejected", &graphGitHub{databaseID: 7, reject: true}, 401},
		{"rate limited", &graphGitHub{databaseID: 7, rateLimited: true}, 429},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := seeded()
			before := snapshot(s)
			res := runSwitch(t, syncHandler(t, c.g, s), widgets)
			if res.StatusCode != c.want {
				t.Fatalf("status %d %s, want %d", res.StatusCode, res.Body, c.want)
			}
			if !reflect.DeepEqual(before, snapshot(s)) || mutations(c.g) != 0 {
				t.Fatal("a refused switch changed a record")
			}
		})
	}
	t.Run("store cannot save", func(t *testing.T) {
		s := seeded()
		s.failPut = true
		before := snapshot(s)
		if res := runSwitch(t, syncHandler(t, personal("ADMIN"), s), widgets); res.StatusCode != 503 {
			t.Fatalf("status %d", res.StatusCode)
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("records changed")
		}
	})
}

// A switch request without a known origin, a token or a well-formed body is refused before any
// record or GitHub is reached (291:G4, 291:G6).
func TestSwitchRefusesBeforeReading(t *testing.T) {
	cases := []struct {
		name, origin, token, body string
		want                      int
	}{
		{"unknown origin", "https://evil.example", secretToken, widgets, 403},
		{"no origin", "", secretToken, widgets, 403},
		{"no token", webOrigin, "", widgets, 401},
		{"bad body", webOrigin, secretToken, `{"owner":"..","name":"x"}`, 400},
		{"not json", webOrigin, secretToken, `nope`, 400},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			g, s := personal("ADMIN"), newMemStore()
			res, _ := syncHandler(t, g, s).Handle(context.Background(), switchReq(c.origin, c.token, c.body))
			if res.StatusCode != c.want || s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("status %d, store calls %d, GitHub calls %d", res.StatusCode, s.calls, len(g.queries))
			}
		})
	}
	opts := switchReq(webOrigin, "", "")
	opts.RequestContext.HTTP.Method = "OPTIONS"
	if res, _ := syncHandler(t, personal("ADMIN"), newMemStore()).Handle(context.Background(), opts); res.StatusCode != 204 {
		t.Fatalf("preflight status %d", res.StatusCode)
	}
}

// The failure answer names one fixed cause and carries none of GitHub's own text (291:G8).
func TestSwitchFailureNamesAFixedCause(t *testing.T) {
	res := runSwitch(t, syncHandler(t, personal("READ"), newMemStore()), widgets)
	var body map[string]string
	_ = json.Unmarshal([]byte(res.Body), &body)
	if body["error"] != "not-switchable" || strings.Contains(res.Body, secretToken) {
		t.Fatalf("body %s", res.Body)
	}
}

// The sync tells the page who owns the repository and whether the person holds the role, which
// is all the banner and its button need (291:G5, 291:G7).
func TestSyncAnswersOwnerRoleAndChoice(t *testing.T) {
	cases := []struct {
		owner, role         string
		ownerUser, mayEdit bool
	}{
		{"User", "ADMIN", true, true},
		{"User", "READ", true, false},
		{"Organization", "ADMIN", false, true},
	}
	for _, c := range cases {
		g := &graphGitHub{databaseID: 7, permission: c.role, ownerType: c.owner}
		_, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
		if a.OwnerUser != c.ownerUser || a.MayEdit != c.mayEdit || a.OnRaiden {
			t.Fatalf("%v: ownerUser=%v mayEdit=%v onRaiden=%v", c, a.OwnerUser, a.MayEdit, a.OnRaiden)
		}
	}
}

// For a personal repository, a refusal of the linked-projects list is no linked project, so the
// sync still answers and the banner can show. Any other error still fails the load. An
// organization repository keeps today's rule (291:G7, R1).
func TestSyncTreatsARefusedProjectListAsNoProjectOnAPersonalRepository(t *testing.T) {
	refusals := []struct {
		name string
		set  func(*graphGitHub)
	}{
		{"http 403", func(g *graphGitHub) { g.projectsStatus = 403 }},
		{"http 404", func(g *graphGitHub) { g.projectsStatus = 404 }},
		{"graphql forbidden", func(g *graphGitHub) {
			g.projectsErrors = []any{map[string]any{"type": "FORBIDDEN", "path": []any{"repository", "projectsV2"}}}
		}},
		{"graphql not found", func(g *graphGitHub) {
			g.projectsErrors = []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository", "projectsV2"}}}
		}},
		{"missing permission", func(g *graphGitHub) {
			g.projectsErrors = []any{map[string]any{"type": "INSUFFICIENT_SCOPES", "path": []any{"repository", "projectsV2"}}}
		}},
		{"no list", func(g *graphGitHub) { g.projectsErrors = []any{}; g.projectsNull = true }},
	}
	for _, c := range refusals {
		t.Run(c.name, func(t *testing.T) {
			g := personal("ADMIN")
			c.set(g)
			res, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
			if res.StatusCode != 200 || a.Source != nil || !a.OwnerUser {
				t.Fatalf("status %d source %v: %s", res.StatusCode, a.Source, res.Body)
			}
			org := &graphGitHub{databaseID: 7, permission: "ADMIN"}
			c.set(org)
			if res, _ := runSync(t, syncHandler(t, org, newMemStore()), syncReq(webOrigin, secretToken, widgets)); res.StatusCode < 400 {
				t.Fatalf("organization repository: status %d, want a failed load", res.StatusCode)
			}
		})
	}
	others := []struct {
		name string
		set  func(*graphGitHub)
		want int
	}{
		{"http 500", func(g *graphGitHub) { g.projectsStatus = 500 }, 502},
		{"http 401", func(g *graphGitHub) { g.projectsStatus = 401 }, 401},
		{"http 429", func(g *graphGitHub) { g.projectsStatus = 429 }, 429},
		{"graphql rate limit", func(g *graphGitHub) {
			g.projectsErrors = []any{map[string]any{"type": "RATE_LIMITED", "path": []any{"repository", "projectsV2"}}}
		}, 429},
		{"graphql other", func(g *graphGitHub) {
			g.projectsErrors = []any{map[string]any{"type": "INTERNAL", "path": []any{"repository", "projectsV2"}}}
		}, 502},
	}
	for _, c := range others {
		t.Run(c.name, func(t *testing.T) {
			g := personal("ADMIN")
			c.set(g)
			if res, _ := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets)); res.StatusCode != c.want {
				t.Fatalf("status %d, want %d", res.StatusCode, c.want)
			}
		})
	}
}

// An organization repository and a repository with a readable project keep today's answers: the
// project is still picked and the sprints still come from it (291:G30).
func TestSyncKeepsTodaysProjectReadsWhenNotOnARaidenProject(t *testing.T) {
	for _, owner := range []string{"Organization", "User"} {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", ownerType: owner, projects: twoProjects()}
		_, a := runSync(t, syncHandler(t, g, newMemStore()), syncReq(webOrigin, secretToken, widgets))
		if a.Source == nil || a.Source.Project != "PVT_early" || len(a.Sprints) != 3 {
			t.Fatalf("%s: source %v sprints %d", owner, a.Source, len(a.Sprints))
		}
	}
}
