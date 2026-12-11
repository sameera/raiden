package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"reflect"
	"strconv"
	"strings"
	"sync"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Story #266 of epic #263: ranked objectives per sprint, saved as one ordered list with guarded
// saves, and the repository's objective limit.

func objReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/objective"
	return r
}

func limitReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/limit"
	return r
}

func objBody(sprint, change, id, text string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "sprint": sprint, "change": change, "id": id, "text": text})
	return string(b)
}

func limitBody(limit any) string {
	b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "limit": limit})
	return string(b)
}

type objAnswer struct {
	Sprint     string      `json:"sprint"`
	Objectives []objective `json:"objectives"`
	Limit      int         `json:"limit"`
	Error      string      `json:"error"`
}

func runObj(t *testing.T, h *Handler, r events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, objAnswer) {
	t.Helper()
	res, err := h.Handle(t.Context(), r)
	if err != nil {
		t.Fatal(err)
	}
	var a objAnswer
	_ = json.Unmarshal([]byte(res.Body), &a)
	return res, a
}

// saved reads the objective list the store holds for one sprint of repository 7.
func saved(s *memStore, sprint string) []objective {
	it, ok := s.parts["repo#7"][objectivesPrefix+sprintPrefix+sprint]
	if !ok {
		return nil
	}
	var list []objective
	_ = json.Unmarshal([]byte(it.Attrs["list"]), &list)
	return list
}

func texts(list []objective) []string {
	out := []string{}
	for _, o := range list {
		out = append(out, o.Text)
	}
	return out
}

func editor() *graphGitHub { return &graphGitHub{databaseID: 7, permission: "MAINTAIN"} }

func add(t *testing.T, h *Handler, sprint, id, text string) objAnswer {
	t.Helper()
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody(sprint, "add", id, text)))
	if res.StatusCode != 200 {
		t.Fatalf("add %q: status %d body %s", text, res.StatusCode, res.Body)
	}
	return a
}

// (263:G1) The server saves an objective change only after GitHub, asked with the caller's own
// token, reports the maintain or admin role.
func TestObjectiveNeedsGoalEditorRole_263G1(t *testing.T) {
	cases := []struct {
		name string
		g    *graphGitHub
		want int
	}{
		{"admin", &graphGitHub{databaseID: 7, permission: "ADMIN"}, 200},
		{"maintain", &graphGitHub{databaseID: 7, permission: "MAINTAIN"}, 200},
		{"write", &graphGitHub{databaseID: 7, permission: "WRITE"}, 403},
		{"triage", &graphGitHub{databaseID: 7, permission: "TRIAGE"}, 403},
		{"read", &graphGitHub{databaseID: 7, permission: "READ"}, 403},
		{"no role", &graphGitHub{databaseID: 7}, 403},
		{"cannot read", &graphGitHub{missingRepo: true}, 403},
		{"rejected token", &graphGitHub{reject: true}, 401},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := seeded()
			before := snapshot(s)
			s.calls = 0
			res, _ := runObj(t, syncHandler(t, c.g, s), objReq(webOrigin, secretToken, objBody("F#a1", "add", "o1", "Ship it")))
			if res.StatusCode != c.want {
				t.Fatalf("status %d, want %d", res.StatusCode, c.want)
			}
			if c.want != 200 && (s.calls != 0 || !reflect.DeepEqual(before, snapshot(s))) {
				t.Fatalf("store touched by a refused caller: %d calls", s.calls)
			}
			if len(c.g.auths) == 0 || c.g.auths[0] != "Bearer "+secretToken {
				t.Fatalf("GitHub was not asked with the caller's token: %v", c.g.auths)
			}
		})
	}
}

