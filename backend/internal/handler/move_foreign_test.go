package handler

import (
	"fmt"
	"math/rand"
	"reflect"
	"testing"
	"testing/quick"
)

// Epic #206, story #208, D7: a move accepts an issue of another repository that has an item in
// the sprint project, and writes the iteration on that item.

func TestMoveForeignIssue(t *testing.T) {
	t.Run("accepts an issue of another repository that has an item in the sprint project and writes the iteration on that item (206:G15)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_9": {"P": "IT_9"}}
		s := projectStore()
		before := snapshot(s)
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_9", sp("F#a2"))))
		if res.StatusCode != 200 {
			t.Fatalf("status %d %s", res.StatusCode, res.Body)
		}
		if !reflect.DeepEqual(ops(g), []string{"SetIteration"}) {
			t.Fatalf("writes %v", ops(g))
		}
		w := g.writes[0]
		if w["project"] != "P" || w["item"] != "IT_9" || w["field"] != "F" || w["iteration"] != "a2" {
			t.Fatalf("write %v", w)
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("Raiden's records changed")
		}
	})
	t.Run("refuses an issue that is neither of this repository nor an item of the sprint project (206:G16)", func(t *testing.T) {
		// I_9 has an item in another project only; I_404 is not visible at all.
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_9": {"Q": "IT_Q"}}
		s := projectStore()
		before := snapshot(s)
		for _, issue := range []string{"I_9", "I_404"} {
			res, a := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody(issue, sp("F#a2"))))
			if res.StatusCode != 409 || a.Error != "unknown-issue" || len(g.writes) != 0 {
				t.Fatalf("%s: status %d error %q writes %v", issue, res.StatusCode, a.Error, ops(g))
			}
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("store changed")
		}
	})
	t.Run("refuses an issue of another repository when no sprint project is recorded (206:G16)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_9": {"P": "IT_9"}}
		s := projectStore()
		unlink(s)
		res, a := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_9", sp("raiden:1"))))
		if res.StatusCode != 409 || a.Error != "unknown-issue" || len(g.writes) != 0 {
			t.Fatalf("status %d error %q writes %v", res.StatusCode, a.Error, ops(g))
		}
	})
	t.Run("property: a foreign issue is accepted exactly when it has an item in the sprint project (206:G15, 206:G16)", func(t *testing.T) {
		check := func(seed int64) bool {
			r := rand.New(rand.NewSource(seed))
			projects := []string{"P", "Q", "R"}
			items := map[string]string{}
			inSprint := false
			for _, p := range projects {
				if r.Intn(2) == 0 {
					items[p] = fmt.Sprintf("IT_%s", p)
					inSprint = inSprint || p == "P"
				}
			}
			g := moveGitHub("ADMIN")
			g.items = map[string]map[string]string{"I_9": items}
			res, _ := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, moveBody("I_9", sp("F#a1"))))
			return (res.StatusCode == 200) == inSprint && (inSprint || len(g.writes) == 0)
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 40}); err != nil {
			t.Fatal(err)
		}
	})
}
