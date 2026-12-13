package handler

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
	"testing/quick"

	"github.com/raiden/raiden/backend/internal/store"
)

// Story #293 (epic #291): a repository on a Raiden Project keeps its planning in Raiden, and the
// server sends no GitHub project request for it (D4, D5, D6, D7).

// onRaidenStore is the seeded partition (synced sprints, a recorded sync source, goals) plus a
// Raiden sprint, an assignment and a saved order, with the planning choice present.
func onRaidenStore() *memStore {
	s := seeded()
	s.parts["repo#7"]["sprint#raiden:1"] = store.Item{SK: "sprint#raiden:1", Attrs: map[string]string{"origin": "raiden", "name": "Mine", "start": "2026-10-01", "end": "2026-10-14"}}
	s.parts["repo#7"]["goal#sprint#raiden:1"] = store.Item{SK: "goal#sprint#raiden:1", Attrs: map[string]string{"text": "Ship"}}
	s.parts["repo#7"]["assign#I_1"] = store.Item{SK: "assign#I_1", Attrs: map[string]string{"sprint": "raiden:1"}}
	s.parts["repo#7"][planningKey] = store.Item{SK: planningKey, Attrs: map[string]string{"origin": "raiden", "choice": "raiden-project"}}
	return s
}

func raidenGitHub(owner string) *graphGitHub {
	g := moveGitHub("ADMIN")
	g.ownerType = owner
	g.projects = twoProjects()
	return g
}

// projectTraffic lists every GitHub request that touches a project: a linked-projects read, a
// source check, an iteration read, an item read or any mutation.
func projectTraffic(g *graphGitHub) []string {
	var out []string
	for _, q := range g.queries {
		head := strings.SplitN(q, "(", 2)[0]
		switch {
		case strings.HasPrefix(head, "query Projects"), strings.HasPrefix(head, "query Source"),
			strings.HasPrefix(head, "query SprintField"), strings.HasPrefix(head, "query Iterations"),
			strings.HasPrefix(head, "query MoveItem"), strings.HasPrefix(head, "mutation "):
			out = append(out, head)
		}
	}
	return out
}

func sprintIDs(a syncAnswer) []string {
	out := []string{}
	for _, sp := range a.Sprints {
		out = append(out, sp.ID)
	}
	return out
}

// For every owner type, a sync of a repository on a Raiden Project sends no GitHub project read
// and no GitHub project write, ignores a recorded sync source, and names no project
// (291:G11, 291:G12).
func TestSyncOnARaidenProjectSendsNoProjectRequest(t *testing.T) {
	for _, owner := range []string{"User", "Organization"} {
		g, s := raidenGitHub(owner), onRaidenStore()
		res, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
		if res.StatusCode != 200 {
			t.Fatalf("%s: status %d %s", owner, res.StatusCode, res.Body)
		}
		if traffic := projectTraffic(g); len(traffic) != 0 {
			t.Fatalf("%s: project traffic %v", owner, traffic)
		}
		var body map[string]any
		_ = json.Unmarshal([]byte(res.Body), &body)
		if a.Source != nil || body["backlogProject"] != nil || !a.OnRaiden {
			t.Fatalf("%s: source %v backlogProject %v onRaiden %v", owner, a.Source, body["backlogProject"], a.OnRaiden)
		}
	}
}

