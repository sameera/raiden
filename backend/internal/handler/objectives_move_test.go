package handler

import (
	"encoding/json"
	"fmt"
	"reflect"
	"sort"
	"strings"
	"testing"
	"testing/quick"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #263, story #267: a move is the fourth objective change (D3). Test names carry the record's
// guarantees as 263:G<n>.

func rankBody(sprint, id, after string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "sprint": sprint, "change": "move", "id": id, "after": after})
	return string(b)
}

func threeObjectives(t *testing.T) (*Handler, *memStore, *graphGitHub) {
	h, s, g := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	mustAdd(t, h, "o2", "Two")
	mustAdd(t, h, "o3", "Three")
	return h, s, g
}

// 263:G12, 263:G1: a move saves the new order for every reader, and only after the role check.
func TestMoveSavesOrder_263_G12_263_G1(t *testing.T) {
	h, s, g := threeObjectives(t)
	if st, body := doObj(t, h, rankBody("F#a1", "o3", "top")); st != 200 {
		t.Fatalf("move to top: %d %v", st, body)
	}
	if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"Three", "One", "Two"}) {
		t.Fatalf("list %v", got)
	}
	st, body := doObj(t, h, rankBody("F#a1", "o3", "o1"))
	if st != 200 {
		t.Fatalf("move below: %d", st)
	}
	answer, _ := json.Marshal(body["objectives"])
	if !strings.Contains(string(answer), `"o1"`) || !reflect.DeepEqual(texts(listOf(s, "F#a1")), []string{"One", "Three", "Two"}) {
		t.Fatalf("list %v answer %s", texts(listOf(s, "F#a1")), answer)
	}
	g.permission = "WRITE"
	before := snapshot(s)
	if st, _ := doObj(t, h, rankBody("F#a1", "o2", "top")); st != 403 || !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatalf("not a goal editor: %d", st)
	}
}

// 263:G3: a move with an unknown origin or no token is refused before any record or GitHub call.
func TestMoveRefusedWithoutOriginOrToken_263_G3(t *testing.T) {
	h, s, g := threeObjectives(t)
	calls := len(g.queries)
	before := snapshot(s)
	for _, r := range []struct{ origin, token string }{{"https://evil.example", secretToken}, {"", secretToken}, {webOrigin, ""}} {
		req := syncReq(r.origin, r.token, rankBody("F#a1", "o3", "top"))
		req.RawPath = "/grooming/objective"
		res, _ := runSync(t, h, req)
		if res.StatusCode < 400 {
			t.Fatalf("%+v: status %d", r, res.StatusCode)
		}
	}
	if len(g.queries) != calls || !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("a refused move read or called something")
	}
}

// 263:G5, 263:G4: a move alters only that sprint's objective record and sends no write to GitHub.
func TestMoveTouchesOneRecord_263_G5_263_G4(t *testing.T) {
	h, s, g := threeObjectives(t)
	before := snapshot(s)
	calls := len(g.queries)
	if st, _ := doObj(t, h, rankBody("F#a1", "o1", "o3")); st != 200 {
		t.Fatalf("status %d", st)
	}
	after := snapshot(s)
	delete(before["repo#7"], objectivesPrefix+"F#a1")
	delete(after["repo#7"], objectivesPrefix+"F#a1")
	if !reflect.DeepEqual(before, after) {
		t.Fatal("another record changed")
	}
	for i := calls; i < len(g.queries); i++ {
		if strings.Contains(g.queries[i], "mutation") || g.auths[i] != "Bearer "+secretToken {
			t.Fatalf("call %d: %q", i, g.queries[i])
		}
	}
	stored, _ := json.Marshal(s.parts)
	if strings.Contains(string(stored), secretToken) {
		t.Fatal("token stored")
	}
}

// 263:G8: a move in an unknown sprint, of a gone objective or to a gone neighbour is a conflict,
// never a not-found; an objective placed after itself is a bad request.
func TestMoveRefusals_263_G8(t *testing.T) {
	h, s, _ := threeObjectives(t)
	before := snapshot(s)
	for _, c := range []struct {
		body string
		want int
	}{
		{rankBody("F#zz", "o1", "top"), 409},
		{rankBody("F#a1", "ghost", "top"), 409},
		{rankBody("F#a1", "o1", "ghost"), 409},
		{rankBody("F#a1", "o1", "o1"), 400},
		{rankBody("F#a1", "o1", ""), 400},
	} {
		if st, _ := doObj(t, h, c.body); st != c.want {
			t.Fatalf("%s: %d, want %d", c.body, st, c.want)
		}
	}
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("a refused move changed a record")
	}
}

