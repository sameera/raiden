package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"testing/quick"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #263, story #266: ranked sprint objectives. Test names carry the record's guarantees.

func objBody(sprint, change, id, text string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "sprint": sprint, "change": change, "id": id, "text": text})
	return string(b)
}

func doObj(t *testing.T, h *Handler, body string) (int, map[string]any) {
	t.Helper()
	r := syncReq(webOrigin, secretToken, body)
	r.RawPath = "/grooming/objective"
	res, _ := runSync(t, h, r)
	var out map[string]any
	_ = json.Unmarshal([]byte(res.Body), &out)
	return res.StatusCode, out
}

func doLimit(t *testing.T, h *Handler, limit any) int {
	t.Helper()
	b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "limit": limit})
	r := syncReq(webOrigin, secretToken, string(b))
	r.RawPath = "/grooming/limit"
	res, _ := runSync(t, h, r)
	return res.StatusCode
}

func listOf(s *memStore, sprint string) []Objective {
	items := map[string]store.Item{}
	for sk, it := range s.parts["repo#7"] {
		items[sk] = it
	}
	l, _ := readObjectives(items, sprint)
	return l
}

func texts(l []Objective) []string {
	out := []string{}
	for _, o := range l {
		out = append(out, o.Text)
	}
	return out
}

func editorHandler(t *testing.T) (*Handler, *memStore, *graphGitHub) {
	g := &graphGitHub{databaseID: 7, permission: "MAINTAIN"}
	s := seeded()
	return syncHandler(t, g, s), s, g
}

func mustAdd(t *testing.T, h *Handler, id, text string) {
	t.Helper()
	if st, body := doObj(t, h, objBody("F#a1", "add", id, text)); st != 200 {
		t.Fatalf("add %s: %d %v", id, st, body)
	}
}

// 263:G1, 263:G3: an objective change needs a goal editor and refuses before reading anything.
func TestObjectiveWriterRoleAndOrigin_263_G1_263_G3(t *testing.T) {
	for _, c := range []struct {
		name, origin, token string
		perm                string
		want                int
		github              bool
	}{
		{"no origin", "", secretToken, "ADMIN", 403, false},
		{"other origin", "https://evil.example", secretToken, "ADMIN", 403, false},
		{"no token", webOrigin, "", "ADMIN", 401, false},
		{"write role", webOrigin, secretToken, "WRITE", 403, true},
		{"read role", webOrigin, secretToken, "READ", 403, true},
	} {
		t.Run(c.name, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, permission: c.perm}
			s := seeded()
			before := snapshot(s)
			s.calls = 0
			r := syncReq(c.origin, c.token, objBody("F#a1", "add", "o1", "Ship it"))
			r.RawPath = "/grooming/objective"
			res, _ := runSync(t, syncHandler(t, g, s), r)
			if res.StatusCode != c.want || s.calls != 0 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("status %d calls %d", res.StatusCode, s.calls)
			}
			if !c.github && len(g.queries) != 0 {
				t.Fatalf("GitHub was called %d times", len(g.queries))
			}
		})
	}
	for _, role := range []string{"ADMIN", "MAINTAIN"} {
		g := &graphGitHub{databaseID: 7, permission: role}
		if st, _ := doObj(t, syncHandler(t, g, seeded()), objBody("F#a1", "add", "o1", "x")); st != 200 {
			t.Fatalf("%s refused: %d", role, st)
		}
	}
}

