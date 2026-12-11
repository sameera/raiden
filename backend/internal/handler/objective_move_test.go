package handler

import (
	"encoding/json"
	"reflect"
	"strconv"
	"sync"
	"testing"
	"testing/quick"

	"github.com/raiden/raiden/backend/internal/store"
)

// Story #267 of epic #263: a goal editor moves an objective to a new rank. The page sends one move
// naming the objective and the place it now sits: "top", or the objective it sits directly below.

func objMoveBody(sprint, id, after string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "sprint": sprint, "change": "move", "id": id, "after": after})
	return string(b)
}

func objMove(t *testing.T, h *Handler, sprint, id, after string) (int, objAnswer) {
	t.Helper()
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objMoveBody(sprint, id, after)))
	return res.StatusCode, a
}

func three(t *testing.T) (*memStore, *Handler) {
	t.Helper()
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "One")
	add(t, h, "F#a1", "o2", "Two")
	add(t, h, "F#a1", "o3", "Three")
	return s, h
}

// (263:G15, 263:G12) A move puts the objective at its new place, saves the new order whole, and
// answers with the saved list. Moving to the place it already holds changes nothing.
func TestMoveObjectiveSavesNewOrder_263G15_263G12(t *testing.T) {
	s, h := three(t)
	if code, a := objMove(t, h, "F#a1", "o3", "top"); code != 200 || !reflect.DeepEqual(texts(a.Objectives), []string{"Three", "One", "Two"}) || !reflect.DeepEqual(texts(saved(s, "F#a1")), []string{"Three", "One", "Two"}) {
		t.Fatalf("up: %d %v saved %v", code, texts(a.Objectives), texts(saved(s, "F#a1")))
	}
	// Down: One below Two, then One below Three.
	if code, a := objMove(t, h, "F#a1", "o1", "o2"); code != 200 || !reflect.DeepEqual(texts(a.Objectives), []string{"Three", "Two", "One"}) {
		t.Fatalf("down: %d %v", code, texts(a.Objectives))
	}
	rev := s.parts["repo#7"][objectivesPrefix+sprintPrefix+"F#a1"].Attrs["rev"]
	if code, a := objMove(t, h, "F#a1", "o1", "o2"); code != 200 || !reflect.DeepEqual(texts(a.Objectives), []string{"Three", "Two", "One"}) {
		t.Fatalf("move to the place it holds: %d %v", code, texts(a.Objectives))
	}
	if now := s.parts["repo#7"][objectivesPrefix+sprintPrefix+"F#a1"].Attrs["rev"]; now != rev {
		t.Fatalf("a move to the same place wrote again: revision %s then %s", rev, now)
	}
}

// (263:G15) Property: for any list, any objective and any place, a move keeps every objective and
// its text, puts the objective directly below the named neighbour (or first for "top"), and leaves
// the others in their relative order.
func TestApplyMoveProperties_263G15(t *testing.T) {
	build := func(n uint8) []objective {
		list := []objective{}
		for i := 0; i < int(n%8)+2; i++ {
			list = append(list, objective{ID: "o" + strconv.Itoa(i), Text: "t" + strconv.Itoa(i)})
		}
		return list
	}
	prop := func(n, who, where uint8) bool {
		list := build(n)
		id := list[int(who)%len(list)].ID
		after := "top"
		if k := int(where) % (len(list) + 1); k > 0 && list[k-1].ID != id {
			after = list[k-1].ID
		}
		out, err := applyObjective(list, objectiveChange{Kind: "move", ID: id, After: after}, 50)
		if err != nil || len(out) != len(list) {
			return false
		}
		rest := []string{}
		for _, o := range list {
			if o.ID != id {
				rest = append(rest, o.ID)
			}
		}
		pos := 0
		if after != "top" {
			for i, x := range rest {
				if x == after {
					pos = i + 1
				}
			}
		}
		want := append(append(append([]string{}, rest[:pos]...), id), rest[pos:]...)
		got := []string{}
		for _, o := range out {
			got = append(got, o.ID)
			for _, p := range list {
				if p.ID == o.ID && p != o {
					return false
				}
			}
		}
		return reflect.DeepEqual(got, want)
	}
	if err := quick.Check(prop, nil); err != nil {
		t.Fatal(err)
	}
}

