package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The updates read (epic #363, story #385; D6, D7, D8, D9, D13). It gives Raiden's own pages the
// saved updates of the issues they list, after GitHub confirms that the caller can read the
// repository. For each issue it answers the latest day's entries and, when all of them are no change,
// the last change. It never answers a next step, an ETA or an engineer's permanent identity, and the
// engineer's words are never logged.

const (
	// The most issues one request may name.
	maxReadIssues = 50
	// The most days ahead of the lead's date an update may be and still count as today's (D8).
	maxDaysAhead = 2
)

// An issue identity, which is part of a sort key, so it holds no "#".
var issueIdentity = regexp.MustCompile(`^[A-Za-z0-9_=+/-]{1,200}$`)

type updateEntry struct {
	SavedAt  string `json:"savedAt,omitempty"`
	SavedDay string `json:"savedDay,omitempty"`
	Login    string `json:"login"`
	Words    string `json:"words"`
	Blocked  bool   `json:"blocked"`
	NoChange bool   `json:"noChange"`
}

type updateDay struct {
	Day     string        `json:"day"`
	Entries []updateEntry `json:"entries"`
}

type issueUpdates struct {
	Issue string `json:"issue"`
	updateDay
	LastChange *updateDay `json:"lastChange,omitempty"`
}

func (h *Handler) readUpdates(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors := h.Auth.dataCors(header(req, "origin"))
	if cors == nil {
		slog.DebugContext(ctx, "data request rejected by origin policy", "request_id", req.RequestContext.RequestID)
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
		Owner  string   `json:"owner"`
		Name   string   `json:"name"`
		Issues []string `json:"issues"`
		Today  string   `json:"today"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || !realDate(in.Today) || len(in.Issues) == 0 || len(in.Issues) > maxReadIssues ||
		slices.ContainsFunc(in.Issues, func(id string) bool { return !issueIdentity.MatchString(id) }) {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	issues, fail := savedUpdates(ctx, gh, h.Store, in.Owner, in.Name, in.Issues, in.Today)
	if fail != nil {
		slog.InfoContext(ctx, "updates read failed", "request_id", req.RequestContext.RequestID, "cause", fail.cause)
		return failWith(fail, cors)
	}
	return authRespond(http.StatusOK, map[string][]issueUpdates{"issues": issues}, cors)
}

// savedUpdates asks GitHub, as the caller, for the repository's permanent identity, which GitHub
// gives only to a person who can read it. Only then does it read the updates partition.
func savedUpdates(ctx context.Context, gh *graphClient, records store.Records, owner, name string, issues []string, today string) ([]issueUpdates, *syncError) {
	partition, errs, fail := readableUpdates(ctx, gh, identityQuery, map[string]any{"owner": owner, "name": name}, &struct{}{})
	if fail != nil {
		return nil, fail
	}
	if len(errs) > 0 {
		return nil, errGitHub
	}
	out := []issueUpdates{}
	for _, issue := range issues {
		found, err := latestUpdates(ctx, records, partition, issue, today)
		if err != nil {
			slog.ErrorContext(ctx, "failed to read daily update records")
			return nil, errStore
		}
		if found != nil {
			out = append(out, *found)
		}
	}
	return out, nil
}

// readableUpdates is the one rule for who may read a repository's saved updates, shared by the
// sprint read and the history read (epic #364, D2): GitHub, asked as the caller during this request,
// shows them the repository's permanent identity. The query must select repository { databaseId }.
// It answers the repository's updates partition. Anything else the query selects is decoded into
// more, and the caller judges the errors GitHub returned beside a readable repository.
func readableUpdates(ctx context.Context, gh *graphClient, query string, variables map[string]any, more any) (string, []graphError, *syncError) {
	var data struct {
		Repository json.RawMessage `json:"repository"`
	}
	errs, fail := gh.query(ctx, query, variables, &data)
	if fail != nil {
		return "", nil, fail
	}
	var repo *struct {
		DatabaseID int64 `json:"databaseId"`
	}
	if len(data.Repository) > 0 && json.Unmarshal(data.Repository, &repo) != nil {
		return "", nil, errGitHub
	}
	if repo == nil {
		if onlyNotFoundAt(errs, "repository") {
			return "", nil, errCannotRead
		}
		return "", nil, errGitHub
	}
	if repo.DatabaseID <= 0 || json.Unmarshal(data.Repository, more) != nil {
		return "", nil, errGitHub
	}
	return updatesPartition + strconv.FormatInt(repo.DatabaseID, 10), errs, nil
}

// daysAfter is the calendar date n days after day.
func daysAfter(day string, n int) (string, error) {
	from, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return "", err
	}
	return from.AddDate(0, 0, n).Format(time.DateOnly), nil
}

// latestUpdates reads one issue's records from the newest day backwards and stops as soon as it has
// what the page shows. It answers nil when the issue has no update to show.
func latestUpdates(ctx context.Context, records store.Records, partition, issue, today string) (*issueUpdates, error) {
	limit, err := daysAfter(today, maxDaysAhead)
	if err != nil {
		return nil, err
	}
	var found *issueUpdates
	var change *updateDay
	seen := map[string]bool{}
	displaced := map[string]bool{}
	anyChange := func() bool {
		return slices.ContainsFunc(found.Entries, func(e updateEntry) bool { return !e.NoChange })
	}
	// addChange keeps one entry of the last change. All of them have the same shown day.
	addChange := func(shown string, entry updateEntry) {
		if change == nil {
			change = &updateDay{Day: shown}
		}
		change.Entries = append(change.Entries, entry)
	}
	err = records.QueryNewest(ctx, partition, updatePrefix+issue+"#", func(it store.Item) bool {
		day := it.Attrs["day"]
		if day > limit {
			return true
		}
		shown := min(day, today)
		entry := updateEntry{
			SavedAt: it.Attrs["savedAt"],
			Login:   it.Attrs["login"], Words: it.Attrs["words"],
			Blocked: it.Attrs["blocked"] == "true", NoChange: it.Attrs["noChange"] == "true",
		}
		if entry.SavedAt == "" && day != shown {
			entry.SavedDay = day
		}
		if found == nil {
			found = &issueUpdates{Issue: issue, updateDay: updateDay{Day: shown}}
		}
		if shown == found.Day {
			// Two records of one engineer can both count as today's. The later one is read first.
			if who := it.Attrs["engineer"]; !seen[who] {
				seen[who] = true
				found.Entries = append(found.Entries, entry)
			} else if !entry.NoChange && !displaced[who] {
				// The later update hides this change. It is still the last one if nobody shows a change.
				displaced[who] = true
				addChange(shown, entry)
			}
			return true
		}
		// Past the latest day. An earlier change is wanted only when nobody reported one there.
		if anyChange() || (change != nil && shown != change.Day) {
			return false
		}
		if !entry.NoChange {
			addChange(shown, entry)
		}
		return true
	})
	if err != nil || found == nil {
		return nil, err
	}
	byName := func(entries []updateEntry) {
		slices.SortStableFunc(entries, func(a, b updateEntry) int {
			return strings.Compare(strings.ToLower(a.Login), strings.ToLower(b.Login))
		})
	}
	byName(found.Entries)
	// A displaced change is not wanted when a shown entry, read after it, reports one.
	if change != nil && !anyChange() {
		byName(change.Entries)
		found.LastChange = change
	}
	return found, nil
}
