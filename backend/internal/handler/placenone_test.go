package handler

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #311, story #314: the choice "no milestone" (D1, D4). The page sends a null milestone.

func noneBody() string {
	return `{"owner":"acme","name":"widgets","sprint":"F#a1","milestone":null}`
}

func TestPlaceNone(t *testing.T) {
	t.Run("saves the choice no milestone as one record for the sprint, and a later drag replaces it (311:G1, 311:G8)", func(t *testing.T) {
		s := placed()
		h := syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s)
		if res, _ := runSync(t, h, placeReq(webOrigin, secretToken, noneBody())); res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		if got, ok := placeOf(s, "F#a1"); !ok || got != "" {
			t.Fatalf("choice %q %v", got, ok)
		}
		if res, _ := runSync(t, h, placeReq(webOrigin, secretToken, placeBody("F#a1", "M_2"))); res.StatusCode != 200 {
			t.Fatalf("status %d", res.StatusCode)
		}
		n := 0
		for sk := range s.parts["repo#7"] {
			if strings.HasPrefix(sk, "place#") {
				n++
			}
		}
		if got, _ := placeOf(s, "F#a1"); n != 1 || got != "M_2" {
			t.Fatalf("records %d, choice %q", n, got)
		}
	})

	t.Run("the sync answer returns no milestone as a null choice, so every reader sees a removed sprint (311:G2, 311:G8)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "MAINTAIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		body := `{"owner":"acme","name":"widgets","sprint":"F_first#a1","milestone":null}`
		if res, _ := runSync(t, h, placeReq(webOrigin, secretToken, body)); res.StatusCode != 200 {
			t.Fatalf("save %d %s", res.StatusCode, res.Body)
		}
		g.permission = "READ"
		res, _ := runSync(t, h, syncReq(extOrigin, "another_token", widgets))
		var a struct {
			Placements []struct {
				Sprint    string  `json:"sprint"`
				Milestone *string `json:"milestone"`
			} `json:"placements"`
		}
		_ = json.Unmarshal([]byte(res.Body), &a)
		if len(a.Placements) != 1 || a.Placements[0].Sprint != "F_first#a1" || a.Placements[0].Milestone != nil {
			t.Fatalf("placements %+v", a.Placements)
		}
	})

	t.Run("needs the maintain or admin role and refuses an unknown sprint, changing nothing (311:G10, 311:G11)", func(t *testing.T) {
		for _, perm := range []string{"WRITE", "READ", ""} {
			s := placed()
			before := snapshot(s)
			res, _ := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: perm}, s), placeReq(webOrigin, secretToken, noneBody()))
			if res.StatusCode != 403 || !reflect.DeepEqual(before, snapshot(s)) {
				t.Fatalf("%q: status %d", perm, res.StatusCode)
			}
		}
		s := placed()
		before := snapshot(s)
		res, a := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s), placeReq(webOrigin, secretToken, `{"owner":"acme","name":"widgets","sprint":"F#zz","milestone":null}`))
		if res.StatusCode != 409 || a.Error != "unknown-sprint" || !reflect.DeepEqual(before, snapshot(s)) {
			t.Fatalf("status %d error %q", res.StatusCode, a.Error)
		}
	})

	t.Run("changes only that sprint's choice and refuses an absent or empty milestone (311:G4, 311:G11)", func(t *testing.T) {
		s := placed()
		before := snapshot(s)
		res, _ := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s), placeReq(webOrigin, secretToken, noneBody()))
		after := snapshot(s)
		delete(after["repo#7"], "place#sprint#F#a1")
		if res.StatusCode != 200 || !reflect.DeepEqual(before, after) {
			t.Fatalf("status %d, other records changed", res.StatusCode)
		}
		for _, bad := range []string{`{"owner":"acme","name":"widgets","sprint":"F#a1"}`, `{"owner":"acme","name":"widgets","sprint":"F#a1","milestone":""}`, `{"owner":"acme","name":"widgets","sprint":"F#a1","milestone":3}`} {
			s := placed()
			res, _ := runSync(t, syncHandler(t, &graphGitHub{databaseID: 7, permission: "ADMIN"}, s), placeReq(webOrigin, secretToken, bad))
			if res.StatusCode != 400 {
				t.Fatalf("%q: status %d", bad, res.StatusCode)
			}
			if _, ok := placeOf(s, "F#a1"); ok {
				t.Fatalf("%q saved a choice", bad)
			}
		}
	})

	t.Run("a sync keeps a no milestone choice (311:G12)", func(t *testing.T) {
		g := &graphGitHub{databaseID: 7, permission: "ADMIN", projects: twoProjects()}
		s := newMemStore()
		h := syncHandler(t, g, s)
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		s.parts["repo#7"]["place#sprint#F_first#a1"] = store.Item{SK: "place#sprint#F_first#a1", Attrs: map[string]string{"milestone": ""}}
		runSync(t, h, syncReq(webOrigin, secretToken, widgets))
		if it, ok := s.parts["repo#7"]["place#sprint#F_first#a1"]; !ok || it.Attrs["milestone"] != "" {
			t.Fatalf("choice record %v %v", it, ok)
		}
	})
}