// (263:G8, 263:G9) A move whose objective or neighbour is gone, or that names itself, is refused
// as a conflict or a bad request, never a not-found, and changes nothing.
func TestMoveRefusals_263G8_263G9(t *testing.T) {
	for _, c := range []struct {
		name, sprint, id, after string
		code                    int
	}{
		{"objective gone", "F#a1", "zz", "top", 409},
		{"neighbour gone", "F#a1", "o1", "zz", 409},
		{"unknown sprint", "F#zz", "o1", "top", 409},
		{"itself", "F#a1", "o1", "o1", 400},
		{"empty place", "F#a1", "o1", "", 400},
		{"bad place", "F#a1", "o1", "a b", 400},
	} {
		t.Run(c.name, func(t *testing.T) {
			s, h := three(t)
			before := snapshot(s)
			if code, _ := objMove(t, h, c.sprint, c.id, c.after); code != c.code {
				t.Fatalf("status %d, want %d", code, c.code)
			}
			if !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatal("store changed")
			}
		})
	}
	s, h := three(t)
	before := snapshot(s)
	s.failPut = true
	if code, _ := objMove(t, h, "F#a1", "o3", "top"); code != 503 {
		t.Fatalf("store failure: status %d", code)
	}
	s.failPut = false
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("a failed move altered the saved objectives")
	}
}

// (263:G1, 263:G3, 263:G4) A move needs the goal editor role, a known origin and a token, and
// writes nothing to GitHub.
func TestMoveNeedsGoalEditor_263G1_263G3_263G4(t *testing.T) {
	s, _ := three(t)
	before := snapshot(s)
	reader := &graphGitHub{databaseID: 7, permission: "WRITE"}
	if res, _ := runObj(t, syncHandler(t, reader, s), objReq(webOrigin, secretToken, objMoveBody("F#a1", "o3", "top"))); res.StatusCode != 403 {
		t.Fatalf("reader: status %d", res.StatusCode)
	}
	h := syncHandler(t, editor(), s)
	s.calls = 0
	if res, _ := runObj(t, h, objReq("https://evil.example", secretToken, objMoveBody("F#a1", "o3", "top"))); res.StatusCode != 403 || s.calls != 0 {
		t.Fatalf("unknown origin: status %d, %d store calls", res.StatusCode, s.calls)
	}
	if res, _ := runObj(t, h, objReq(webOrigin, "", objMoveBody("F#a1", "o3", "top"))); res.StatusCode != 401 || s.calls != 0 {
		t.Fatalf("no token: status %d, %d store calls", res.StatusCode, s.calls)
	}
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("a refused move changed the store")
	}
	g := editor()
	if res, _ := runObj(t, syncHandler(t, g, s), objReq(webOrigin, secretToken, objMoveBody("F#a1", "o3", "top"))); res.StatusCode != 200 {
		t.Fatalf("editor: status %d", res.StatusCode)
	}
	for _, a := range g.auths {
		if a != "Bearer "+secretToken {
			t.Fatalf("GitHub asked with %q", a)
		}
	}
}

// (263:G5) A move alters only that sprint's objective list.
func TestMoveTouchesOneRecord_263G5(t *testing.T) {
	s, h := three(t)
	add(t, h, "F#a2", "x1", "Other")
	add(t, h, "F#a2", "x2", "Other two")
	before := snapshot(s)
	if code, _ := objMove(t, h, "F#a1", "o3", "top"); code != 200 {
		t.Fatal(code)
	}
	after := snapshot(s)
	delete(after["repo#7"], objectivesPrefix+sprintPrefix+"F#a1")
	delete(before["repo#7"], objectivesPrefix+sprintPrefix+"F#a1")
	if !reflect.DeepEqual(before, after) {
		t.Fatal("a move changed another record")
	}
}

// (263:G10) A move that races a teammate's add keeps both; a move aimed at an objective the
// teammate removed is refused.
func TestMoveRacesKeepBoth_263G10(t *testing.T) {
	s, h := three(t)
	var once sync.Once
	s.afterQuery = func(pk string) {
		once.Do(func() {
			list := append(saved(s, "F#a1"), objective{ID: "mate", Text: "Teammate"})
			raw, _ := json.Marshal(list)
			s.parts[pk][objectivesPrefix+sprintPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + sprintPrefix + "F#a1", Attrs: map[string]string{"list": string(raw), "rev": "9"}}
		})
	}
	if code, _ := objMove(t, h, "F#a1", "o3", "top"); code != 200 {
		t.Fatal(code)
	}
	s.afterQuery = nil
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"Three", "One", "Two", "Teammate"}) {
		t.Fatalf("saved %v, want the move and the teammate's add", got)
	}
	s.afterQuery = func(pk string) {
		s.afterQuery = nil
		raw, _ := json.Marshal([]objective{{ID: "o1", Text: "One"}})
		s.parts[pk][objectivesPrefix+sprintPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + sprintPrefix + "F#a1", Attrs: map[string]string{"list": string(raw), "rev": "20"}}
	}
	if code, a := objMove(t, h, "F#a1", "o2", "top"); code != 409 || a.Error != "unknown-objective" {
		t.Fatalf("move of a removed objective: %d %q", code, a.Error)
	}
}
