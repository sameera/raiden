package handler

import (
	"reflect"
	"testing"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #206, story #209: what the backlog change leaves as it was.

func TestSprintProjectChoiceUnchanged(t *testing.T) {
	t.Run("a recorded sprint project is kept, and a repick happens only when it is unlinked (206:G21)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, projects: twoProjects()}
		s := newMemStore()
		s.parts["repo#7"] = map[string]store.Item{"source": {SK: "source", Attrs: map[string]string{
			"origin": originGitHub, "project": "PVT_late", "field": "F_late"}}}
		h := syncHandler(t, g, s)
		_, a := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if a.Source == nil || a.Source.Project != "PVT_late" {
			t.Fatalf("kept choice lost: %+v", a.Source)
		}
		g.projects = g.projects[2:]
		_, b := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if b.Source == nil || b.Source.Project != "PVT_early" {
			t.Fatalf("unlinked project still the source: %+v", b.Source)
		}
	})
	t.Run("a sprint move writes the issue's iteration on an item of the sprint project (206:G21)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_1": {"P": "IT_1"}}
		res, _ := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a2"))))
		if res.StatusCode != 200 || !reflect.DeepEqual(ops(g), []string{"SetIteration"}) {
			t.Fatalf("status %d writes %v", res.StatusCode, ops(g))
		}
		if w := g.writes[0]; w["project"] != "P" || w["item"] != "IT_1" || w["field"] != "F" || w["iteration"] != "a2" {
			t.Fatalf("write %v", w)
		}
	})
}

func TestOrderSaveAddsNoRepositoryCheck(t *testing.T) {
	t.Run("saving a band's order accepts any issue identity, as before, and checks no repository (206:G22)", func(t *testing.T) {
		ids := [][]string{{"I_1", "I_2"}, {"I_other_repo", "I_1"}, {"I_never_seen"}}
		for _, list := range ids {
			g := moveGitHub("ADMIN")
			s := projectStore()
			res, _ := runSync(t, syncHandler(t, g, s), orderReq(webOrigin, secretToken, orderBody(sp("raiden:1"), list)))
			if res.StatusCode != 200 {
				t.Fatalf("%v: status %d %s", list, res.StatusCode, res.Body)
			}
			got, ok := savedOrder(s, "raiden:1")
			if !ok || !reflect.DeepEqual(got, list) {
				t.Fatalf("saved %v want %v", got, list)
			}
			if len(g.writes) != 0 {
				t.Fatalf("GitHub writes %v", ops(g))
			}
		}
	})
}
