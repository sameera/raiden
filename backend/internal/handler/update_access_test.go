package handler

import (
	"encoding/json"
	"math/rand"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #362, story #366: an engineer saves only their own updates.

var writeRoles = []string{"WRITE", "MAINTAIN", "ADMIN"}

// refusedWith says a save was refused with one reason and nothing else.
func refusedWith(status int, got map[string]any, wantStatus int, reason string) bool {
	return status == wantStatus && reflect.DeepEqual(got, map[string]any{"error": reason})
}

// namesAnother is every way a request might try to name a person.
func namesAnother(who string) map[string]any {
	return map[string]any{"engineer": who, "login": who, "user": who, "author": who, "viewer": map[string]any{"id": who, "login": who}}
}

func TestUpdateRecordedUnderTheSignIn(t *testing.T) {
	t.Run("a request that names another person is saved under the signed-in account (362:G9)", func(t *testing.T) {
		rig := newUpdateRig(t)
		status, got := rig.save(t, update(namesAnother("U_bo")))
		if status != http.StatusOK || got["engineer"] != "ada" {
			t.Fatalf("%d %v", status, got)
		}
		it := rig.only(t)
		if it.Attrs["engineer"] != "U_ada" || it.Attrs["login"] != "ada" || !strings.HasSuffix(it.SK, "#U_ada") {
			t.Errorf("stored %q %v", it.SK, it.Attrs)
		}
	})

	t.Run("property: only GitHub's answer names the engineer (362:G9)", func(t *testing.T) {
		check(t, func(n uint32, other string) bool {
			rig := newUpdateRig(t)
			rig.gh.viewer = "U_" + strconv.FormatUint(uint64(n), 10)
			status, got := rig.save(t, update(namesAnother(other)))
			it := rig.only(t)
			return status == http.StatusOK && got["engineer"] == strconv.FormatUint(uint64(n), 10) &&
				it.Attrs["engineer"] == rig.gh.viewer && it.Attrs["login"] == got["engineer"]
		})
	})
}

func TestUpdateNeedsASignIn(t *testing.T) {
	t.Run("refuses a missing sign-in before reading anything (362:G10)", func(t *testing.T) {
		for _, header := range []string{"", "Bearer ", "Bearer    ", "Basic abc", updateToken} {
			rig := newUpdateRig(t)
			r := updateReq(updateJSON(update()))
			r.Headers["authorization"] = header
			status, got := rig.send(t, r)
			if !refusedWith(status, got, http.StatusUnauthorized, "sign-in-needed") || rig.store.calls != 0 || len(rig.gh.paths) != 0 {
				t.Errorf("%q: %d %v, store %d, GitHub %v", header, status, got, rig.store.calls, rig.gh.paths)
			}
		}
	})

	t.Run("refuses a sign-in GitHub rejects as expired or revoked (362:G10)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.gh.status = http.StatusUnauthorized
		status, got := rig.save(t, update())
		if !refusedWith(status, got, http.StatusUnauthorized, "sign-in-needed") || rig.store.calls != 0 {
			t.Errorf("%d %v, store %d", status, got, rig.store.calls)
		}
	})

	t.Run("property: says sign-in needed only for a missing or rejected sign-in (362:G18)", func(t *testing.T) {
		check(t, func(which uint8) bool {
			c := updateFailures[int(which)%len(updateFailures)]
			rig := newUpdateRig(t)
			r := updateReq(updateJSON(update()))
			c.break_(rig, &r)
			_, got := rig.send(t, r)
			signIn := c.name == "no token" || c.name == "a token GitHub rejects" || c.name == "a sign-in from another App"
			return (got["error"] == "sign-in-needed") == signIn
		})
	})
}

