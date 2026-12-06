package handler

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #149, story #152: band order is one Raiden record per band that is not a project sprint
// (D8, D9).

func orderReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/order"
	return r
}

func orderBody(band *string, issues []string) string {
	b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "band": band, "issues": issues})
	return string(b)
}

func savedOrder(s *memStore, key string) ([]string, bool) {
	it, ok := s.parts["repo#7"]["order#"+key]
	if !ok {
		return nil, false
	}
	var out []string
	_ = json.Unmarshal([]byte(it.Attrs["issues"]), &out)
	return out, true
}

func TestOrderSave(t *testing.T) {
	t.Run("saves a Raiden sprint band's and the no-sprint band's whole order, newest save wins (149:G16)", func(t *testing.T) {
		s := projectStore()
		h := syncHandler(t, moveGitHub("MAINTAIN"), s)
		for _, list := range [][]string{{"I_1", "I_2"}, {"I_2", "I_1"}} {
			if res, _ := runSync(t, h, orderReq(webOrigin, secretToken, orderBody(sp("raiden:1"), list))); res.StatusCode != 200 {
				t.Fatalf("status %d %s", res.StatusCode, res.Body)
			}
		}
		if got, _ := savedOrder(s, "raiden:1"); !reflect.DeepEqual(got, []string{"I_2", "I_1"}) {
			t.Fatalf("order %v", got)
		}
		if res, _ := runSync(t, h, orderReq(webOrigin, secretToken, orderBody(nil, []string{"I_9"}))); res.StatusCode != 200 {
			t.Fatalf("no-sprint status %d", res.StatusCode)
		}
		g := &graphGitHub{databaseID: 7, permission: "READ", projects: twoProjects()}
		_, a := runSync(t, syncHandler(t, g, s), syncReq(extOrigin, "reader", widgets))
		want := []orderAnswer{{Band: nil, Issues: []string{"I_9"}}, {Band: sp("raiden:1"), Issues: []string{"I_2", "I_1"}}}
		if !reflect.DeepEqual(a.Orders, want) {
			t.Fatalf("orders %+v", a.Orders)
		}
	})
	t.Run("saves a project sprint's order, synced or owned by Raiden, and refuses an unknown band (159:G19)", func(t *testing.T) {
		s := projectStore()
		h := syncHandler(t, moveGitHub("ADMIN"), s)
		for _, band := range []string{"F#a1", "G#g1", "raiden:1"} {
			if res, _ := runSync(t, h, orderReq(webOrigin, secretToken, orderBody(sp(band), []string{"I_2", "I_1"}))); res.StatusCode != 200 {
				t.Fatalf("%s: status %d %s", band, res.StatusCode, res.Body)
			}
			if got, ok := savedOrder(s, band); !ok || !reflect.DeepEqual(got, []string{"I_2", "I_1"}) {
				t.Fatalf("%s: order %v", band, got)
			}
		}
		s2 := projectStore()
		before := snapshot(s2)
		res, _ := runSync(t, syncHandler(t, moveGitHub("ADMIN"), s2), orderReq(webOrigin, secretToken, orderBody(sp("F#zz"), []string{"I_1"})))
		if res.StatusCode != 409 || !reflect.DeepEqual(before, snapshot(s2)) {
			t.Fatalf("unknown band: status %d", res.StatusCode)
		}
	})
	t.Run("refuses a project sprint's order from anyone below maintain (159:G20)", func(t *testing.T) {
		for _, role := range []string{"WRITE", "READ", ""} {
			s := projectStore()
			before := snapshot(s)
			res, _ := runSync(t, syncHandler(t, moveGitHub(role), s), orderReq(webOrigin, secretToken, orderBody(sp("F#a1"), []string{"I_1"})))
			if res.StatusCode != 403 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%q: status %d", role, res.StatusCode)
			}
		}
	})
	t.Run("writes nothing to GitHub when it saves an order (159:G21)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		h := syncHandler(t, g, projectStore())
		if res, _ := runSync(t, h, orderReq(webOrigin, secretToken, orderBody(sp("F#a1"), []string{"I_1"}))); res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		if len(g.writes) != 0 {
			t.Fatalf("GitHub writes %v", ops(g))
		}
	})
	t.Run("refuses anyone below maintain (149:G19)", func(t *testing.T) {
		for _, role := range []string{"WRITE", "READ", ""} {
			s := projectStore()
			before := snapshot(s)
			res, _ := runSync(t, syncHandler(t, moveGitHub(role), s), orderReq(webOrigin, secretToken, orderBody(nil, []string{"I_1"})))
			if res.StatusCode != 403 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%q: status %d", role, res.StatusCode)
			}
		}
	})
	t.Run("refuses an unknown origin, no token, or an over-long list before reading (149:G22)", func(t *testing.T) {
		long := make([]string, OrderCap+1)
		for i := range long {
			long[i] = "I_x"
		}
		for _, c := range []struct{ origin, token, body string }{
			{"", secretToken, orderBody(nil, []string{"I_1"})},
			{webOrigin, "", orderBody(nil, []string{"I_1"})},
			{webOrigin, secretToken, orderBody(nil, long)},
			{webOrigin, secretToken, `{"owner":"acme","name":"widgets","band":null}`},
		} {
			g := moveGitHub("ADMIN")
			s := projectStore()
			s.calls = 0
			res, _ := runSync(t, syncHandler(t, g, s), orderReq(c.origin, c.token, c.body))
			if res.StatusCode < 400 || s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("status %d store %d GitHub %d", res.StatusCode, s.calls, len(g.queries))
			}
		}
	})
}

