package handler

import (
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"
	"testing/quick"
)

// Epic #265, story #282: an objective's owner. Test names carry the record's guarantees as 265:G<n>.

var ada = map[string]any{"kind": "person", "id": 11, "handle": "ada"}
var core = map[string]any{"kind": "team", "id": 22, "handle": "acme/core"}

func ownerReq(change, id string, fields map[string]any) string {
	m := map[string]any{"owner": "acme", "name": "widgets", "sprint": "F#a1", "change": change, "id": id}
	for k, v := range fields {
		m[k] = v
	}
	b, _ := json.Marshal(m)
	return string(b)
}

func ownerOf(s *memStore, id string) *Owner {
	for _, o := range listOf(s, "F#a1") {
		if o.ID == id {
			return o.Owner
		}
	}
	return nil
}

func TestObjectiveOwner(t *testing.T) {
	t.Run("an add carries an owner and a saved owner holds only kind, number and handle (265:G1)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		if st, body := doObj(t, h, ownerReq("add", "o1", map[string]any{"text": "Ship", "objectiveOwner": ada})); st != 200 {
			t.Fatalf("%d %v", st, body)
		}
		raw := s.parts["repo#7"][objectivesPrefix+"F#a1"].Attrs["items"]
		if !strings.Contains(raw, `"owner":{"kind":"person","id":11,"handle":"ada"}`) {
			t.Fatalf("stored %s", raw)
		}
		// Extra fields (a name, an email) are refused, so none can be saved.
		extra := map[string]any{"kind": "person", "id": 11, "handle": "ada", "name": "Ada L", "email": "a@b.c"}
		if st, _ := doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": extra})); st != 400 {
			t.Fatalf("extra fields %d", st)
		}
	})

	t.Run("an objective has one owner and a second replaces the first (265:G1, 265:G21)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		mustAdd(t, h, "o1", "Ship")
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": ada}))
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": core}))
		if o := ownerOf(s, "o1"); o == nil || o.Handle != "acme/core" {
			t.Fatalf("owner %v", o)
		}
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": nil}))
		if o := ownerOf(s, "o1"); o != nil {
			t.Fatalf("owner not cleared: %v", o)
		}
	})

	t.Run("a text change that names no owner leaves the saved owner, also from an older page (265:G9)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		doObj(t, h, ownerReq("add", "o1", map[string]any{"text": "Ship", "objectiveOwner": ada}))
		// An older page sends the "text" change with no owner field.
		if st, _ := doObj(t, h, objBody("F#a1", "text", "o1", "Ship it")); st != 200 {
			t.Fatalf("status %d", st)
		}
		if o := ownerOf(s, "o1"); o == nil || o.ID != 11 || listOf(s, "F#a1")[0].Text != "Ship it" {
			t.Fatalf("owner %v list %v", o, listOf(s, "F#a1"))
		}
		// A move leaves it too.
		mustAdd(t, h, "o2", "Two")
		doObj(t, h, ownerReq("move", "o2", map[string]any{"after": "top"}))
		if ownerOf(s, "o1") == nil {
			t.Fatal("move dropped the owner")
		}
	})

	t.Run("an owner-only edit keeps the text and a text-only edit keeps the owner (265:G10)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		mustAdd(t, h, "o1", "Ship")
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": ada}))
		if listOf(s, "F#a1")[0].Text != "Ship" {
			t.Fatal("text changed by an owner edit")
		}
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"text": "Ship now"}))
		if o := ownerOf(s, "o1"); o == nil || o.Handle != "ada" {
			t.Fatalf("owner lost %v", o)
		}
		// An edit that names nothing is refused.
		if st, _ := doObj(t, h, ownerReq("edit", "o1", nil)); st != 400 {
			t.Fatalf("empty edit %d", st)
		}
	})

	t.Run("text and owner save as one change, so the text never lacks an unsaved owner (265:G11, 265:G8)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		mustAdd(t, h, "o1", "Ship")
		writes := 0
		s.beforeGuarded = func() { writes++ }
		doObj(t, h, ownerReq("edit", "o1", map[string]any{"text": "Ship fast", "objectiveOwner": core}))
		if writes != 1 {
			t.Fatalf("writes %d", writes)
		}
		got := listOf(s, "F#a1")[0]
		if got.Text != "Ship fast" || got.Owner == nil || got.Owner.Kind != "team" {
			t.Fatalf("%v", got)
		}
	})

	t.Run("an owner is saved only for a goal editor (265:G8)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "WRITE"}
		s := seeded()
		h := syncHandler(t, g, s)
		before := snapshot(s)
		if st, _ := doObj(t, h, ownerReq("add", "o1", map[string]any{"text": "x", "objectiveOwner": ada})); st != 403 {
			t.Fatalf("status %d", st)
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("saved")
		}
	})

	t.Run("a malformed owner is refused as a bad request, never not found, and the list stays (265:G12)", func(t *testing.T) {
		h, s, _ := editorHandler(t)
		mustAdd(t, h, "o1", "Ship")
		before := snapshot(s)
		bad := []any{
			map[string]any{"kind": "robot", "id": 1, "handle": "ada"},
			map[string]any{"kind": "person", "id": 0, "handle": "ada"},
			map[string]any{"kind": "person", "id": -3, "handle": "ada"},
			map[string]any{"kind": "person", "handle": "ada"},
			map[string]any{"kind": "person", "id": 1, "handle": ""},
			map[string]any{"kind": "person", "id": 1, "handle": "<b>x</b>"},
			map[string]any{"kind": "person", "id": 1, "handle": "acme/core"},
			map[string]any{"kind": "team", "id": 1, "handle": "ada"},
			map[string]any{"kind": "person", "id": 1, "handle": strings.Repeat("a", 40)},
			map[string]any{"kind": "team", "id": 1, "handle": "acme/" + strings.Repeat("a", 140)},
			"ada", 5, []any{},
		}
		for _, o := range bad {
			st, body := doObj(t, h, ownerReq("edit", "o1", map[string]any{"objectiveOwner": o}))
			if st != 400 || st == 404 || body["error"] == "unknown-objective" {
				t.Fatalf("%v: %d %v", o, st, body)
			}
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("list changed")
		}
	})

	t.Run("saving an owner sends no write to GitHub and no read beyond the role check (265:G13)", func(t *testing.T) {
		h, _, g := editorHandler(t)
		doObj(t, h, ownerReq("add", "o1", map[string]any{"text": "Ship", "objectiveOwner": core}))
		if len(g.queries) != 1 {
			t.Fatalf("GitHub calls %d: %v", len(g.queries), g.queries)
		}
		for i, q := range g.queries {
			if !strings.HasPrefix(q, "query ") || strings.Contains(q, "mutation") || strings.Contains(strings.ToLower(q), "team") || g.methods[i] != "POST" {
				t.Fatalf("call %q", q)
			}
		}
	})

	t.Run("the sync answer carries each objective's owner (265:G2)", func(t *testing.T) {
		h, _, _ := editorHandler(t)
		doObj(t, h, ownerReq("add", "o1", map[string]any{"text": "Ship", "objectiveOwner": ada}))
		_, body := doObj(t, h, ownerReq("edit", "o1", map[string]any{"text": "Ship!"}))
		items := body["objectives"].([]any)
		if o := items[0].(map[string]any)["owner"].(map[string]any); o["handle"] != "ada" {
			t.Fatalf("%v", items)
		}
	})
}

