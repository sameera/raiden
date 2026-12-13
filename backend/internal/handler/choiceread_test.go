package handler

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Story #294 (epic #291): the choice read answers only whether a repository is on a Raiden
// Project, after GitHub confirms that the caller can read the repository (D8, D9).

func choiceReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = "/grooming/choice"
	return r
}

func runChoice(t *testing.T, h *Handler, body string) events.APIGatewayV2HTTPResponse {
	t.Helper()
	res, err := h.Handle(context.Background(), choiceReq(webOrigin, secretToken, body))
	if err != nil {
		t.Fatal(err)
	}
	return res
}

// The choice read answers "on" for a switched repository, to any person who can read it, and "not
// on" for one that never switched. It writes nothing and sends no GitHub project request
// (291:G19, 291:G11).
func TestChoiceReadAnswersOnAndNotOnForAnyReader(t *testing.T) {
	for _, role := range []string{"ADMIN", "WRITE", "READ"} {
		g, s := personal(role), newMemStore()
		var off map[string]bool
		if res := runChoice(t, syncHandler(t, g, s), widgets); res.StatusCode != 200 {
			t.Fatal(res.Body)
		} else {
			_ = json.Unmarshal([]byte(res.Body), &off)
		}
		if v, ok := off["onRaiden"]; !ok || v {
			t.Fatalf("%s before the switch: %v", role, off)
		}
		s.parts["repo#7"] = map[string]store.Item{planningKey: planningItem()}
		var on map[string]bool
		res := runChoice(t, syncHandler(t, g, s), widgets)
		_ = json.Unmarshal([]byte(res.Body), &on)
		if res.StatusCode != 200 || !on["onRaiden"] {
			t.Fatalf("%s after the switch: %d %s", role, res.StatusCode, res.Body)
		}
		if len(s.parts["repo#7"]) != 1 || mutations(g) != 0 || len(projectTraffic(g)) != 0 {
			t.Fatalf("the read wrote or sent project traffic: %v %v", s.parts, g.queries)
		}
	}
}

// Each person's answer comes after GitHub confirms they can read the repository; an unreadable
// repository, a missing token or an unknown origin gets no answer and reads no record
// (291:G21).
func TestChoiceReadNeverAnswersWithoutReadAccess(t *testing.T) {
	cases := []struct {
		name, origin, token string
		g                   *graphGitHub
		want                int
	}{
		{"hidden repository", webOrigin, secretToken, &graphGitHub{databaseID: 7, missingRepo: true}, 403},
		{"unknown origin", "https://evil.example", secretToken, personal("ADMIN"), 403},
		{"no token", webOrigin, "", personal("ADMIN"), 401},
		{"credentials rejected", webOrigin, secretToken, &graphGitHub{databaseID: 7, reject: true}, 401},
		{"rate limited", webOrigin, secretToken, &graphGitHub{databaseID: 7, rateLimited: true}, 429},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			s := newMemStore()
			s.parts["repo#7"] = map[string]store.Item{planningKey: planningItem()}
			res, _ := syncHandler(t, c.g, s).Handle(context.Background(), choiceReq(c.origin, c.token, widgets))
			if res.StatusCode != c.want || strings.Contains(res.Body, "onRaiden") {
				t.Fatalf("status %d body %s", res.StatusCode, res.Body)
			}
			if c.token == "" || c.origin != webOrigin {
				if s.calls != 0 || len(c.g.queries) != 0 {
					t.Fatalf("reached a record or GitHub: %d %v", s.calls, c.g.queries)
				}
			}
		})
	}
	bad := choiceReq(webOrigin, secretToken, `{"owner":"..","name":"x"}`)
	if res, _ := syncHandler(t, personal("ADMIN"), newMemStore()).Handle(context.Background(), bad); res.StatusCode != 400 {
		t.Fatalf("bad body status %d", res.StatusCode)
	}
}

// When Raiden's records cannot be read, the read fails; it never answers "not on" (291:G13,
// 291:G21).
func TestChoiceReadFailsWhenRecordsCannotBeRead(t *testing.T) {
	g, s := personal("ADMIN"), newMemStore()
	s.fail = true
	res := runChoice(t, syncHandler(t, g, s), widgets)
	if res.StatusCode != 503 || strings.Contains(res.Body, "onRaiden") || len(projectTraffic(g)) != 0 {
		t.Fatalf("status %d body %s", res.StatusCode, res.Body)
	}
}

func planningItem() store.Item {
	return store.Item{SK: planningKey, Attrs: map[string]string{"origin": "raiden", "choice": "raiden-project"}}
}
