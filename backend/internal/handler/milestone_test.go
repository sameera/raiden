package handler

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"
)

// Story #216: the lead creates a GitHub milestone from Grooming (D3, D7, D8, D9).

func milestoneReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/milestone"
	return r
}

func milestoneBody(title, due, description string) string {
	b, _ := json.Marshal(map[string]string{"owner": "acme", "name": "widgets", "title": title, "due": due, "description": description})
	return string(b)
}

type milestoneAnswered struct {
	ID          string `json:"id"`
	Number      int    `json:"number"`
	Title       string `json:"title"`
	Due         string `json:"due"`
	Description string `json:"description"`
	State       string `json:"state"`
	Origin      string `json:"origin"`
	Error       string `json:"error"`
}

func runMilestone(t *testing.T, h *Handler, body string) (events.APIGatewayV2HTTPResponse, milestoneAnswered) {
	t.Helper()
	res, _ := runSync(t, h, milestoneReq(webOrigin, secretToken, body))
	var a milestoneAnswered
	_ = json.Unmarshal([]byte(res.Body), &a)
	return res, a
}

func admin() *graphGitHub { return &graphGitHub{databaseID: 7, permission: "ADMIN"} }

// AC2, G5, G7, G8, D9: the milestone is created open in this repository, as the lead, with the
// entered values and a due time that keeps the entered day.
func TestMilestoneCreate(t *testing.T) {
	for _, role := range []string{"ADMIN", "MAINTAIN"} {
		t.Run(role, func(t *testing.T) {
			g := &graphGitHub{databaseID: 7, permission: role}
			s := unlinked()
			res, a := runMilestone(t, syncHandler(t, g, s), milestoneBody("Release 2", "2026-12-31", "Line one\nLine two"))
			if res.StatusCode != 200 {
				t.Fatalf("status %d body %s", res.StatusCode, res.Body)
			}
			want := []map[string]any{{"title": "Release 2", "state": "open", "description": "Line one\nLine two", "due_on": "2026-12-31T12:00:00Z"}}
			if !reflect.DeepEqual(g.creates, want) {
				t.Fatalf("creates %v", g.creates)
			}
			if got := g.paths[len(g.paths)-1]; got != "/repos/acme/widgets/milestones" {
				t.Fatalf("path %q", got)
			}
			for _, auth := range g.auths {
				if auth != "Bearer "+secretToken {
					t.Fatalf("authorization %q", auth)
				}
			}
			if strings.Contains(res.Body, secretToken) {
				t.Fatal("answer holds the token")
			}
			if a.ID == "" || a.Number != 1 || a.Title != "Release 2" || a.Due != "2026-12-31T08:00:00Z" || a.State != "OPEN" || a.Origin != "github" ||
				a.Description != "Line one\nLine two" {
				t.Fatalf("answer %+v", a)
			}
		})
	}
}

func TestMilestoneWithoutDueDateOrDescription(t *testing.T) {
	g := admin()
	res, a := runMilestone(t, syncHandler(t, g, unlinked()), milestoneBody("Release 2", "", ""))
	if res.StatusCode != 200 || a.Due != "" {
		t.Fatalf("status %d answer %+v", res.StatusCode, a)
	}
	if _, sent := g.creates[0]["due_on"]; sent {
		t.Fatalf("sent a due date: %v", g.creates[0])
	}
}

// D7, G9; epic #264 D3 (264:G7): the record written is the one the next sync would write, so that
// sync changes nothing, and a created milestone carries no close date.
func TestMilestoneRecordIsWhatTheSyncWrites(t *testing.T) {
	t.Run("a created milestone has no close date and the next sync changes nothing (264:G7)", func(t *testing.T) {
		g := admin()
		s := newMemStore()
		h := syncHandler(t, g, s)
		_, a := runMilestone(t, h, milestoneBody("Release 2", "2026-12-31", ""))
		rec, ok := s.parts["repo#7"][milestonePrefix+a.ID]
		if !ok || rec.Attrs["origin"] != originGitHub {
			t.Fatalf("record %v %v", rec, ok)
		}
		if closed, has := rec.Attrs["closed"]; !has || closed != "" {
			t.Fatalf("created milestone close date %q %v", closed, has)
		}
		created := snapshot(s)
		_, sync := runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if len(sync.Milestones) != 1 || !reflect.DeepEqual(created, snapshot(s)) {
			t.Fatalf("sync changed the record: %v -> %v", created, snapshot(s))
		}
	})
}

// G14, D7: once GitHub accepted, a failed record write still answers success.
func TestMilestoneSucceedsWhenTheRecordWriteFails(t *testing.T) {
	s := unlinked()
	s.failPut = true
	res, a := runMilestone(t, syncHandler(t, admin(), s), milestoneBody("Release 2", "", ""))
	if res.StatusCode != 200 || a.ID == "" || a.Title != "Release 2" {
		t.Fatalf("status %d answer %+v", res.StatusCode, a)
	}
}