// 265:G10, 265:G9: for any list, an edit changes only what it names.
func TestApplyEditProperties(t *testing.T) {
	t.Run("an edit changes only what it names and never touches another entry (265:G10, 265:G9)", func(t *testing.T) {
		prop := func(n uint8, pick uint8, hasText, hasOwner bool, ownerID int64) bool {
			list := []Objective{}
			for i := 0; i < int(n%6)+1; i++ {
				list = append(list, Objective{ID: fmt.Sprintf("i%d", i), Text: fmt.Sprintf("t%d", i), Owner: &Owner{Kind: "person", ID: int64(i + 1), Handle: "p"}})
			}
			orig := append([]Objective{}, list...)
			id := list[int(pick)%len(list)].ID
			c := objectiveChange{Kind: "edit", ID: id, Text: "new", HasText: hasText, HasOwner: hasOwner}
			if hasOwner && ownerID%3 != 0 {
				c.Owner = &Owner{Kind: "team", ID: ownerID, Handle: "a/b"}
			}
			out, _, err := applyObjective(list, c, 10)
			if err != nil || !reflect.DeepEqual(list, orig) || len(out) != len(list) {
				return false
			}
			for i := range out {
				if out[i].ID != id {
					if !reflect.DeepEqual(out[i], list[i]) {
						return false
					}
					continue
				}
				if !hasText && out[i].Text != list[i].Text {
					return false
				}
				if hasText && out[i].Text != "new" {
					return false
				}
				if !hasOwner && !reflect.DeepEqual(out[i].Owner, list[i].Owner) {
					return false
				}
				if hasOwner && !reflect.DeepEqual(out[i].Owner, c.Owner) {
					return false
				}
			}
			return true
		}
		if err := quick.Check(prop, nil); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("an owner passes the shape check only when kind, number and handle are well formed (265:G12)", func(t *testing.T) {
		prop := func(kind string, id int64, handle string) bool {
			got := validOwner(&Owner{Kind: kind, ID: id, Handle: handle})
			if got && (id <= 0 || len(handle) > maxHandle || (kind != "person" && kind != "team") || strings.ContainsAny(handle, "<>\" \n")) {
				return false
			}
			return true
		}
		if err := quick.Check(prop, &quick.Config{MaxCount: 2000}); err != nil {
			t.Fatal(err)
		}
		if !validOwner(&Owner{Kind: "person", ID: 1, Handle: "ada-l"}) || !validOwner(&Owner{Kind: "team", ID: 1, Handle: "acme/core.team"}) {
			t.Fatal("well formed owners refused")
		}
	})
}
