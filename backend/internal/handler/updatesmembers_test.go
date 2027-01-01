package handler

import (
	"context"
	"math/rand"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"testing/quick"

	"github.com/aws/aws-lambda-go/events"
)

// Epic #393, story #402: on a public repository, only its members get saved updates.

// readerRepo is what GitHub tells an updates read about the repository. An empty role is null.
func (g *graphGitHub) readerRepo() map[string]any {
	repo := map[string]any{"databaseId": g.databaseID, "visibility": g.visibility, "viewerPermission": g.permission}
	switch g.visibility {
	case "":
		repo["visibility"] = "PRIVATE"
	case "NULL":
		repo["visibility"] = nil
	}
	if g.permission == "" {
		repo["viewerPermission"] = nil
	}
	return repo
}

func (g *graphGitHub) withReaderErrors(answer map[string]any) map[string]any {
	if len(g.readerErrors) > 0 {
		answer["errors"] = g.readerErrors
	}
	return answer
}

const (
	accessQuestion = `{"owner":"acme","name":"widgets","issues":[],"today":"` + today + `"}`
	notAMember     = `{"error":"not-a-member"}`
	unusable       = `{"error":"github-unavailable"}`
)

// TRIAGE_PLUS is GitHub's earlier name for MODERATE.
var memberRoles = []string{"TRIAGE", "TRIAGE_PLUS", "MODERATE", "WRITE", "MAINTAIN", "ADMIN"}

// updateReads is each request that the access rule answers.
func updateReads() map[string]events.APIGatewayV2HTTPRequest {
	return map[string]events.APIGatewayV2HTTPRequest{
		"sprint":   readUpdatesReq(webOrigin, secretToken, readBody(today, "I_1")),
		"question": readUpdatesReq(webOrigin, secretToken, accessQuestion),
		"history":  historyReq(webOrigin, secretToken, historyBody(1, today)),
	}
}