// A sync on a Raiden Project never adds, changes or deletes a saved sprint, goal, move, order or
// the recorded sync source, whatever the saved records hold (291:G10, 291:G16, 291:G29).
func TestSyncOnARaidenProjectNeverTouchesPlanningRecords(t *testing.T) {
	owned := func(sk string) bool { return !strings.HasPrefix(sk, milestonePrefix) }
	check := func(mask uint16) bool {
		s := onRaidenStore()
		extra := map[string]store.Item{
			"sprint#G#g9":           {SK: "sprint#G#g9", Attrs: map[string]string{"origin": "github", "field": "G", "iteration": "g9", "name": "Old", "start": "2026-01-01", "end": "2026-01-14"}},
			"sprint#raiden:2":       {SK: "sprint#raiden:2", Attrs: map[string]string{"origin": "raiden", "name": "Two", "start": "2026-11-01", "end": "2026-11-07"}},
			"goal#sprint#F#a1":      {SK: "goal#sprint#F#a1", Attrs: map[string]string{"text": "Goal"}},
			"assign#I_2":            {SK: "assign#I_2", Attrs: map[string]string{"none": "true"}},
			"order#sprint#F#a1":     {SK: "order#sprint#F#a1", Attrs: map[string]string{"issues": "I_1,I_2"}},
			"order#sprint#raiden:1": {SK: "order#sprint#raiden:1", Attrs: map[string]string{"issues": "I_1"}},
		}
		i := 0
		for sk, it := range extra {
			if mask&(1<<i) != 0 {
				s.parts["repo#7"][sk] = it
			}
			i++
		}
		if mask&(1<<8) != 0 {
			delete(s.parts["repo#7"], sourceKey)
		}
		before := snapshot(s)
		g := raidenGitHub("User")
		if res, _ := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets)); res.StatusCode != 200 {
			return false
		}
		after := snapshot(s)
		for sk, it := range before["repo#7"] {
			if owned(sk) && !reflect.DeepEqual(after["repo#7"][sk], it) {
				return false
			}
		}
		for sk := range after["repo#7"] {
			if _, was := before["repo#7"][sk]; owned(sk) && !was {
				return false
			}
		}
		return reflect.DeepEqual(before["repo#8"], after["repo#8"])
	}
	if err := quick.Check(check, &quick.Config{MaxCount: 100}); err != nil {
		t.Fatal(err)
	}
}

// A sync on a Raiden Project shows Raiden's own sprints and goals and hides a leftover synced
// sprint and its goal (291:G15, 291:G16).
func TestSyncOnARaidenProjectShowsRaidenSprintsOnly(t *testing.T) {
	g, s := raidenGitHub("User"), onRaidenStore()
	_, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if !reflect.DeepEqual(sprintIDs(a), []string{"raiden:1"}) {
		t.Fatalf("sprints %v", sprintIDs(a))
	}
	if len(a.Goals) != 1 || a.Goals[0].Sprint != "raiden:1" {
		t.Fatalf("goals %v", a.Goals)
	}
	if len(a.Assignments) != 1 || a.Assignments[0].Issue != "I_1" {
		t.Fatalf("assignments %v", a.Assignments)
	}
}

// Milestones are still read from GitHub and synced on a Raiden Project (291:G31).
func TestSyncOnARaidenProjectStillReadsMilestones(t *testing.T) {
	g, s := raidenGitHub("User"), onRaidenStore()
	g.milestones = []fakeMilestone{{ID: "M_2", Number: 2, Title: "v2", State: "OPEN"}}
	_, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if len(a.Milestones) != 1 || a.Milestones[0].Title != "v2" {
		t.Fatalf("milestones %v", a.Milestones)
	}
	if _, ok := s.parts["repo#7"]["milestone#M_2"]; !ok {
		t.Fatal("milestone not saved")
	}
}

// A repository that is not on a Raiden Project keeps its project reads and its sprint writes to
// GitHub (291:G30).
func TestRepositoryNotOnARaidenProjectKeepsGitHubProjectTraffic(t *testing.T) {
	g, s := raidenGitHub("Organization"), onRaidenStore()
	delete(s.parts["repo#7"], planningKey)
	_, a := runSync(t, syncHandler(t, g, s), syncReq(webOrigin, secretToken, widgets))
	if a.Source == nil || len(projectTraffic(g)) == 0 {
		t.Fatalf("source %v traffic %v", a.Source, projectTraffic(g))
	}
	g2 := raidenGitHub("Organization")
	g2.queries = nil
	s2 := onRaidenStore()
	delete(s2.parts["repo#7"], planningKey)
	res, _ := runSync(t, syncHandler(t, g2, s2), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a2"))))
	if res.StatusCode != 200 || !reflect.DeepEqual(ops(g2), []string{"AddItem", "SetIteration"}) && !reflect.DeepEqual(ops(g2), []string{"SetIteration"}) {
		t.Fatalf("status %d writes %v", res.StatusCode, ops(g2))
	}
}

// A sprint create on a Raiden Project always makes a Raiden sprint, even when a sync source is
// recorded, and sends no project request. It is the same after a reload (291:G11, 291:G15).
func TestSprintCreateOnARaidenProjectIsAlwaysARaidenSprint(t *testing.T) {
	g, s := raidenGitHub("User"), onRaidenStore()
	h := syncHandler(t, g, s)
	res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("New", "2026-12-01", "2026-12-14")))
	if res.StatusCode != 200 || a.Origin != "raiden" || !strings.HasPrefix(a.ID, "raiden:") {
		t.Fatalf("status %d %s", res.StatusCode, res.Body)
	}
	if len(g.creates) != 0 || len(projectTraffic(g)) != 0 {
		t.Fatalf("project traffic %v", projectTraffic(g))
	}
	_, sync := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	found := false
	for _, sp := range sync.Sprints {
		found = found || (sp.ID == a.ID && sp.Name == "New")
	}
	if !found {
		t.Fatalf("created sprint missing after reload: %v", sprintIDs(sync))
	}
}