func TestUpdateNeedsWriteAccess(t *testing.T) {
	t.Run("saves for the write, maintain and admin roles (362:G11)", func(t *testing.T) {
		for _, role := range writeRoles {
			rig := newUpdateRig(t)
			rig.gh.permission = role
			if status, got := rig.save(t, update()); status != http.StatusOK {
				t.Errorf("%s: %d %v", role, status, got)
			}
		}
	})

	t.Run("refuses the read, triage and moderate roles and a missing role (362:G11, 362:G37)", func(t *testing.T) {
		for _, role := range []string{"READ", "TRIAGE", "MODERATE", ""} {
			rig := newUpdateRig(t)
			rig.gh.permission = role
			status, got := rig.save(t, update())
			if !refusedWith(status, got, http.StatusForbidden, "no-write-access") || rig.store.calls != 0 {
				t.Errorf("%q: %d %v, store %d", role, status, got, rig.store.calls)
			}
		}
	})

	t.Run("property: only a write role saves (362:G11)", func(t *testing.T) {
		check(t, func(random string, pick uint8) bool {
			roles := append([]string{"READ", "TRIAGE", "write", random}, writeRoles...)
			role := roles[int(pick)%len(roles)]
			rig := newUpdateRig(t)
			rig.gh.permission = role
			status, _ := rig.save(t, update())
			want := slices.Contains(writeRoles, role)
			return (status == http.StatusOK) == want && (len(rig.kept(7)) == 1) == want
		})
	})

	t.Run("asks for the role on every save, with the engineer's own sign-in (362:G11)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update())
		before := snapshot(rig.store)
		rig.gh.permission = "READ"
		status, got := rig.save(t, update(map[string]any{"words": "After removal."}))
		if !refusedWith(status, got, http.StatusForbidden, "no-write-access") || !reflect.DeepEqual(snapshot(rig.store), before) {
			t.Errorf("%d %v %v", status, got, rig.kept(7))
		}
		if len(rig.gh.queries) != 2 || !strings.Contains(rig.gh.queries[1], "viewerPermission") || rig.gh.auths[1] != "Bearer "+updateToken {
			t.Errorf("GitHub got %v %v", rig.gh.queries, rig.gh.auths)
		}
	})

	t.Run("an unreadable role is an outage, not a missing role (362:G27)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":{"databaseId":7,"viewerPermission":null,"issue":{"id":"I_1"}}},"errors":[{"type":"SERVICE_UNAVAILABLE","path":["repository","viewerPermission"]}]}`
		status, got := rig.save(t, update())
		if !refusedWith(status, got, http.StatusBadGateway, "github-unavailable") || rig.store.calls != 0 {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("property: a repository GitHub refuses the caller is neither read nor written (362:G37)", func(t *testing.T) {
		refusals := []func(g *updateGitHub){
			func(g *updateGitHub) { g.status = http.StatusForbidden },
			func(g *updateGitHub) {
				g.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":null},"errors":[{"type":"NOT_FOUND","path":["repository"]}]}`
			},
			func(g *updateGitHub) { g.permission = "READ" },
			func(g *updateGitHub) { g.permission = "TRIAGE" },
		}
		check(t, func(which uint8, issue uint16) bool {
			rig := newUpdateRig(t)
			rig.store.parts = seeded().parts
			before := snapshot(rig.store)
			refusals[int(which)%len(refusals)](rig.gh)
			status, _ := rig.save(t, update(map[string]any{"issue": int(issue) + 1}))
			return status == http.StatusForbidden && rig.store.calls == 0 && reflect.DeepEqual(snapshot(rig.store), before)
		})
	})
}

// GitHub answers a missing issue, a pull request's number and a transferred issue's old number the
// same way: the repository has no issue with that number.
const noSuchIssue = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":{"databaseId":7,"viewerPermission":"WRITE","issue":null}},"errors":[{"type":"NOT_FOUND","path":["repository","issue"]}]}`

func TestUpdateNeedsTheIssueInTheRepository(t *testing.T) {
	t.Run("property: a number GitHub finds no issue for keeps nothing (362:G12)", func(t *testing.T) {
		check(t, func(issue uint16) bool {
			rig := newUpdateRig(t)
			rig.gh.raw = noSuchIssue
			status, got := rig.save(t, update(map[string]any{"issue": int(issue) + 1}))
			return refusedWith(status, got, http.StatusNotFound, "issue-not-found") && rig.store.calls == 0
		})
	})

	t.Run("asks for the issue inside the named repository, which follows no transfer (362:G12)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update())
		q := rig.gh.queries[0]
		if !strings.Contains(q, "repository(owner: $owner, name: $name)") || !strings.Contains(q, "issue(number: $number)") ||
			strings.Contains(q, "issueOrPullRequest") || strings.Contains(q, "node(") {
			t.Errorf("query %s", q)
		}
	})

	t.Run("accepts an open or closed issue, assigned to the engineer or not (362:G13)", func(t *testing.T) {
		rig := newUpdateRig(t)
		if status, got := rig.save(t, update()); status != http.StatusOK {
			t.Fatalf("%d %v", status, got)
		}
		// The save asks GitHub for neither the issue's state nor its assignees, so neither can refuse it.
		for _, unwanted := range []string{"state", "assignee", "closed"} {
			if strings.Contains(strings.ToLower(rig.gh.queries[0]), unwanted) {
				t.Errorf("the save asks for %q", unwanted)
			}
		}
	})

	t.Run("property: any issue GitHub finds is accepted (362:G13)", func(t *testing.T) {
		rig := newUpdateRig(t)
		check(t, func(issue uint16) bool {
			status, _ := rig.save(t, update(map[string]any{"issue": int(issue) + 1}))
			return status == http.StatusOK
		})
	})
}