// G14: an accepted create whose answer cannot be read is still success, with no record.
func TestMilestoneSucceedsWhenTheAcceptedAnswerIsUnreadable(t *testing.T) {
	g := admin()
	g.createStatus, g.createBody = http.StatusCreated, "not json"
	s := unlinked()
	before := snapshot(s)
	res, a := runMilestone(t, syncHandler(t, g, s), milestoneBody("Release 2", "", ""))
	if res.StatusCode != 200 || a.ID != "" || !reflect.DeepEqual(before, snapshot(s)) {
		t.Fatalf("status %d answer %+v", res.StatusCode, a)
	}
}

// AC5, G4: a caller without the maintain or admin role is refused before any GitHub write.
func TestMilestoneRefusesNonEditors(t *testing.T) {
	cases := []struct {
		name string
		g    *graphGitHub
		want int
	}{
		{"write role", &graphGitHub{databaseID: 7, permission: "WRITE"}, 403},
		{"triage role", &graphGitHub{databaseID: 7, permission: "TRIAGE"}, 403},
		{"read role", &graphGitHub{databaseID: 7, permission: "READ"}, 403},
		{"no role", &graphGitHub{databaseID: 7}, 403},
		{"cannot read", &graphGitHub{missingRepo: true}, 403},
		{"rejected token", &graphGitHub{reject: true}, 401},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := unlinked()
			before := snapshot(s)
			res, _ := runMilestone(t, syncHandler(t, c.g, s), milestoneBody("Release 2", "", ""))
			if res.StatusCode != c.want || len(c.g.creates) != 0 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("status %d, creates %v", res.StatusCode, c.g.creates)
			}
		})
	}
}

// AC4, G13, D8: each refusal is a fixed cause, and GitHub's text never reaches the answer.
func TestMilestoneFailureCauses(t *testing.T) {
	cases := []struct {
		name   string
		status int
		body   string
		header map[string]string
		want   int
		cause  string
	}{
		{"title taken", 422, `{"message":"SECRET-DETAIL","errors":[{"resource":"Milestone","code":"already_exists","field":"title"}]}`, nil, 409, "title-taken"},
		{"other validation", 422, `{"message":"SECRET-DETAIL","errors":[{"resource":"Milestone","code":"invalid","field":"title"}]}`, nil, 502, "github-unavailable"},
		{"no permission", 403, `{"message":"SECRET-DETAIL"}`, nil, 403, "milestone-write-refused"},
		{"hidden", 404, `{"message":"SECRET-DETAIL"}`, nil, 403, "milestone-write-refused"},
		{"rate limit", 403, `{"message":"SECRET-DETAIL"}`, map[string]string{"x-ratelimit-remaining": "0"}, 429, "rate-limit"},
		{"rejected", 401, `{"message":"SECRET-DETAIL"}`, nil, 401, "rejected-credentials"},
		{"server error", 500, `{"message":"SECRET-DETAIL"}`, nil, 502, "github-unavailable"},
		{"not created", 200, `[]`, nil, 502, "github-unavailable"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			g := admin()
			g.createStatus, g.createBody, g.createHeader = c.status, c.body, c.header
			s := unlinked()
			before := snapshot(s)
			res, a := runMilestone(t, syncHandler(t, g, s), milestoneBody("Release 2", "", ""))
			if res.StatusCode != c.want || a.Error != c.cause {
				t.Fatalf("status %d cause %q", res.StatusCode, a.Error)
			}
			if strings.Contains(res.Body, "SECRET-DETAIL") || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("body %s", res.Body)
			}
		})
	}
}

// D9: the backend checks the inputs again, before it calls GitHub.
func TestMilestoneRefusesBadInput(t *testing.T) {
	bad := []string{
		milestoneBody("", "", ""),
		milestoneBody("   ", "", ""),
		milestoneBody("Two\nlines", "", ""),
		milestoneBody("Release", "2026-02-30", ""),
		milestoneBody("Release", "31/12/2026", ""),
		milestoneBody("Release", "2026-12-31T00:00:00Z", ""),
		`{"owner":"acme","name":"..","title":"Release"}`,
		`{"owner":"acme/x","name":"widgets","title":"Release"}`,
		"{\"owner\":\"acme\",\"name\":\"widgets\",\"title\":\"\xff\"}",
		"nonsense",
	}
	for _, body := range bad {
		g := admin()
		res, _ := runMilestone(t, syncHandler(t, g, unlinked()), body)
		if res.StatusCode != 400 || len(g.queries) != 0 || len(g.creates) != 0 {
			t.Errorf("%q: status %d", body, res.StatusCode)
		}
	}
}

func TestMilestoneRefusesOriginAndToken(t *testing.T) {
	for _, c := range []struct {
		origin, token string
		want          int
	}{{"https://evil.example", secretToken, 403}, {"", secretToken, 403}, {webOrigin, "", 401}} {
		g := admin()
		res, _ := runSync(t, syncHandler(t, g, unlinked()), milestoneReq(c.origin, c.token, milestoneBody("Release", "", "")))
		if res.StatusCode != c.want || len(g.paths) != 0 {
			t.Errorf("%+v: status %d", c, res.StatusCode)
		}
	}
	pre := milestoneReq(webOrigin, "", "")
	pre.RequestContext.HTTP.Method = http.MethodOptions
	if res, _ := runSync(t, syncHandler(t, admin(), unlinked()), pre); res.StatusCode != 204 {
		t.Errorf("preflight status %d", res.StatusCode)
	}
}