// 263:G3, 263:G34: a limit change has the same origin, token and role rules.
func TestLimitWriterRules_263_G3_263_G34(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "WRITE"}
	s := seeded()
	h := syncHandler(t, g, s)
	before := snapshot(s)
	if st := doLimit(t, h, 5); st != 403 || !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatalf("non-editor status %d", st)
	}
	r := syncReq("https://evil.example", secretToken, `{"owner":"acme","name":"widgets","limit":5}`)
	r.RawPath = "/grooming/limit"
	g2 := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	s2 := seeded()
	s2.calls = 0
	if res, _ := runSync(t, syncHandler(t, g2, s2), r); res.StatusCode != 403 || s2.calls != 0 || len(g2.queries) != 0 {
		t.Fatalf("origin refusal %d", res.StatusCode)
	}
	g.permission = "ADMIN"
	if st := doLimit(t, h, 5); st != 200 || objectiveLimitOf(map[string]store.Item{limitKey: s.parts["repo#7"][limitKey]}) != 5 {
		t.Fatalf("editor status %d", st)
	}
}

// 263:G33: no saved limit means 3; the server refuses a limit below 1 or above 50.
func TestObjectiveLimitBounds_263_G33(t *testing.T) {
	h, s, _ := editorHandler(t)
	if objectiveLimitOf(map[string]store.Item{}) != 3 {
		t.Fatal("default is not 3")
	}
	for _, bad := range []any{0, -1, 51, 1000, "five", nil} {
		before := snapshot(s)
		if st := doLimit(t, h, bad); st != 400 || !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatalf("%v: status %d", bad, st)
		}
	}
	for _, ok := range []int{1, 50} {
		if st := doLimit(t, h, ok); st != 200 {
			t.Fatalf("%d refused: %d", ok, st)
		}
	}
}

// 263:G5, 263:G9: a change alters only that sprint's objective record and never sends a GitHub write.
func TestObjectiveTouchesOneRecord_263_G5_263_G4(t *testing.T) {
	h, s, g := editorHandler(t)
	before := snapshot(s)
	mustAdd(t, h, "o1", "Ship it")
	after := snapshot(s)
	delete(after["repo#7"], objectivesPrefix+"F#a1")
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("other records changed")
	}
	for i, q := range g.queries {
		if !strings.HasPrefix(q, "query ") || strings.Contains(q, "mutation") || g.methods[i] != "POST" || g.auths[i] != "Bearer "+secretToken {
			t.Fatalf("call %d: %q", i, q)
		}
	}
	stored, _ := json.Marshal(s.parts)
	if strings.Contains(string(stored), secretToken) {
		t.Fatal("token stored")
	}
}

// 263:G6: saving or clearing the goal leaves the objectives alone.
func TestGoalSaveKeepsObjectives_263_G6(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	want := listOf(s, "F#a1")
	for _, text := range []string{"A goal", ""} {
		if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", text))); res.StatusCode != 200 {
			t.Fatalf("goal %d", res.StatusCode)
		}
		if got := listOf(s, "F#a1"); !reflect.DeepEqual(got, want) {
			t.Fatalf("objectives %v", got)
		}
	}
}

// 263:G7: a sync never creates, changes or deletes objectives or the limit.
func TestSyncLeavesObjectivesAlone_263_G7(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	s.parts["repo#7"][objectivesPrefix+"F_first#a1"] = store.Item{SK: objectivesPrefix + "F_first#a1", Attrs: map[string]string{"items": `[{"id":"o1","text":"One"}]`, "rev": "1"}}
	s.parts["repo#7"][limitKey] = store.Item{SK: limitKey, Attrs: map[string]string{"value": "7"}}
	before := snapshot(s)
	g.projects[2].Fields[1].Completed = nil
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	after := snapshot(s)
	for _, sk := range []string{objectivesPrefix + "F_first#a1", limitKey} {
		if !reflect.DeepEqual(before["repo#7"][sk], after["repo#7"][sk]) {
			t.Fatalf("%s changed", sk)
		}
	}
}