// (263:G3, 263:G34) An objective change or a limit change with an unknown or missing origin, or no
// token, is refused before any record is read or GitHub is called.
func TestObjectiveAndLimitRefuseBeforeReading_263G3_263G34(t *testing.T) {
	routes := map[string]func(origin, token string) events.APIGatewayV2HTTPRequest{
		"objective": func(o, tok string) events.APIGatewayV2HTTPRequest {
			return objReq(o, tok, objBody("F#a1", "add", "o1", "Ship it"))
		},
		"limit": func(o, tok string) events.APIGatewayV2HTTPRequest { return limitReq(o, tok, limitBody(5)) },
	}
	cases := []struct {
		name, origin, token string
		want                int
	}{
		{"no origin", "", secretToken, 403},
		{"other origin", "https://evil.example", secretToken, 403},
		{"no token", webOrigin, "", 401},
	}
	for route, build := range routes {
		for _, c := range cases {
			t.Run(route+" "+c.name, func(t *testing.T) {
				g := &graphGitHub{databaseID: 7, permission: "ADMIN"}
				s := seeded()
				s.calls = 0
				res, _ := runObj(t, syncHandler(t, g, s), build(c.origin, c.token))
				if res.StatusCode != c.want {
					t.Fatalf("status %d, want %d", res.StatusCode, c.want)
				}
				if s.calls != 0 || len(g.queries) != 0 {
					t.Fatalf("store calls %d, GitHub calls %d; want none", s.calls, len(g.queries))
				}
			})
		}
	}
}

func TestObjectiveRoutesAreOffWithoutConfigAndAnswerPreflight(t *testing.T) {
	for _, r := range []events.APIGatewayV2HTTPRequest{objReq(webOrigin, secretToken, "{}"), limitReq(webOrigin, secretToken, "{}")} {
		if res, _ := runObj(t, &Handler{DB: fakeDB{}}, r); res.StatusCode != 404 {
			t.Fatalf("%s: status %d, want 404", r.RawPath, res.StatusCode)
		}
		pre := r
		pre.RequestContext.HTTP.Method = "OPTIONS"
		res, _ := runObj(t, syncHandler(t, &graphGitHub{}, newMemStore()), pre)
		if res.StatusCode != 204 || res.Headers["access-control-allow-origin"] != webOrigin {
			t.Fatalf("%s preflight %d %v", r.RawPath, res.StatusCode, res.Headers)
		}
	}
}

// (263:G4) An objective change or a limit change writes nothing to GitHub, uses only the caller's
// token, and never stores, logs or returns the token.
func TestObjectiveAndLimitNeverWriteToGitHub_263G4(t *testing.T) {
	var logs bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	g := editor()
	s := seeded()
	h := syncHandler(t, g, s)
	res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "o1", "Ship it")))
	res2, _ := runObj(t, h, limitReq(webOrigin, secretToken, limitBody(7)))
	if res.StatusCode != 200 || res2.StatusCode != 200 {
		t.Fatalf("statuses %d %d", res.StatusCode, res2.StatusCode)
	}
	if len(g.queries) == 0 {
		t.Fatal("GitHub was not asked for the caller's role")
	}
	for i, q := range g.queries {
		if !strings.HasPrefix(q, "query ") || strings.Contains(q, "mutation") || g.methods[i] != "POST" || g.paths[i] != "/graphql" || g.auths[i] != "Bearer "+secretToken {
			t.Fatalf("call %d: %s %s %q %q", i, g.methods[i], g.paths[i], g.auths[i], q)
		}
	}
	stored, _ := json.Marshal(s.parts)
	for name, text := range map[string]string{"response": res.Body + res2.Body, "logs": logs.String(), "store": string(stored)} {
		if strings.Contains(text, secretToken) {
			t.Fatalf("token found in %s", name)
		}
	}
}

// (263:G5) An objective change alters only that sprint's objectives: not the goal, a sprint or
// milestone record, another sprint's objectives or the limit.
func TestObjectiveChangeTouchesOneRecord_263G5(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a2", "x1", "Other sprint")
	before := snapshot(s)
	add(t, h, "F#a1", "o1", "Ship it")
	after := snapshot(s)
	delete(after["repo#7"], objectivesPrefix+sprintPrefix+"F#a1")
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("other records changed:\n%v\n%v", before, after)
	}
	if goal, _ := goalOf(s, "F#a2"); goal != "Other goal" {
		t.Fatalf("goal %q", goal)
	}
}