// 263:G9: a move that fails in the store leaves the saved order as it was.
func TestMoveFailureLeavesList_263_G9(t *testing.T) {
	h, s, _ := threeObjectives(t)
	before := snapshot(s)
	s.failPut = true
	if st, _ := doObj(t, h, rankBody("F#a1", "o3", "top")); st != 503 {
		t.Fatalf("status %d", st)
	}
	s.failPut = false
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("order changed")
	}
}

// 263:G10: a move that races a teammate's add keeps both; a move aimed at an objective the
// teammate removed is refused.
func TestMoveRaceKeepsBoth_263_G10(t *testing.T) {
	h, s, _ := threeObjectives(t)
	s.beforeGuarded = func() {
		it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
		it.Attrs = map[string]string{"items": `[{"id":"o1","text":"One"},{"id":"o2","text":"Two"},{"id":"o3","text":"Three"},{"id":"mate","text":"Teammate"}]`, store.RevAttr: "4"}
		s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
		s.beforeGuarded = nil
	}
	if st, _ := doObj(t, h, rankBody("F#a1", "o3", "top")); st != 200 {
		t.Fatalf("status %d", st)
	}
	if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"Three", "One", "Two", "Teammate"}) {
		t.Fatalf("list %v", got)
	}
	s.beforeGuarded = func() {
		it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
		it.Attrs = map[string]string{"items": `[{"id":"o3","text":"Three"}]`, store.RevAttr: "9"}
		s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
		s.beforeGuarded = nil
	}
	if st, _ := doObj(t, h, rankBody("F#a1", "o1", "top")); st != 409 {
		t.Fatalf("a move of a removed objective: %d", st)
	}
	if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"Three"}) {
		t.Fatalf("list %v", got)
	}
}

// 263:G5, 263:G10, 263:G15: for any list and any move, the same objectives remain once each, the
// moved one sits at the named place, the others keep their relative order, and the input is not
// changed. A move to the place it already holds changes nothing.
func TestApplyMoveProperties_263_G5_263_G10_263_G15(t *testing.T) {
	prop := func(n uint8, from uint8, to uint8) bool {
		size := int(n%8) + 1
		list := []Objective{}
		for i := 0; i < size; i++ {
			list = append(list, Objective{ID: fmt.Sprintf("i%d", i), Text: fmt.Sprintf("t%d", i)})
		}
		orig := append([]Objective{}, list...)
		id := list[int(from)%size].ID
		after := "top"
		if k := int(to) % (size + 1); k > 0 && list[k-1].ID != id {
			after = list[k-1].ID
		} else if k > 0 {
			after = "top"
		}
		out, changed, err := applyObjective(list, objectiveChange{Kind: "move", ID: id, After: after}, size)
		if err != nil || !reflect.DeepEqual(list, orig) || len(out) != size {
			return false
		}
		ids := []string{}
		for _, o := range out {
			ids = append(ids, o.ID)
		}
		sorted := append([]string{}, ids...)
		sort.Strings(sorted)
		want := []string{}
		for _, o := range list {
			want = append(want, o.ID)
		}
		sort.Strings(want)
		if !reflect.DeepEqual(sorted, want) {
			return false
		}
		at := -1
		for i, x := range ids {
			if x == id {
				at = i
			}
		}
		if after == "top" && at != 0 {
			return false
		}
		if after != "top" && (at == 0 || ids[at-1] != after) {
			return false
		}
		rest := func(l []string) []string {
			r := []string{}
			for _, x := range l {
				if x != id {
					r = append(r, x)
				}
			}
			return r
		}
		before := []string{}
		for _, o := range list {
			before = append(before, o.ID)
		}
		if !reflect.DeepEqual(rest(ids), rest(before)) {
			return false
		}
		return changed == !reflect.DeepEqual(ids, before)
	}
	if err := quick.Check(prop, nil); err != nil {
		t.Fatal(err)
	}
}