func TestUpdateKeepsTheSignInPrivate(t *testing.T) {
	t.Run("property: the sign-in is never stored, logged or returned and goes only to GitHub (362:G29)", func(t *testing.T) {
		logs := captureLogs(t)
		check(t, func(seed int64, which uint8, succeed bool) bool {
			rnd := rand.New(rand.NewSource(seed))
			token := "ghu_" + strconv.FormatInt(rnd.Int63(), 36) + "private"
			rig := newUpdateRig(t)
			r := updateReq(updateJSON(update()))
			r.Headers["authorization"] = "Bearer " + token
			if !succeed {
				updateFailures[int(which)%len(updateFailures)].break_(rig, &r)
			}
			logs.Reset()
			res, err := rig.h.Handle(t.Context(), r)
			stored, _ := json.Marshal(rig.store.parts)
			headers, _ := json.Marshal(res.Headers)
			for _, auth := range rig.gh.auths {
				if auth != "Bearer "+token {
					return false
				}
			}
			return err == nil && !strings.Contains(string(stored), token) && !strings.Contains(logs.String(), token) &&
				!strings.Contains(res.Body, token) && !strings.Contains(string(headers), token)
		})
	})

	t.Run("the standards let the backend receive any signed-in person's token (362:G29)", func(t *testing.T) {
		flat := strings.Join(strings.Fields(readDoc(t, "docs/system/standards/standards.md")), " ")
		for _, want := range []string{"signed-in person's GitHub token", "a Raiden page or a terminal tool",
			"never stores or logs it, and sends it only to GitHub's API"} {
			if !strings.Contains(flat, want) {
				t.Errorf("the standards lack %q", want)
			}
		}
	})
}

// planningSaves is one correct request of each save that stays a maintain-or-admin save: a goal, a
// sprint move and the two Raiden sprint saves.
func planningSaves() []struct {
	name  string
	store *memStore
	req   events.APIGatewayV2HTTPRequest
} {
	moved := seeded()
	unlink(moved)
	edited := unlinked()
	edited.parts["repo#7"]["sprint#raiden:own"] = store.Item{SK: "sprint#raiden:own",
		Attrs: map[string]string{"origin": "raiden", "name": "Mine", "start": "2026-11-02", "end": "2026-11-15"}}
	return []struct {
		name  string
		store *memStore
		req   events.APIGatewayV2HTTPRequest
	}{
		{"goal", seeded(), goalReq(webOrigin, secretToken, goalBody("F#a1", "Ship it"))},
		{"sprint move", moved, moveReq(webOrigin, secretToken, moveBody("I_1", sp("F#a2")))},
		{"new Raiden sprint", unlinked(), sprintReq(webOrigin, secretToken, sprintBody("Next", "2026-12-01", "2026-12-14"))},
		{"Raiden sprint edit", edited, sprintReq(webOrigin, secretToken, editBody("raiden:own", "Renamed", "2026-12-01", "2026-12-14"))},
	}
}

func TestUpdateLeavesTheOtherRoleRule(t *testing.T) {
	t.Run("goals, sprint moves and Raiden sprints still need maintain or admin (362:G32)", func(t *testing.T) {
		for _, role := range []string{"WRITE", "MAINTAIN"} {
			for _, save := range planningSaves() {
				before := snapshot(save.store)
				res, _ := runSync(t, syncHandler(t, moveGitHub(role), save.store), save.req)
				if role == "WRITE" && (res.StatusCode != http.StatusForbidden || !reflect.DeepEqual(snapshot(save.store), before)) {
					t.Errorf("%s with %s: %d %s", save.name, role, res.StatusCode, res.Body)
				}
				if role == "MAINTAIN" && res.StatusCode != http.StatusOK {
					t.Errorf("%s with %s: %d %s", save.name, role, res.StatusCode, res.Body)
				}
			}
		}
	})

	t.Run("property: only maintain and admin edit goals and planning (362:G32)", func(t *testing.T) {
		check(t, func(random string, pick uint8) bool {
			roles := []string{"ADMIN", "MAINTAIN", "WRITE", "TRIAGE", "READ", random}
			role := roles[int(pick)%len(roles)]
			return isGoalEditor(role) == (role == "ADMIN" || role == "MAINTAIN")
		})
	})
}

func TestUpdatePageStatesWhoMaySave(t *testing.T) {
	t.Run("the page states the roles that may save and drops no deployment warning (362:G26)", func(t *testing.T) {
		flat := strings.Join(strings.Fields(readDoc(t, "docs/setup/daily-updates.md")), " ")
		for _, want := range []string{"the write, maintain or admin role", "need not be assigned", "triage",
			"Do not release or update a deployed backend", "/issues/367"} {
			if !strings.Contains(flat, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
		if strings.Contains(flat, "/issues/366") {
			t.Error("the page still waits on the story that is built")
		}
	})
}