// (263:G7, 263:G12) A sync never creates, changes or deletes objectives or the limit, and the sync
// answer carries them in rank order, after a reload, with the limit.
func TestSyncCarriesAndKeepsObjectives_263G7_263G12(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	sprint := "F_first#a1"
	for i, text := range []string{"First", "Second", "Third"} {
		a, _ := runObj(t, h, objReq(webOrigin, secretToken, `{"owner":"acme","name":"widgets","sprint":"`+sprint+`","change":"add","id":"o`+strconv.Itoa(i)+`","text":"`+text+`"}`))
		if a.StatusCode != 200 {
			t.Fatalf("add %d: %s", i, a.Body)
		}
	}
	runObj(t, h, limitReq(webOrigin, secretToken, limitBody(9)))
	before := snapshot(s)
	g.projects[2].Fields[1].Completed = nil // the sprint goes away from GitHub
	res, _ := h.Handle(t.Context(), syncReq(extOrigin, "another_token", widgets))
	var a struct {
		Objectives []struct {
			Sprint string      `json:"sprint"`
			Items  []objective `json:"items"`
		} `json:"objectives"`
		Limit int `json:"objectiveLimit"`
	}
	if err := json.Unmarshal([]byte(res.Body), &a); err != nil {
		t.Fatal(err)
	}
	after := snapshot(s)
	if !reflect.DeepEqual(before["repo#7"][objectivesPrefix+sprintPrefix+sprint], after["repo#7"][objectivesPrefix+sprintPrefix+sprint]) ||
		!reflect.DeepEqual(before["repo#7"][limitKey], after["repo#7"][limitKey]) {
		t.Fatal("the sync changed an objective list or the limit")
	}
	if len(a.Objectives) != 1 || a.Objectives[0].Sprint != sprint || !reflect.DeepEqual(texts(a.Objectives[0].Items), []string{"First", "Second", "Third"}) || a.Limit != 9 {
		t.Fatalf("answer %+v", a)
	}
}

// (263:G8) The server refuses an unknown sprint, empty, over-long or multi-line text and an add past
// the limit, and answers none of these with a not-found.
func TestObjectiveRefusals_263G8(t *testing.T) {
	bad := []struct {
		name, body string
	}{
		{"unknown sprint", objBody("F#zz", "add", "o1", "x")},
		{"empty sprint", objBody("", "add", "o1", "x")},
		{"empty text", objBody("F#a1", "add", "o1", "   ")},
		{"long text", objBody("F#a1", "add", "o1", strings.Repeat("a", 201))},
		{"long multibyte text", objBody("F#a1", "add", "o1", strings.Repeat("é", 201))},
		{"line break", objBody("F#a1", "add", "o1", "two\nlines")},
		{"bad id", objBody("F#a1", "add", "", "x")},
		{"id with a space", objBody("F#a1", "add", "a b", "x")},
		{"unknown change", objBody("F#a1", "shuffle", "o1", "x")},
		{"empty text change", objBody("F#a1", "text", "o1", "")},
	}
	for _, c := range bad {
		t.Run(c.name, func(t *testing.T) {
			s := seeded()
			h := syncHandler(t, editor(), s)
			add(t, h, "F#a1", "o1", "Exists")
			before := snapshot(s)
			res, _ := runObj(t, h, objReq(webOrigin, secretToken, c.body))
			if res.StatusCode != 400 && res.StatusCode != 409 {
				t.Fatalf("status %d", res.StatusCode)
			}
			if !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatal("store changed")
			}
		})
	}
	s := seeded()
	h := syncHandler(t, editor(), s)
	for i := 0; i < 3; i++ {
		add(t, h, "F#a1", fmt.Sprintf("o%d", i), "Objective")
	}
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "o9", "Fourth")))
	if res.StatusCode != 409 || a.Error != "objective-limit" || len(saved(s, "F#a1")) != 3 {
		t.Fatalf("add past the limit: %d %q, %d saved", res.StatusCode, a.Error, len(saved(s, "F#a1")))
	}
	if res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#zz", "add", "o1", "x"))); res.StatusCode != 409 || a.Error != "unknown-sprint" {
		t.Fatalf("unknown sprint %d %q", res.StatusCode, a.Error)
	}
	full := strings.Repeat("é", 200)
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a2", "add", "z1", full))); res.StatusCode != 200 {
		t.Fatalf("200 characters refused: %d", res.StatusCode)
	}
}