func membersRig(t *testing.T, visibility, role string) (*Handler, *memStore, *graphGitHub) {
	t.Helper()
	h, s, g := rig(t, kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"})
	for _, item := range s.parts[readPartition] {
		item.Attrs["savedAt"] = "2026-12-20T10:11:12Z"
	}
	g.visibility, g.permission = visibility, role
	return h, s, g
}

func answerOf(t *testing.T, h *Handler, r events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	t.Helper()
	res, err := h.Handle(context.Background(), r)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func holdsUpdate(text string) bool {
	return slices.ContainsFunc([]string{"SECRET", "2031-01-01", "ada", "10:11:12"}, func(s string) bool { return strings.Contains(text, s) })
}

// before is what each read answered before the rule was narrowed.
func before(t *testing.T) map[string]string {
	t.Helper()
	h, _, _ := membersRig(t, "PRIVATE", "ADMIN")
	out := map[string]string{}
	for name, r := range updateReads() {
		res := answerOf(t, h, r)
		if res.StatusCode != http.StatusOK || (name != "question" && !holdsUpdate(res.Body)) {
			t.Fatalf("%s: %d %s", name, res.StatusCode, res.Body)
		}
		out[name] = res.Body
	}
	return out
}

func TestPublicUpdatesNeedMembership(t *testing.T) {
	t.Run("the read role on a public repository gets no part of an update, and no store read (393:G1, 393:G8)", func(t *testing.T) {
		for name, r := range updateReads() {
			h, s, _ := membersRig(t, "PUBLIC", "READ")
			res := answerOf(t, h, r)
			if res.StatusCode != http.StatusForbidden || res.Body != notAMember || holdsUpdate(res.Body) || s.calls != 0 {
				t.Errorf("%s: %d %s, %d store calls", name, res.StatusCode, res.Body, s.calls)
			}
			if res.Headers["access-control-allow-origin"] != webOrigin {
				t.Errorf("%s: the page cannot read the refusal", name)
			}
		}
	})
	t.Run("every member role on a public repository gets the same answers as before (393:G2)", func(t *testing.T) {
		want := before(t)
		for _, role := range memberRoles {
			h, _, _ := membersRig(t, "PUBLIC", role)
			for name, r := range updateReads() {
				if res := answerOf(t, h, r); res.StatusCode != http.StatusOK || res.Body != want[name] {
					t.Errorf("%s %s: %d %s", role, name, res.StatusCode, res.Body)
				}
			}
		}
	})
	t.Run("a private or internal repository answers as before, whatever the role, also with none (393:G3)", func(t *testing.T) {
		want := before(t)
		noRole := []any{map[string]any{"type": "SERVICE_UNAVAILABLE", "path": []any{"repository", "viewerPermission"}}}
		for _, visibility := range []string{"PRIVATE", "INTERNAL"} {
			for _, role := range append([]string{"READ", "SOMETHING_NEW", ""}, memberRoles...) {
				h, _, g := membersRig(t, visibility, role)
				if role == "" {
					g.readerErrors = noRole
				}
				for name, r := range updateReads() {
					if res := answerOf(t, h, r); res.StatusCode != http.StatusOK || res.Body != want[name] {
						t.Errorf("%s %q %s: %d %s", visibility, role, name, res.StatusCode, res.Body)
					}
				}
			}
		}
	})
	t.Run("an unclear visibility or public role is a failure, not a refusal of the person (393:G4)", func(t *testing.T) {
		for _, c := range [][2]string{{"NULL", "ADMIN"}, {"NULL", "READ"}, {"SECRET_CLUB", "ADMIN"}, {"public", "READ"}, {"PUBLIC", ""}, {"PUBLIC", "SOMETHING_NEW"}, {"PUBLIC", "read"}} {
			for name, r := range updateReads() {
				h, s, _ := membersRig(t, c[0], c[1])
				if res := answerOf(t, h, r); res.StatusCode != http.StatusBadGateway || res.Body != unusable || s.calls != 0 {
					t.Errorf("%v %s: %d %s", c, name, res.StatusCode, res.Body)
				}
			}
		}
	})
	t.Run("the reason differs from the one for a repository the person cannot read (393:G5)", func(t *testing.T) {
		for name, r := range updateReads() {
			h, _, g := membersRig(t, "PUBLIC", "READ")
			member := answerOf(t, h, r).Body
			g.missingRepo = true
			if unreadable := answerOf(t, h, r).Body; unreadable != `{"error":"cannot-read"}` || member != notAMember {
				t.Errorf("%s: %s and %s", name, member, unreadable)
			}
		}
	})
	t.Run("a change of role or visibility counts from the next request (393:G6)", func(t *testing.T) {
		for name, r := range updateReads() {
			h, _, g := membersRig(t, "PUBLIC", "TRIAGE")
			for i, step := range []struct {
				visibility, role string
				want             int
			}{{"PUBLIC", "TRIAGE", 200}, {"PUBLIC", "READ", 403}, {"PRIVATE", "READ", 200}, {"PUBLIC", "READ", 403}, {"PUBLIC", "WRITE", 200}} {
				g.visibility, g.permission = step.visibility, step.role
				if res := answerOf(t, h, r); res.StatusCode != step.want || len(g.queries) != i+1 {
					t.Errorf("%s step %d: %d after %d GitHub requests", name, i, res.StatusCode, len(g.queries))
				}
			}
		}
	})
	t.Run("a refusal is the same for an issue the repository does not hold (393:G8)", func(t *testing.T) {
		h, s, _ := membersRig(t, "PUBLIC", "READ")
		held := answerOf(t, h, historyReq(webOrigin, secretToken, historyBody(1, today)))
		missing := answerOf(t, h, historyReq(webOrigin, secretToken, historyBody(404, today)))
		if !reflect.DeepEqual(held, missing) || held.Body != notAMember || s.calls != 0 {
			t.Fatalf("%v and %v", held, missing)
		}
	})
}

// readerCase is what GitHub might say about a repository and a person.
type readerCase struct{ Visibility, Role string }

func (readerCase) Generate(r *rand.Rand, size int) reflect.Value {
	random := func() string {
		b := make([]byte, r.Intn(8))
		for i := range b {
			b[i] = "ABDEILMNPRTUadir_"[r.Intn(17)]
		}
		return string(b)
	}
	visibilities := []string{"PUBLIC", "PUBLIC", "PRIVATE", "INTERNAL", "NULL", "X" + random()}
	roles := append([]string{"READ", "READ", "", "X" + random(), random()}, memberRoles...)
	return reflect.ValueOf(readerCase{visibilities[r.Intn(len(visibilities))], roles[r.Intn(len(roles))]})
}

func TestOneRuleForEveryUpdatesRead(t *testing.T) {
	t.Run("property: every read gives the one verdict on any visibility and role (393:G1, 393:G2, 393:G3, 393:G4, 393:G5, 393:G7, 393:G8)", func(t *testing.T) {
		want := before(t)
		property := func(c readerCase) bool {
			status, refusal := http.StatusBadGateway, unusable
			switch {
			case c.Visibility == "PRIVATE" || c.Visibility == "INTERNAL":
				status = http.StatusOK
			case c.Visibility == "PUBLIC" && slices.Contains(memberRoles, c.Role):
				status = http.StatusOK
			case c.Visibility == "PUBLIC" && c.Role == "READ":
				status, refusal = http.StatusForbidden, notAMember
			}
			for name, r := range updateReads() {
				h, s, _ := membersRig(t, c.Visibility, c.Role)
				res := answerOf(t, h, r)
				body := refusal
				if status == http.StatusOK {
					body = want[name]
				} else if s.calls != 0 {
					return false
				}
				if res.StatusCode != status || res.Body != body {
					return false
				}
			}
			return true
		}
		if err := quick.Check(property, &quick.Config{MaxCount: 200}); err != nil {
			t.Fatal(err)
		}
	})
}

func TestAccessQuestion(t *testing.T) {
	t.Run("a sprint read that names no issue asks GitHub once and answers an empty list (393:G7)", func(t *testing.T) {
		h, s, g := membersRig(t, "PUBLIC", "TRIAGE")
		res := answerOf(t, h, readUpdatesReq(webOrigin, secretToken, accessQuestion))
		if res.StatusCode != http.StatusOK || res.Body != `{"issues":[]}` || s.calls != 0 || len(g.queries) != 1 {
			t.Fatal(res.StatusCode, res.Body, s.calls, g.queries)
		}
	})
	t.Run("a request without a list of issues is still refused as unreadable (393:G7)", func(t *testing.T) {
		for _, body := range []string{`{"owner":"acme","name":"widgets","today":"2026-12-20"}`, `{"owner":"acme","name":"widgets","issues":null,"today":"2026-12-20"}`} {
			h, _, g := membersRig(t, "PUBLIC", "TRIAGE")
			if res := answerOf(t, h, readUpdatesReq(webOrigin, secretToken, body)); res.StatusCode != http.StatusBadRequest || len(g.queries) != 0 {
				t.Errorf("%s: %d", body, res.StatusCode)
			}
		}
	})
}

func TestMembersRuleLeavesTheRestAsItWas(t *testing.T) {
	t.Run("saving still needs the write, maintain or admin role, whatever the visibility (393:G21)", func(t *testing.T) {
		for _, visibility := range []string{"PUBLIC", "PRIVATE", "INTERNAL"} {
			for _, role := range append([]string{"READ"}, memberRoles...) {
				rig := newUpdateRig(t)
				rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":{"databaseId":7,"visibility":"` + visibility +
					`","viewerPermission":"` + role + `","issue":{"id":"I_1"}}}}`
				status, got := rig.save(t, update(nil))
				if slices.Contains(writeRoles, role) {
					if status != http.StatusOK {
						t.Errorf("%s %s: %d %v", visibility, role, status, got)
					}
				} else if !refusedWith(status, got, http.StatusForbidden, "no-write-access") {
					t.Errorf("%s %s: %d %v", visibility, role, status, got)
				}
			}
		}
	})
	t.Run("no read writes to GitHub, and the App asks for no new permission (393:G22)", func(t *testing.T) {
		h, _, g := membersRig(t, "PUBLIC", "TRIAGE")
		for _, r := range updateReads() {
			answerOf(t, h, r)
		}
		if mutations(g) != 0 || slices.ContainsFunc(g.paths, func(p string) bool { return p != "/graphql" }) {
			t.Error(g.paths, g.queries)
		}
		var asked []string
		for _, line := range strings.Split(readDoc(t, "docs/setup/github-app.md"), "\n") {
			if line = strings.TrimSpace(line); strings.HasPrefix(line, "- **") && strings.Contains(line, ":** Read") {
				asked = append(asked, strings.NewReplacer("- **", "", ":**", "").Replace(line))
			}
		}
		want := []string{"Issues Read and write", "Projects Read-only", "Metadata Read-only", "Pull requests Read-only", "Contents Read-only",
			"Members Read-only", "Projects Read and write", "Issues Read-only", "Metadata Read-only"}
		if !slices.Equal(asked, want) {
			t.Errorf("the Apps ask for %q", asked)
		}
	})
	t.Run("the planning answers are the same for a person who is not a member, and say nothing of updates (393:G23, 393:G24)", func(t *testing.T) {
		for _, path := range []string{"/grooming/sync", "/grooming/records", "/grooming/choice"} {
			var bodies []string
			for _, visibility := range []string{"PRIVATE", "PUBLIC"} {
				h, _, g := membersRig(t, visibility, "READ")
				r := syncReq(webOrigin, secretToken, widgets)
				r.RawPath = path
				res := answerOf(t, h, r)
				if holdsUpdate(res.Body) || strings.Contains(res.Body, "member") || strings.Contains(strings.ToLower(res.Body), "updates") {
					t.Errorf("%s: %s", path, res.Body)
				}
				if slices.ContainsFunc(g.queries, func(q string) bool { return strings.Contains(q, "visibility") }) {
					t.Errorf("%s asks GitHub for the visibility", path)
				}
				bodies = append(bodies, res.Body)
			}
			if bodies[0] != bodies[1] {
				t.Errorf("%s: %s and %s", path, bodies[0], bodies[1])
			}
		}
	})
	t.Run("no refusal or log holds an engineer's words or next step (393:G26)", func(t *testing.T) {
		logs := captureLogs(t)
		for _, c := range []readerCase{{"PUBLIC", "READ"}, {"PUBLIC", ""}, {"NULL", "ADMIN"}, {"PUBLIC", "TRIAGE"}} {
			for name, r := range updateReads() {
				h, _, _ := membersRig(t, c.Visibility, c.Role)
				if res := answerOf(t, h, r); res.StatusCode != http.StatusOK && holdsUpdate(res.Body) {
					t.Errorf("%v %s: %s", c, name, res.Body)
				}
			}
		}
		if !strings.Contains(logs.String(), "not-a-member") || strings.Contains(logs.String(), "SECRET") || strings.Contains(logs.String(), secretToken) {
			t.Error(logs.String())
		}
	})
}