// An edit of a Raiden sprint on a Raiden Project sends no project request (291:G11, 291:G15).
func TestSprintEditOnARaidenProjectSendsNoProjectRequest(t *testing.T) {
	g, s := raidenGitHub("User"), onRaidenStore()
	res, _ := runSprint(t, syncHandler(t, g, s), sprintReq(webOrigin, secretToken, editBody("raiden:1", "Renamed", "2026-10-01", "2026-10-14")))
	if res.StatusCode != 200 || len(projectTraffic(g)) != 0 {
		t.Fatalf("status %d traffic %v", res.StatusCode, projectTraffic(g))
	}
}

// A move on a Raiden Project saves the assignment in Raiden, ignores the recorded sync source and
// sends no project request. A synced sprint is no target, and an issue of another repository is
// unknown (291:G11, 291:G15).
func TestMoveOnARaidenProjectSavesInRaidenOnly(t *testing.T) {
	t.Run("into a Raiden sprint", func(t *testing.T) {
		g, s := raidenGitHub("User"), onRaidenStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_2", sp("raiden:1"))))
		if res.StatusCode != 200 || len(projectTraffic(g)) != 0 {
			t.Fatalf("status %d traffic %v", res.StatusCode, projectTraffic(g))
		}
		if it, ok := assignmentOf(s, "I_2"); !ok || it.Attrs["sprint"] != "raiden:1" {
			t.Fatalf("assignment %v %v", it, ok)
		}
		var body map[string]any
		_ = json.Unmarshal([]byte(res.Body), &body)
		if _, has := body["github"]; has {
			t.Fatalf("answer names a GitHub sprint: %s", res.Body)
		}
	})
	t.Run("into the no-sprint band", func(t *testing.T) {
		g, s := raidenGitHub("User"), onRaidenStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", nil)))
		if res.StatusCode != 200 || len(projectTraffic(g)) != 0 {
			t.Fatalf("status %d traffic %v", res.StatusCode, projectTraffic(g))
		}
		if it, _ := assignmentOf(s, "I_1"); it.Attrs[noSprintAttr] != "true" {
			t.Fatalf("assignment %v", it)
		}
	})
	t.Run("into a leftover synced sprint", func(t *testing.T) {
		g, s := raidenGitHub("User"), onRaidenStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a2"))))
		if res.StatusCode != 409 || len(projectTraffic(g)) != 0 {
			t.Fatalf("status %d traffic %v", res.StatusCode, projectTraffic(g))
		}
	})
	t.Run("an issue of another repository", func(t *testing.T) {
		g, s := raidenGitHub("User"), onRaidenStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_9", sp("raiden:1"))))
		if res.StatusCode != 409 || len(projectTraffic(g)) != 0 {
			t.Fatalf("status %d traffic %v", res.StatusCode, projectTraffic(g))
		}
	})
}

// When Raiden's saved records cannot be read, a Grooming load, a sprint create and an issue move
// fail before any GitHub project request (291:G13).
func TestUnreadableRecordsFailBeforeAnyProjectRequest(t *testing.T) {
	cases := []struct {
		name string
		req  func() (string, string)
	}{
		{"grooming load", func() (string, string) { return "sync", widgets }},
		{"sprint create", func() (string, string) { return "sprint", sprintBody("New", "2026-12-01", "2026-12-14") }},
		{"issue move", func() (string, string) { return "move", moveBody("I_2", sp("raiden:1")) }},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			g, s := raidenGitHub("User"), onRaidenStore()
			s.fail = true
			kind, body := c.req()
			r := syncReq(webOrigin, secretToken, body)
			r.RawPath = "/grooming/" + kind
			res, _ := runSync(t, syncHandler(t, g, s), r)
			if res.StatusCode != 503 {
				t.Fatalf("status %d %s", res.StatusCode, res.Body)
			}
			if traffic := projectTraffic(g); len(traffic) != 0 || len(g.creates) != 0 {
				t.Fatalf("project traffic %v", traffic)
			}
		})
	}
}