// (263:G9) A refused change, or one that fails in the store, leaves the saved objectives as they were.
func TestFailedObjectiveChangeLeavesList_263G9(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "One")
	add(t, h, "F#a1", "o2", "Two")
	before := snapshot(s)
	s.failPut = true
	for _, change := range []string{objBody("F#a1", "remove", "o1", ""), objBody("F#a1", "text", "o2", "Changed"), objBody("F#a1", "add", "o3", "Three")} {
		if res, _ := runObj(t, h, objReq(webOrigin, secretToken, change)); res.StatusCode != 503 {
			t.Fatalf("status %d, want 503", res.StatusCode)
		}
	}
	s.failPut = false
	s.fail = true
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "remove", "o1", ""))); res.StatusCode != 503 {
		t.Fatalf("read failure: status %d", res.StatusCode)
	}
	s.fail = false
	if !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatal("a failed change altered the saved objectives")
	}
}

// (263:G10) Two goal editors saving to one sprint at the same moment keep both changes, unless one
// targets an objective the other removed.
func TestConcurrentObjectiveChangesBothKept_263G10(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "One")
	// A teammate's add lands between this request's read and its guarded save.
	var once sync.Once
	s.afterQuery = func(pk string) {
		once.Do(func() {
			list := append(saved(s, "F#a1"), objective{ID: "mate", Text: "Teammate"})
			raw, _ := json.Marshal(list)
			s.parts[pk][objectivesPrefix+sprintPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + sprintPrefix + "F#a1", Attrs: map[string]string{"list": string(raw), "rev": "2"}}
		})
	}
	add(t, h, "F#a1", "mine", "Mine")
	s.afterQuery = nil
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"One", "Teammate", "Mine"}) {
		t.Fatalf("saved %v, want both adds kept", got)
	}
	// A text change aimed at an objective the teammate removed fails and changes nothing.
	s.afterQuery = func(pk string) {
		s.afterQuery = nil
		raw, _ := json.Marshal([]objective{{ID: "o1", Text: "One"}})
		s.parts[pk][objectivesPrefix+sprintPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + sprintPrefix + "F#a1", Attrs: map[string]string{"list": string(raw), "rev": "9"}}
	}
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "text", "mine", "Edited")))
	if res.StatusCode != 409 || a.Error != "unknown-objective" {
		t.Fatalf("text change of a removed objective: %d %q", res.StatusCode, a.Error)
	}
}

// (263:G10) A write that keeps losing the race is refused with a conflict after a few tries.
func TestObjectiveRetriesThenRefuses_263G10(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	n := 0
	s.afterQuery = func(pk string) {
		n++
		raw, _ := json.Marshal([]objective{{ID: "x" + strconv.Itoa(n), Text: "Racer"}})
		s.parts[pk][objectivesPrefix+sprintPrefix+"F#a1"] = store.Item{SK: objectivesPrefix + sprintPrefix + "F#a1", Attrs: map[string]string{"list": string(raw), "rev": strconv.Itoa(n)}}
	}
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "mine", "Mine")))
	s.afterQuery = nil
	if res.StatusCode != 409 || a.Error != "objectives-busy" || n < 2 || n > 10 {
		t.Fatalf("status %d error %q after %d reads", res.StatusCode, a.Error, n)
	}
}