// 263:G8: text rules, an unknown sprint and an add past the limit are refused; none is a not-found.
func TestObjectiveRefusals_263_G8(t *testing.T) {
	h, s, _ := editorHandler(t)
	for _, bad := range []string{"", "   ", strings.Repeat("a", 201), strings.Repeat("é", 201), "two\nlines"} {
		before := snapshot(s)
		if st, _ := doObj(t, h, objBody("F#a1", "add", "o1", bad)); st != 400 || !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatalf("%q: %d", bad, st)
		}
	}
	if st, body := doObj(t, h, objBody("F#zz", "add", "o1", "x")); st != 409 || body["error"] != "unknown-sprint" {
		t.Fatalf("unknown sprint %d %v", st, body)
	}
	mustAdd(t, h, "o1", strings.Repeat("é", 200))
	mustAdd(t, h, "o2", "<b>two</b>")
	mustAdd(t, h, "o3", "three")
	if st, body := doObj(t, h, objBody("F#a1", "add", "o4", "four")); st != 409 || body["error"] != "objective-limit" {
		t.Fatalf("past limit %d %v", st, body)
	}
	if got := texts(listOf(s, "F#a1")); len(got) != 3 || got[1] != "<b>two</b>" {
		t.Fatalf("list %v", got)
	}
	if st, _ := doObj(t, h, objBody("F#a1", "text", "ghost", "x")); st == 404 || st != 409 {
		t.Fatalf("gone objective %d", st)
	}
}

// 263:G9: a refused change or a failed store write leaves the saved objectives as they were.
func TestObjectiveFailureLeavesList_263_G9(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	before := snapshot(s)
	s.failPut = true
	if st, _ := doObj(t, h, objBody("F#a1", "add", "o2", "Two")); st != 503 {
		t.Fatalf("status %d", st)
	}
	s.failPut = false
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("list changed")
	}
}

// 263:G10: two changes at the same moment are both kept; the guarded save retries.
func TestObjectiveRaceKeepsBoth_263_G10(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	s.beforeGuarded = func() {
		// A teammate's add lands between this change's read and its save.
		it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
		it.Attrs = map[string]string{"items": `[{"id":"o1","text":"One"},{"id":"mate","text":"Teammate"}]`, store.RevAttr: "2"}
		s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
	}
	if st, _ := doObj(t, h, objBody("F#a1", "text", "o1", "One edited")); st != 200 {
		t.Fatalf("status %d", st)
	}
	if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"One edited", "Teammate"}) {
		t.Fatalf("list %v", got)
	}
	// A change aimed at an objective the other change removed fails.
	s.beforeGuarded = func() {
		it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
		it.Attrs = map[string]string{"items": `[{"id":"mate","text":"Teammate"}]`, store.RevAttr: "9"}
		s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
	}
	if st, body := doObj(t, h, objBody("F#a1", "text", "o1", "Late")); st != 409 || body["error"] != "unknown-objective" {
		t.Fatalf("removed target %d %v", st, body)
	}
	// A save that keeps losing the race ends in a conflict refusal.
	s.parts["repo#7"][objectivesPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + "F#a1", Attrs: map[string]string{"items": `[{"id":"o1","text":"One"}]`, store.RevAttr: "20"}}
	rev := 20
	s2 := &racing{memStore: s, bump: func() {
		rev++
		it := s.parts["repo#7"][objectivesPrefix+"F#a1"]
		it.Attrs = map[string]string{"items": it.Attrs["items"], store.RevAttr: fmt.Sprint(rev)}
		s.parts["repo#7"][objectivesPrefix+"F#a1"] = it
	}}
	h.Store = s2
	if st, body := doObj(t, h, objBody("F#a1", "text", "o1", "Never")); st != 409 || body["error"] != "objectives-changed" {
		t.Fatalf("lost race %d %v", st, body)
	}
}

type racing struct {
	*memStore
	bump func()
}

func (r *racing) PutGuarded(ctx context.Context, pk string, it store.Item, was string) error {
	r.bump()
	return r.memStore.PutGuarded(ctx, pk, it, was)
}

// 263:G11: an add sent twice leaves one objective.
func TestObjectiveAddTwice_263_G11(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	mustAdd(t, h, "o1", "One")
	if len(listOf(s, "F#a1")) != 1 {
		t.Fatalf("list %v", listOf(s, "F#a1"))
	}
}

