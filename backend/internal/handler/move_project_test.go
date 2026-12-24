package handler

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"math/rand"
	"reflect"
	"strings"
	"testing"
	"testing/quick"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #149, story #151: a move in a repository with a linked project writes the issue's
// iteration to the sync source (D1-D5).

// projectStore is the seeded partition plus a Raiden sprint made before the project was linked.
func projectStore() *memStore {
	s := seeded()
	s.parts["repo#7"]["sprint#raiden:1"] = store.Item{SK: "sprint#raiden:1", Attrs: map[string]string{"name": "Old", "start": "2026-10-01", "end": "2026-10-14"}}
	// A sprint of another field of the project: not a sprint of the sync source.
	s.parts["repo#7"]["sprint#G#g1"] = store.Item{SK: "sprint#G#g1", Attrs: map[string]string{"origin": "github", "field": "G", "iteration": "g1"}}
	return s
}

func ops(g *graphGitHub) []string {
	out := []string{}
	for _, w := range g.writes {
		out = append(out, w["op"].(string))
	}
	return out
}

func TestMoveIntoProjectSprint(t *testing.T) {
	t.Run("sets the iteration of an item already in the project and saves no assignment (149:G1, 149:G2, 149:G11)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_1": {"P": "IT_1", "Q": "IT_Q"}}
		s := projectStore()
		before := snapshot(s)
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a2"))))
		if res.StatusCode != 200 {
			t.Fatalf("status %d %s", res.StatusCode, res.Body)
		}
		if !reflect.DeepEqual(ops(g), []string{"SetIteration"}) {
			t.Fatalf("writes %v", ops(g))
		}
		w := g.writes[0]
		if w["project"] != "P" || w["item"] != "IT_1" || w["field"] != "F" || w["iteration"] != "a2" {
			t.Fatalf("write %v", w)
		}
		if !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatal("Raiden's records changed")
		}
		var body map[string]any
		_ = json.Unmarshal([]byte(res.Body), &body)
		if body["github"] != "F#a2" {
			t.Fatalf("answer %v", body)
		}
	})
	t.Run("adds an issue that is not yet an item, then sets its iteration (149:G1)", func(t *testing.T) {
		g := moveGitHub("MAINTAIN")
		s := projectStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_2", sp("F#a1"))))
		if res.StatusCode != 200 || !reflect.DeepEqual(ops(g), []string{"AddItem", "SetIteration"}) {
			t.Fatalf("status %d writes %v", res.StatusCode, ops(g))
		}
		if g.writes[0]["project"] != "P" || g.writes[0]["content"] != "I_2" || g.value["IT_I_2"] != "a1" {
			t.Fatalf("writes %v value %v", g.writes, g.value)
		}
	})
}

func TestMoveIntoNoSprintWithProject(t *testing.T) {
	t.Run("clears the iteration, keeps the item and records the no-sprint mark (149:G3, 149:G1, 373:G21)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_1": {"P": "IT_1"}}
		g.value = map[string]string{"IT_1": "a1"}
		s := projectStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", nil)))
		if res.StatusCode != 200 || !reflect.DeepEqual(ops(g), []string{"ClearIteration"}) {
			t.Fatalf("status %d writes %v", res.StatusCode, ops(g))
		}
		if g.items["I_1"]["P"] != "IT_1" || g.writes[0]["field"] != "F" || g.writes[0]["project"] != "P" {
			t.Fatalf("item %v write %v", g.items, g.writes[0])
		}
		if it, ok := assignmentOf(s, "I_1"); !ok || it.Attrs["none"] != "true" {
			t.Fatalf("record %v", it)
		}
	})
	t.Run("never adds an issue that is not an item (149:G3, 373:G21)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		s := projectStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_2", nil)))
		if res.StatusCode != 200 || len(g.writes) != 0 {
			t.Fatalf("status %d writes %v", res.StatusCode, ops(g))
		}
	})
}

func TestMoveIntoRaidenSprintWithProject(t *testing.T) {
	t.Run("clears the iteration first, then saves the assignment (149:G12)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_1": {"P": "IT_1"}}
		g.value = map[string]string{"IT_1": "a1"}
		s := projectStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", sp("raiden:1"))))
		if res.StatusCode != 200 || !reflect.DeepEqual(ops(g), []string{"ClearIteration"}) {
			t.Fatalf("status %d writes %v", res.StatusCode, ops(g))
		}
		if _, set := g.value["IT_1"]; set {
			t.Fatal("iteration not cleared")
		}
		if it, _ := assignmentOf(s, "I_1"); it.Attrs["sprint"] != "raiden:1" {
			t.Fatalf("record %v", it)
		}
	})
	t.Run("a store failure after the clear is reported (149:G13)", func(t *testing.T) {
		g := moveGitHub("ADMIN")
		g.items = map[string]map[string]string{"I_1": {"P": "IT_1"}}
		s := projectStore()
		s.failPut = true
		res, a := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", sp("raiden:1"))))
		if res.StatusCode != 503 || a.Error != "store-unavailable" {
			t.Fatalf("status %d error %q", res.StatusCode, a.Error)
		}
	})
}

func TestMoveRefusedByGitHub(t *testing.T) {
	t.Run("a refused write gives one fixed cause and never GitHub's text (149:G13, 149:G14)", func(t *testing.T) {
		for _, target := range []*string{sp("F#a1"), nil, sp("raiden:1")} {
			g := moveGitHub("ADMIN")
			g.items = map[string]map[string]string{"I_1": {"P": "IT_1"}}
			g.refuseWrite = true
			s := projectStore()
			before := snapshot(s)
			res, a := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", target)))
			if res.StatusCode != 403 || a.Error != "project-write-refused" || strings.Contains(res.Body, "SECRET-DETAIL") {
				t.Fatalf("status %d body %s", res.StatusCode, res.Body)
			}
			if !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatal("Raiden saved a refused move")
			}
		}
	})
}