func TestSyncLeavesRaidenRecords(t *testing.T) {
	t.Run("never changes or deletes a saved band order (149:G20, 159:G27)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		s.parts["repo#7"]["order#none"] = store.Item{SK: "order#none", Attrs: map[string]string{"issues": `["I_1"]`}}
		s.parts["repo#7"]["order#gone"] = store.Item{SK: "order#gone", Attrs: map[string]string{"issues": `["I_2"]`}}
		s.parts["repo#7"]["order#F#a1"] = store.Item{SK: "order#F#a1", Attrs: map[string]string{"issues": `["I_3"]`}}
		before := snapshot(s)
		g.projects = nil
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		after := snapshot(s)
		for _, sk := range []string{"order#none", "order#gone", "order#F#a1"} {
			if !reflect.DeepEqual(before["repo#7"][sk], after["repo#7"][sk]) {
				t.Fatalf("%s changed", sk)
			}
		}
	})
	t.Run("never touches a sprint goal or a saved assignment (149:G24)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		s.parts["repo#7"]["goal#sprint#F_first#a1"] = store.Item{SK: "goal#sprint#F_first#a1", Attrs: map[string]string{"text": "Goal"}}
		s.parts["repo#7"]["assign#I_1"] = store.Item{SK: "assign#I_1", Attrs: map[string]string{"sprint": "raiden:1"}}
		before := snapshot(s)
		g.projects = nil
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		after := snapshot(s)
		for _, sk := range []string{"goal#sprint#F_first#a1", "assign#I_1"} {
			if !reflect.DeepEqual(before["repo#7"][sk], after["repo#7"][sk]) {
				t.Fatalf("%s changed", sk)
			}
		}
	})
}

func TestRaidenSprintWhileLinked(t *testing.T) {
	// Epic #214, D4: with a linked project a create adds an iteration and makes no Raiden sprint.
	t.Run("a Raiden sprint is created only with no linked project and stays editable after (149:G25)", func(t *testing.T) {
		s := unlinked()
		g := linkedGitHub()
		h := syncHandler(t, g, s)
		res, a := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Mine", "2026-12-01", "2026-12-14")))
		if res.StatusCode != 200 || a.ID == "" {
			t.Fatalf("create %d", res.StatusCode)
		}
		s.parts["repo#7"]["source"] = store.Item{SK: "source", Attrs: map[string]string{"origin": "github", "project": "P", "field": "F"}}
		if res, b := runSprint(t, h, sprintReq(webOrigin, secretToken, sprintBody("Other", "2026-12-01", "2026-12-14"))); res.StatusCode != 200 || b.Origin != "github" || len(g.writes) != 1 || len(raidenSprints(s, "repo#7")) != 1 {
			t.Fatalf("create while linked %d", res.StatusCode)
		}
		if res, b := runSprint(t, h, sprintReq(webOrigin, secretToken, editBody(a.ID, "Renamed", "2026-12-01", "2026-12-14"))); res.StatusCode != 200 || b.Name != "Renamed" {
			t.Fatalf("edit while linked %d", res.StatusCode)
		}
	})
}