// 263:G14: removing an objective closes the gap in one save; the ones below move up one rank.
func TestObjectiveRemoveClosesGap_263_G14(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	mustAdd(t, h, "o2", "Two")
	mustAdd(t, h, "o3", "Three")
	if st, _ := doObj(t, h, objBody("F#a1", "remove", "o2", "")); st != 200 {
		t.Fatalf("status %d", st)
	}
	if got := texts(listOf(s, "F#a1")); !reflect.DeepEqual(got, []string{"One", "Three"}) {
		t.Fatalf("list %v", got)
	}
	if st, _ := doObj(t, h, objBody("F#a1", "remove", "o2", "")); st != 200 {
		t.Fatalf("second remove %d", st)
	}
}

// 263:G12, 263:G35: the sync answer carries every list in rank order and the limit; lowering the
// limit below a count deletes nothing.
func TestSyncCarriesObjectives_263_G12_263_G35(t *testing.T) {
	h, s, _ := editorHandler(t)
	mustAdd(t, h, "o1", "One")
	mustAdd(t, h, "o2", "Two")
	mustAdd(t, h, "o3", "Three")
	if st := doLimit(t, h, 1); st != 200 {
		t.Fatal(st)
	}
	if st, body := doObj(t, h, objBody("F#a1", "add", "o4", "Four")); st != 409 || body["error"] != "objective-limit" {
		t.Fatalf("%d %v", st, body)
	}
	res, _ := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	var a struct {
		Objectives []struct {
			Sprint string      `json:"sprint"`
			Items  []Objective `json:"items"`
		} `json:"objectives"`
		Limit int `json:"objectiveLimit"`
	}
	if err := json.Unmarshal([]byte(res.Body), &a); err != nil {
		t.Fatal(err)
	}
	if a.Limit != 1 || len(a.Objectives) != 1 || a.Objectives[0].Sprint != "F#a1" || !reflect.DeepEqual(texts(a.Objectives[0].Items), []string{"One", "Two", "Three"}) {
		t.Fatalf("answer %s", res.Body)
	}
	_ = s
}

// Property (263:G5, 263:G10, 263:G11, 263:G14): applying a change never alters the list it was given,
// never exceeds the limit through an add, keeps the order of the others, and an add or remove
// applied twice equals once.
func TestApplyObjectiveProperties_263_G5_263_G10_263_G11_263_G14(t *testing.T) {
	prop := func(ids []uint8, pick uint8, kind uint8) bool {
		list := []Objective{}
		seen := map[string]bool{}
		for _, n := range ids {
			id := fmt.Sprintf("i%d", n%20)
			if !seen[id] {
				seen[id] = true
				list = append(list, Objective{ID: id, Text: "t" + id})
			}
		}
		orig := append([]Objective{}, list...)
		c := objectiveChange{Kind: []string{"add", "text", "remove"}[int(kind)%3], ID: fmt.Sprintf("i%d", pick%25), Text: "new"}
		limit := 10
		out, _, err := applyObjective(list, c, limit)
		if !reflect.DeepEqual(list, orig) {
			return false
		}
		if err != nil {
			return c.Kind == "add" && len(list) >= limit || c.Kind == "text"
		}
		if c.Kind == "add" && len(out) > len(list) && len(out) > limit {
			return false
		}
		again, _, err2 := applyObjective(out, c, limit)
		if c.Kind != "text" && err2 != nil {
			return false
		}
		if c.Kind != "text" && !reflect.DeepEqual(again, out) {
			return false
		}
		if c.Kind == "remove" {
			want := []Objective{}
			for _, o := range list {
				if o.ID != c.ID {
					want = append(want, o)
				}
			}
			return reflect.DeepEqual(out, want)
		}
		return true
	}
	if err := quick.Check(prop, nil); err != nil {
		t.Fatal(err)
	}
}
