package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The sprint placement save (epic #311, story #313, D1, D4). One record per sprint holds the
// milestone a lead chose by dragging it, keyed by the sprint and naming the milestone by its
// GitHub identity. The Grooming sync returns these records and never changes or deletes one.
// Nothing is written to GitHub.

const placePrefix = "place#"

var (
	errNotPlaceEditor    = &syncError{http.StatusForbidden, "not-editor"}
	errUnknownMilestone  = &syncError{http.StatusConflict, "unknown-milestone"}
	errMilestoneClosed   = &syncError{http.StatusConflict, "milestone-closed"}
	errMilestoneNotDated = &syncError{http.StatusConflict, "milestone-undated"}
)

// placeKey is the choice record's sort key: the sprint record's key behind the place prefix.
func placeKey(sprintID string) string { return placePrefix + sprintPrefix + sprintID }

func (h *Handler) groomingPlace(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors := h.Auth.dataCors(header(req, "origin"))
	if cors == nil {
		return failWith(errOriginRefused, nil)
	}
	if req.RequestContext.HTTP.Method == http.MethodOptions {
		res := events.APIGatewayV2HTTPResponse{StatusCode: http.StatusNoContent, Headers: map[string]string{}}
		for k, v := range cors {
			res.Headers[k] = v
		}
		return res
	}
	token := bearer(req)
	if token == "" {
		return failWith(errTokenRequired, cors)
	}
	var in struct {
		Owner     string `json:"owner"`
		Name      string `json:"name"`
		Sprint    string `json:"sprint"`
		Milestone json.RawMessage `json:"milestone"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || in.Sprint == "" {
		return failWith(errBadRequest, cors)
	}
	// A string names a milestone; null is the choice "no milestone" (story #314, D1). An absent or
	// empty value is refused.
	var milestone *string
	if string(in.Milestone) != "null" {
		var m string
		if err := json.Unmarshal(in.Milestone, &m); err != nil || m == "" {
			return failWith(errBadRequest, cors)
		}
		milestone = &m
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	if err := savePlace(ctx, gh, h.Store, in.Owner, in.Name, in.Sprint, milestone); err != nil {
		slog.InfoContext(ctx, "placement write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"sprint": in.Sprint, "milestone": milestone}, cors)
}

// savePlace checks the caller's role with GitHub, then the sprint and the milestone against Raiden's
// own records, and writes that one choice record (D4). A nil milestone is "no milestone": it needs
// no milestone check (story #314).
func savePlace(ctx context.Context, gh *graphClient, records store.Records, owner, name, sprint string, milestone *string) *syncError {
	var repo struct {
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, goalRepoQuery, map[string]any{"owner": owner, "name": name}, &repo)
	if fail != nil {
		return fail
	}
	if repo.Repository == nil {
		if onlyNotFoundAt(errs, "repository") {
			return errCannotRead
		}
		return errGitHub
	}
	if len(errs) > 0 || repo.Repository.DatabaseID <= 0 {
		return errGitHub
	}
	if !isGoalEditor(repo.Repository.ViewerPermission) {
		return errNotPlaceEditor
	}
	pk := "repo#" + strconv.FormatInt(repo.Repository.DatabaseID, 10)
	items, err := records.Query(ctx, pk)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return errStore
	}
	known := false
	var chosen *store.Item
	for i, it := range items {
		switch it.SK {
		case sprintPrefix + sprint:
			known = true
		default:
			if milestone != nil && it.SK == milestonePrefix+*milestone {
				chosen = &items[i]
			}
		}
	}
	attr := ""
	switch {
	case !known:
		return errUnknownSprint
	case milestone == nil:
	case chosen == nil:
		return errUnknownMilestone
	case chosen.Attrs["state"] == "CLOSED":
		return errMilestoneClosed
	case chosen.Attrs["due"] == "":
		return errMilestoneNotDated
	default:
		attr = *milestone
	}
	if err := records.Put(ctx, pk, store.Item{SK: placeKey(sprint), Attrs: map[string]string{"milestone": attr}}); err != nil {
		slog.ErrorContext(ctx, "failed to write placement record")
		return errStore
	}
	return nil
}

// placementsAnswer lists every saved choice by sprint. A null milestone is the choice "no
// milestone". A choice for a sprint the page does not show is left out with it.
func placementsAnswer(keys []string, items map[string]store.Item, hidden func(sprintSK string) bool) []map[string]any {
	sort.Strings(keys)
	out := []map[string]any{}
	for _, sk := range keys {
		if !strings.HasPrefix(sk, placePrefix+sprintPrefix) || hidden(strings.TrimPrefix(sk, placePrefix)) {
			continue
		}
		var milestone any
		if m := items[sk].Attrs["milestone"]; m != "" {
			milestone = m
		}
		out = append(out, map[string]any{"sprint": strings.TrimPrefix(sk, placePrefix+sprintPrefix), "milestone": milestone})
	}
	return out
}