func TestMoveRefusesBeforeAnyWrite(t *testing.T) {
	t.Run("a foreign or unseen issue is refused before any GitHub write (149:G4, 373:G14, 373:G23)", func(t *testing.T) {
		for _, issue := range []string{"I_9", "I_404"} {
			g := moveGitHub("ADMIN")
			res, _ := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, moveBody(issue, sp("F#a1"))))
			if res.StatusCode != 409 || len(g.writes) != 0 {
				t.Fatalf("%s: status %d writes %v", issue, res.StatusCode, ops(g))
			}
		}
	})
	t.Run("a sprint of another field, or no sprint of the repository, is refused before any write (149:G5, 373:G23)", func(t *testing.T) {
		for _, sprint := range []string{"G#g1", "F#zz", "milestone#M_1"} {
			g := moveGitHub("ADMIN")
			res, a := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, moveBody("I_1", sp(sprint))))
			if res.StatusCode != 409 || a.Error != "unknown-sprint" || len(g.writes) != 0 {
				t.Fatalf("%s: status %d writes %v", sprint, res.StatusCode, ops(g))
			}
		}
	})
	t.Run("a caller below maintain makes no write (149:G7, 373:G23)", func(t *testing.T) {
		for _, role := range []string{"WRITE", "TRIAGE", "READ", ""} {
			g := moveGitHub(role)
			res, _ := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a1"))))
			if res.StatusCode != 403 || len(g.writes) != 0 {
				t.Fatalf("%q: status %d writes %v", role, res.StatusCode, ops(g))
			}
		}
	})
	t.Run("an unknown origin or no token is refused before records or GitHub (149:G22)", func(t *testing.T) {
		for _, c := range [][2]string{{"", secretToken}, {"https://evil.example", secretToken}, {webOrigin, ""}} {
			g := moveGitHub("ADMIN")
			s := projectStore()
			s.calls = 0
			res, _ := runSync(t, syncHandler(t, g, s), moveReq(c[0], c[1], moveBody("I_1", sp("F#a1"))))
			if res.StatusCode < 400 || s.calls != 0 || len(g.queries) != 0 {
				t.Fatalf("%v: status %d store %d GitHub %d", c, res.StatusCode, s.calls, len(g.queries))
			}
		}
	})
}

func TestMoveWritesAsTheLead(t *testing.T) {
	t.Run("every write uses the lead's token, which is never stored, logged or returned (149:G6)", func(t *testing.T) {
		var logs bytes.Buffer
		prev := slog.Default()
		slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
		t.Cleanup(func() { slog.SetDefault(prev) })
		g := moveGitHub("ADMIN")
		s := projectStore()
		res, _ := runSync(t, syncHandler(t, g, s), moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a1"))))
		if res.StatusCode != 200 || len(g.writes) == 0 {
			t.Fatalf("status %d", res.StatusCode)
		}
		for _, a := range g.auths {
			if a != "Bearer "+secretToken {
				t.Fatalf("auth %q", a)
			}
		}
		stored, _ := json.Marshal(s.parts)
		for name, text := range map[string]string{"response": res.Body, "logs": logs.String(), "store": string(stored)} {
			if strings.Contains(text, secretToken) {
				t.Fatalf("token found in %s", name)
			}
		}
	})
}

// A property over any request the page may send: extra fields naming a project, field, item or
// iteration change nothing, and every write is one of the three forms on the sync source.
func TestMoveWriteScopeProperty(t *testing.T) {
	t.Run("whatever the page sends, writes are add, set or clear on the recorded project and field (149:G1, 149:G2, 149:G3, 373:G22)", func(t *testing.T) {
		targets := []any{nil, "F#a1", "F#a2", "raiden:1", "G#g1", "F#zz"}
		prop := func(pick uint8, extra string, member bool, other bool) bool {
			g := moveGitHub("ADMIN")
			g.items = map[string]map[string]string{}
			if member {
				g.items["I_1"] = map[string]string{"P": "IT_1"}
			}
			if other {
				if g.items["I_1"] == nil {
					g.items["I_1"] = map[string]string{}
				}
				g.items["I_1"]["Q"] = "IT_Q"
			}
			target := targets[int(pick)%len(targets)]
			b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "issue": "I_1", "sprint": target,
				"project": "Q" + extra, "field": "G" + extra, "item": "IT_Q", "iteration": extra})
			res, _ := runSync(t, syncHandler(t, g, projectStore()), moveReq(webOrigin, secretToken, string(b)))
			for _, w := range g.writes {
				switch w["op"] {
				case "AddItem":
					if w["project"] != "P" || w["content"] != "I_1" || target == nil {
						return false
					}
				case "SetIteration", "ClearIteration":
					if w["project"] != "P" || w["field"] != "F" || (w["item"] != "IT_1" && w["item"] != "IT_I_1") {
						return false
					}
				default:
					return false
				}
			}
			if res.StatusCode != 200 && len(g.writes) != 0 {
				return false
			}
			return true
		}
		if err := quick.Check(prop, &quick.Config{MaxCount: 60, Rand: rand.New(rand.NewSource(149))}); err != nil {
			t.Fatal(err)
		}
	})
}