// (263:G11) An add sent twice leaves one objective.
func TestAddSentTwiceLeavesOne_263G11(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "Ship it")
	a := add(t, h, "F#a1", "o1", "Ship it")
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"Ship it"}) || len(a.Objectives) != 1 {
		t.Fatalf("saved %v, answered %v", got, a.Objectives)
	}
	// The repeat counts nothing against the limit either.
	runObj(t, h, limitReq(webOrigin, secretToken, limitBody(1)))
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "o1", "Ship it"))); res.StatusCode != 200 {
		t.Fatalf("repeat at the limit: %d", res.StatusCode)
	}
}

// (263:G13) An add saves the text as the lowest-ranked objective.
func TestAddSavesLowestRank_263G13(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "First")
	add(t, h, "F#a1", "o2", "Second")
	a := add(t, h, "F#a1", "o3", "  Third  ")
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"First", "Second", "Third"}) || !reflect.DeepEqual(texts(a.Objectives), got) {
		t.Fatalf("saved %v answered %v", got, texts(a.Objectives))
	}
}

// (263:G14) Removing an objective moves each objective below it up one rank, in one save.
func TestRemoveClosesGap_263G14(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "One")
	add(t, h, "F#a1", "o2", "Two")
	add(t, h, "F#a1", "o3", "Three")
	writes := s.calls
	res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "remove", "o1", "")))
	if res.StatusCode != 200 || !reflect.DeepEqual(texts(saved(s, "F#a1")), []string{"Two", "Three"}) || len(a.Objectives) != 2 {
		t.Fatalf("remove: %d %v", res.StatusCode, texts(saved(s, "F#a1")))
	}
	if s.calls-writes > 3 {
		t.Fatalf("remove used %d store calls; want one read of the partition and one guarded save", s.calls-writes)
	}
	// A remove of an objective that is already gone succeeds.
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "remove", "o1", ""))); res.StatusCode != 200 {
		t.Fatalf("repeat remove: %d", res.StatusCode)
	}
	// Changing the text of one objective keeps its rank.
	runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "text", "o3", "Third")))
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"Two", "Third"}) {
		t.Fatalf("saved %v", got)
	}
}

// (263:G14, 263:G11) Property: for any list, removing the objective at any rank keeps every other
// objective in its order, and adding an identity already in the list changes nothing.
func TestApplyObjectiveProperties_263G14_263G11(t *testing.T) {
	build := func(n uint8) []objective {
		list := []objective{}
		for i := 0; i < int(n%8); i++ {
			list = append(list, objective{ID: "o" + strconv.Itoa(i), Text: "t" + strconv.Itoa(i)})
		}
		return list
	}
	removeKeepsOrder := func(n, at uint8) bool {
		list := build(n)
		if len(list) == 0 {
			return true
		}
		i := int(at) % len(list)
		out, err := applyObjective(list, objectiveChange{Kind: "remove", ID: list[i].ID}, 50)
		want := append(append([]objective{}, list[:i]...), list[i+1:]...)
		return err == nil && reflect.DeepEqual(out, want)
	}
	if err := quick.Check(removeKeepsOrder, nil); err != nil {
		t.Fatal(err)
	}
	addTwice := func(n uint8, text string) bool {
		list := build(n)
		once, err := applyObjective(list, objectiveChange{Kind: "add", ID: "fresh", Text: "x" + text}, 50)
		if err != nil {
			return false
		}
		twice, err := applyObjective(once, objectiveChange{Kind: "add", ID: "fresh", Text: "x" + text}, 50)
		return err == nil && reflect.DeepEqual(once, twice) && len(once) == len(list)+1 && once[len(once)-1].ID == "fresh"
	}
	if err := quick.Check(addTwice, nil); err != nil {
		t.Fatal(err)
	}
	never := func(n, limit uint8) bool {
		l := int(limit%50) + 1
		list := build(n)
		out, err := applyObjective(list, objectiveChange{Kind: "add", ID: "fresh", Text: "x"}, l)
		if len(list) >= l {
			return err != nil && reflect.DeepEqual(out, list)
		}
		return err == nil && len(out) == len(list)+1
	}
	if err := quick.Check(never, nil); err != nil {
		t.Fatal(err)
	}
}

