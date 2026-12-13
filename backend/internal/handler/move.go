package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The move write (story #114, D1, D2; epic #149). It checks the caller's role and the issue's
// repository with the caller's token. Without a linked project it saves one issue's sprint
// assignment in the repository's partition. With one it writes the issue's iteration on the
// sync source, as the caller (epic #149, D1-D4).

const (
	assignPrefix = "assign#"
	// The attribute that marks an issue the lead put in the band for issues with no sprint.
	noSprintAttr = "none"
)

var (
	errNotMoveEditor = &syncError{http.StatusForbidden, "not-editor"}
	errUnknownIssue  = &syncError{http.StatusConflict, "unknown-issue"}
)

// assignKey is the sprint assignment record's sort key: GitHub's permanent identity for the issue
// behind the assignment prefix (D1).
func assignKey(issue string) string { return assignPrefix + issue }

const moveCheckQuery = `query MoveCheck($owner: String!, $name: String!, $issue: ID!) {
  repository(owner: $owner, name: $name) { databaseId viewerPermission }
  node(id: $issue) { ... on Issue { repository { databaseId } } }
}`

// groomingMove refuses an unknown or missing origin and a request with no token before it reads
// Raiden's records or calls GitHub (G33).
func (h *Handler) groomingMove(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Owner  string          `json:"owner"`
		Name   string          `json:"name"`
		Issue  string          `json:"issue"`
		Sprint json.RawMessage `json:"sprint"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || strings.TrimSpace(in.Issue) == "" || len(in.Sprint) == 0 {
		return failWith(errBadRequest, cors)
	}
	// The target is a sprint's identity, or null for the no-sprint mark.
	var sprint *string
	if err := json.Unmarshal(in.Sprint, &sprint); err != nil || (sprint != nil && *sprint == "") {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	github, wrote, err := saveMove(ctx, gh, h.Store, in.Owner, in.Name, in.Issue, sprint)
	if err != nil {
		slog.InfoContext(ctx, "move write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	answer := map[string]any{"issue": in.Issue, "sprint": sprint}
	if wrote {
		// D6: the issue's sprint in GitHub after the write, so the page can compare against it.
		answer["github"] = github
	}
	return authRespond(http.StatusOK, answer, cors)
}

// saveMove checks the caller's role and the issue, then the target against the repository's
// records. With a linked project it writes the issue's iteration to the sync source as the lead
// (epic #149, D1-D4); otherwise it writes one assignment record. It never deletes a record and
// never runs a sync. The answer's github value is the issue's new GitHub sprint, set only when
// GitHub was written.
func saveMove(ctx context.Context, gh *graphClient, records store.Records, owner, name, issue string, sprint *string) (*string, bool, *syncError) {
	var data struct {
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
		} `json:"repository"`
		Node *struct {
			Repository *struct {
				DatabaseID int64 `json:"databaseId"`
			} `json:"repository"`
		} `json:"node"`
	}
	errs, fail := gh.query(ctx, moveCheckQuery, map[string]any{"owner": owner, "name": name, "issue": issue}, &data)
	if fail != nil {
		return nil, false, fail
	}
	if data.Repository == nil {
		if onlyNotFoundAtAny(errs, "repository", "node") {
			return nil, false, errCannotRead
		}
		return nil, false, errGitHub
	}
	if data.Repository.DatabaseID <= 0 || (len(errs) > 0 && !onlyNotFoundAt(errs, "node")) {
		return nil, false, errGitHub
	}
	if !isGoalEditor(data.Repository.ViewerPermission) {
		return nil, false, errNotMoveEditor
	}
	// An issue the caller cannot see is refused (G27). An issue of another repository is checked
	// against the sprint project below, once the records are read (epic #206, D7).
	if data.Node == nil || data.Node.Repository == nil {
		return nil, false, errUnknownIssue
	}
	foreign := data.Node.Repository.DatabaseID != data.Repository.DatabaseID
	pk :="repo#" + strconv.FormatInt(data.Repository.DatabaseID, 10)
	items, err := records.Query(ctx, pk)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return nil, false, errStore
	}
	byKey := map[string]store.Item{}
	for _, it := range items {
		byKey[it.SK] = it
	}
	// The sync source the Grooming sync recorded: the only project and field a move may write (D2).
	var source *syncSource
	// Story #293, D4: on a Raiden Project the planning choice decides first. A recorded source is
	// ignored, so no project step runs and the move is saved in Raiden only.
	_, onRaiden := byKey[planningKey]
	if rec, ok := byKey[sourceKey]; ok && !onRaiden && rec.Attrs["project"] != "" && rec.Attrs["field"] != "" {
		source = &syncSource{Project: rec.Attrs["project"], Field: rec.Attrs["field"]}
	}
	if foreign {
		// D7, G15, G16: an issue of another repository is accepted only when it has an item in the
		// sprint project, where the iteration is written. Otherwise it is an unknown issue.
		if source == nil {
			return nil, false, errUnknownIssue
		}
		w := &iterationWrite{gh: gh, project: source.Project, field: source.Field, issue: issue}
		item, fail := w.item(ctx)
		if fail != nil {
			return nil, false, fail
		}
		if item == "" {
			return nil, false, errUnknownIssue
		}
	}
	attrs := map[string]string{noSprintAttr: "true"}
	projectSprint := ""
	if sprint != nil {
		rec, known := byKey[sprintPrefix+*sprint]
		if !known {
			return nil, false, errUnknownSprint
		}
		if rec.Attrs["origin"] == originGitHub {
			// A synced sprint is a target only as an iteration of the sync source's field (149:G5).
			if source == nil || rec.Attrs["field"] != source.Field || rec.Attrs["iteration"] == "" {
				return nil, false, errUnknownSprint
			}
			projectSprint = rec.Attrs["iteration"]
		}
		attrs = map[string]string{"sprint": *sprint}
	}
	if source != nil {
		w := &iterationWrite{gh: gh, project: source.Project, field: source.Field, issue: issue}
		if projectSprint != "" {
			// D3: a move into a project sprint writes GitHub only; Raiden saves nothing.
			if fail := w.set(ctx, projectSprint); fail != nil {
				return nil, false, fail
			}
			return sprint, true, nil
		}
		// D2, D4: no sprint or a Raiden sprint clears the iteration first.
		if fail := w.clear(ctx); fail != nil {
			return nil, false, fail
		}
	}
	if err := records.Put(ctx, pk, store.Item{SK: assignKey(issue), Attrs: attrs}); err != nil {
		slog.ErrorContext(ctx, "failed to write sprint assignment record")
		return nil, false, errStore
	}
	return nil, source != nil, nil
}

// onlyNotFoundAtAny says every error is GitHub hiding one of the named top-level fields.
func onlyNotFoundAtAny(errs []graphError, fields ...string) bool {
	for _, e := range errs {
		if e.Type != "NOT_FOUND" || len(e.Path) == 0 {
			return false
		}
		hit := false
		for _, f := range fields {
			if e.Path[0] == f {
				hit = true
			}
		}
		if !hit {
			return false
		}
	}
	return true
}

// assignmentsAnswer lists every sprint assignment record of the partition, in key order. A nil
// sprint is the no-sprint mark (D3).
func assignmentsAnswer(keys []string, items map[string]store.Item) []map[string]any {
	out := []map[string]any{}
	for _, sk := range keys {
		if !strings.HasPrefix(sk, assignPrefix) {
			continue
		}
		attrs := items[sk].Attrs
		var sprint any
		if attrs[noSprintAttr] != "true" {
			if attrs["sprint"] == "" {
				continue
			}
			sprint = attrs["sprint"]
		}
		out = append(out, map[string]any{"issue": strings.TrimPrefix(sk, assignPrefix), "sprint": sprint})
	}
	return out
}
