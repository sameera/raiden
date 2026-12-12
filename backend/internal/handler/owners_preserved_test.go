package handler

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #265, story #284: behaviour that owners must leave as it was. Names carry 265:G<n>.

func TestOwnersKeepEarlierBehaviour(t *testing.T) {
	t.Run("an owner change alters only that sprint's objectives, keeps concurrent changes, and an add sent twice leaves one (265:G35)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		mustAdd(t, h, "o1", "One")
		before := snapshot(s)
		if st, _ := doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": ada})); st != 200 {
			t.Fatalf("edit %d", st)
		}
		after := snapshot(s)
		delete(before["repo#7"], objectivesPrefix+"F#a1")
		delete(after["repo#7"], objectivesPrefix+"F#a1")
		if !reflect.DeepEqual(before, after) {
			t.Fatal("a record other than the sprint's objective list changed")
		}
		// A teammate's add lands between this edit's read and its save: both stay.
		s.beforeGuarded = func() {
			it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
			it.Attrs = map[string]string{"items": `[{"id":"o1","text":"One"},{"id":"mate","text":"Mate"}]`, store.RevAttr: "30"}
			s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
		}
		if st, _ := doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": core})); st != 200 {
			t.Fatalf("raced edit %d", st)
		}
		s.beforeGuarded = nil
		if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"One", "Mate"}) {
			t.Fatalf("list %v", got)
		}
		if o := ownerOf(s, "o1"); o == nil || o.Handle != "acme/core" {
			t.Fatalf("owner %v", o)
		}
		withOwner := ownerReq("add", "o9", map[string]any{"text": "Nine", "objectiveOwner": ada})
		doObj(t, h, withOwner)
		doObj(t, h, withOwner)
		n := 0
		for _, o := range listOf(s, "F#a1") {
			if o.ID == "o9" {
				n++
			}
		}
		if n != 1 {
			t.Fatalf("o9 appears %d times", n)
		}
	})

	t.Run("a goal save never changes objectives and an objective save never changes the goal (265:G36)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", "The goal"))); res.StatusCode != 200 {
			t.Fatalf("goal %d", res.StatusCode)
		}
		goalBefore := snapshot(s)["repo#7"]
		mustAdd(t, h, "o1", "One")
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": ada}))
		goalAfter := snapshot(s)["repo#7"]
		for sk, it := range goalBefore {
			if !strings.HasPrefix(sk, objectivesPrefix) && !reflect.DeepEqual(it, goalAfter[sk]) {
				t.Fatalf("%s changed by an objective save", sk)
			}
		}
		want := listOf(s, "F#a1")
		if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", "Another"))); res.StatusCode != 200 {
			t.Fatalf("goal %d", res.StatusCode)
		}
		if got := listOf(s, "F#a1"); !reflect.DeepEqual(got, want) {
			t.Fatalf("objectives changed by a goal save: %v", got)
		}
	})

	t.Run("a sync never creates, changes or deletes an objective list, so never an owner (265:G37)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		key := objectivesPrefix + "F_first#a1"
		s.parts["repo#7"][key] = store.Item{SK: key, Attrs: map[string]string{"items": `[{"id":"o1","text":"One","owner":{"kind":"person","id":11,"handle":"ada"}}]`, "rev": "1"}}
		before := snapshot(s)["repo#7"][key]
		g.projects[2].Fields[1].Completed = nil
		res, _ := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		if after := snapshot(s)["repo#7"][key]; !reflect.DeepEqual(before, after) {
			t.Fatalf("list changed: %v", after)
		}
		var out map[string]any
		_ = json.Unmarshal([]byte(res.Body), &out)
		if !strings.Contains(res.Body, `"handle":"ada"`) {
			t.Fatal("the sync answer lost the owner")
		}
	})

	t.Run("the backend never stores, logs or returns the sign-in token, owner saves included (265:G40)", func(t *testing.T) {
		h, s, g := editorHandler(t)
		mustAdd(t, h, "o1", "One")
		r := syncReq(webOrigin, secretToken, ownerReq("edit", "o1", map[string]any{"objectiveOwner": ada}))
		r.RawPath = "/grooming/objective"
		res, _ := runSync(t, h, r)
		stored, _ := json.Marshal(s.parts)
		for name, text := range map[string]string{"response": res.Body, "store": string(stored)} {
			if strings.Contains(text, secretToken) {
				t.Fatalf("token found in %s", name)
			}
		}
		for i, q := range g.queries {
			if strings.Contains(q, "mutation") || g.auths[i] != "Bearer "+secretToken {
				t.Fatalf("call %d: %q", i, q)
			}
		}
	})
}