// (263:G33, 263:G34) A repository with no saved limit allows 3; a goal editor sets the limit from
// 1 to 50; the server refuses a limit below 1 or above 50; a non-editor cannot change it.
func TestObjectiveLimit_263G33_263G34(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	for i := 0; i < 3; i++ {
		add(t, h, "F#a1", fmt.Sprintf("o%d", i), "x")
	}
	if res, a := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "o4", "x"))); res.StatusCode != 409 || a.Error != "objective-limit" {
		t.Fatalf("fourth with no saved limit: %d %q", res.StatusCode, a.Error)
	}
	for _, bad := range []any{0, -1, 51, 1000, "5", 2.5, nil} {
		before := snapshot(s)
		if res, _ := runObj(t, h, limitReq(webOrigin, secretToken, limitBody(bad))); res.StatusCode != 400 || !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatalf("limit %v: status %d", bad, res.StatusCode)
		}
	}
	for _, good := range []int{1, 50, 4} {
		res, a := runObj(t, h, limitReq(webOrigin, secretToken, limitBody(good)))
		if res.StatusCode != 200 || a.Limit != good || s.parts["repo#7"][limitKey].Attrs["value"] != strconv.Itoa(good) {
			t.Fatalf("limit %d: status %d %s", good, res.StatusCode, res.Body)
		}
	}
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "o4", "x"))); res.StatusCode != 200 {
		t.Fatalf("fourth under a limit of 4: %d", res.StatusCode)
	}
	for _, role := range []string{"WRITE", "READ", "TRIAGE", ""} {
		s2 := seeded()
		before := snapshot(s2)
		s2.calls = 0
		res, _ := runObj(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: role}, s2), limitReq(webOrigin, secretToken, limitBody(9)))
		if res.StatusCode != 403 || s2.calls != 0 || !reflect.DeepEqual(before, snapshot(s2)) {
			t.Fatalf("role %q: status %d, %d store calls", role, res.StatusCode, s2.calls)
		}
	}
}

// (263:G33) Property: the server accepts exactly the limits from 1 to 50.
func TestLimitRangeProperty_263G33(t *testing.T) {
	h := syncHandler(t, editor(), seeded())
	prop := func(n int16) bool {
		res, _ := runObj(t, h, limitReq(webOrigin, secretToken, limitBody(int(n))))
		return (res.StatusCode == 200) == (n >= 1 && n <= 50)
	}
	if err := quick.Check(prop, &quick.Config{MaxCount: 200}); err != nil {
		t.Fatal(err)
	}
}

// (263:G35) Lowering the limit below a sprint's count keeps every saved objective.
func TestLoweringLimitKeepsObjectives_263G35(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	runObj(t, h, limitReq(webOrigin, secretToken, limitBody(5)))
	for i := 0; i < 4; i++ {
		add(t, h, "F#a1", fmt.Sprintf("o%d", i), fmt.Sprintf("t%d", i))
	}
	runObj(t, h, limitReq(webOrigin, secretToken, limitBody(2)))
	if got := texts(saved(s, "F#a1")); !reflect.DeepEqual(got, []string{"t0", "t1", "t2", "t3"}) {
		t.Fatalf("saved %v", got)
	}
	// Adds are refused until the count is below the limit; a text change and a remove still work.
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "add", "n", "x"))); res.StatusCode != 409 {
		t.Fatalf("add over a lowered limit: %d", res.StatusCode)
	}
	if res, _ := runObj(t, h, objReq(webOrigin, secretToken, objBody("F#a1", "text", "o3", "changed"))); res.StatusCode != 200 {
		t.Fatalf("text change over a lowered limit: %d", res.StatusCode)
	}
}

// (263:G28) The sprint goal keeps its rules: one line of at most 200 characters, deleted by empty
// text, the last save wins, and an unknown sprint is a conflict.
func TestGoalKeepsItsRules_263G28(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	for _, text := range []string{"First", "Second"} {
		if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", text))); res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
	}
	if text, _ := goalOf(s, "F#a1"); text != "Second" {
		t.Fatalf("goal %q", text)
	}
	if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", strings.Repeat("a", 201)))); res.StatusCode != 400 {
		t.Fatalf("long goal: %d", res.StatusCode)
	}
	if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", "two\nlines"))); res.StatusCode != 400 {
		t.Fatalf("two-line goal: %d", res.StatusCode)
	}
	if res, a := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#zz", "x"))); res.StatusCode != 409 || a.Error != "unknown-sprint" {
		t.Fatalf("unknown sprint: %d %q", res.StatusCode, a.Error)
	}
	runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", "")))
	if _, ok := goalOf(s, "F#a1"); ok {
		t.Fatal("an empty goal is still stored")
	}
}

// (263:G29, 263:G30) A goal saved before this epic shows as the sprint goal, with no objectives
// and the default limit, and the may-edit flag is still carried.
func TestOldGoalShowsUnchanged_263G29_263G30(t *testing.T) {
	g := &graphGitHub{databaseID: 7, permission: "MAINTAIN", projects: twoProjects()}
	s := newMemStore()
	h := syncHandler(t, g, s)
	runSync(t, h, syncReq(webOrigin, secretToken, widgets))
	s.parts["repo#7"]["goal#sprint#F_first#a1"] = store.Item{SK: "goal#sprint#F_first#a1", Attrs: map[string]string{"text": "Old goal"}}
	res, _ := h.Handle(t.Context(), syncReq(webOrigin, secretToken, widgets))
	var a struct {
		Goals      []struct{ Sprint, Text string } `json:"goals"`
		Objectives []any                           `json:"objectives"`
		Limit      int                             `json:"objectiveLimit"`
		MayEdit    bool                            `json:"mayEdit"`
	}
	_ = json.Unmarshal([]byte(res.Body), &a)
	if len(a.Goals) != 1 || a.Goals[0].Text != "Old goal" || len(a.Objectives) != 0 || a.Limit != 3 || !a.MayEdit {
		t.Fatalf("answer %+v", a)
	}
}

// (263:G6) Saving or clearing the sprint goal leaves the sprint's objectives and their order
// unchanged, whatever the goal text is.
func TestGoalSaveLeavesObjectives_263G6(t *testing.T) {
	s := seeded()
	h := syncHandler(t, editor(), s)
	add(t, h, "F#a1", "o1", "First")
	add(t, h, "F#a1", "o2", "Second")
	add(t, h, "F#a1", "o3", "Third")
	before := saved(s, "F#a1")
	rev := s.parts["repo#7"][objectivesPrefix+sprintPrefix+"F#a1"].Attrs["rev"]
	for _, text := range []string{"Ship it", "Ship it again", strings.Repeat("g", 200), "", "After clear", ""} {
		if res, _ := runSync(t, h, goalReq(webOrigin, secretToken, goalBody("F#a1", text))); res.StatusCode != 200 {
			t.Fatalf("goal %q: %d", text, res.StatusCode)
		}
		if got := saved(s, "F#a1"); !reflect.DeepEqual(got, before) {
			t.Fatalf("objectives changed after goal %q: %v", text, got)
		}
		if got := s.parts["repo#7"][objectivesPrefix+sprintPrefix+"F#a1"].Attrs["rev"]; got != rev {
			t.Fatalf("objective revision moved to %s after goal %q", got, text)
		}
	}
}
