package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The Grooming sync (D1-D4). It reads GitHub as the caller, with the caller's token, updates the
// synced records of the repository's partition and returns the whole partition. The token lives
// in this request only: it is never stored, logged or returned (G2).

const (
	originGitHub    = "github"
	sourceKey       = "source"
	sprintPrefix    = "sprint#"
	milestonePrefix = "milestone#"
	maxPages        = 100
)

var namePart = regexp.MustCompile(`^[A-Za-z0-9_.-]+$`)

// syncError is a failure with the status and the fixed cause the browser gets.
type syncError struct {
	status int
	cause  string
}

func (e *syncError) Error() string { return e.cause }

var (
	errRejected      = &syncError{http.StatusUnauthorized, "rejected-credentials"}
	errCannotRead    = &syncError{http.StatusForbidden, "cannot-read"}
	errProjectHidden = &syncError{http.StatusForbidden, "project-unreadable"}
	errRateLimit     = &syncError{http.StatusTooManyRequests, "rate-limit"}
	errGitHub        = &syncError{http.StatusBadGateway, "github-unavailable"}
	errStore         = &syncError{http.StatusServiceUnavailable, "store-unavailable"}
	errBadRequest    = &syncError{http.StatusBadRequest, "bad request"}
	errTokenRequired = &syncError{http.StatusUnauthorized, "token required"}
	errOriginRefused = &syncError{http.StatusForbidden, "origin not allowed"}
)

// dataCors answers the data routes only for the configured origins. The token header is allowed,
// because the browser sends the lead's token on each data request (D1, D13).
func (a *AuthConfig) dataCors(origin string) map[string]string {
	if origin == "" || !contains(a.AllowedOrigins, origin) {
		return nil
	}
	return map[string]string{
		"access-control-allow-origin":  origin,
		"access-control-allow-methods": "POST, OPTIONS",
		"access-control-allow-headers": "content-type, authorization",
		"vary":                         "origin",
	}
}

func bearer(req events.APIGatewayV2HTTPRequest) string {
	v := header(req, "authorization")
	if len(v) > 7 && strings.EqualFold(v[:7], "bearer ") {
		return strings.TrimSpace(v[7:])
	}
	return ""
}

func failWith(e *syncError, cors map[string]string) events.APIGatewayV2HTTPResponse {
	return authRespond(e.status, map[string]string{"error": e.cause}, cors)
}

// groomingSync refuses an unknown or missing origin and a request with no token before it reads
// Raiden's records or calls GitHub (G3).
func (h *Handler) groomingSync(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Owner string `json:"owner"`
		Name  string `json:"name"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	answer, err := runGroomingSync(ctx, gh, h.Store, in.Owner, in.Name)
	if err != nil {
		slog.InfoContext(ctx, "grooming sync failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, answer, cors)
}

// graphClient sends requests to GitHub's API with the caller's token.
type graphClient struct {
	api   string
	http  *http.Client
	token string
}

type graphError struct {
	Type string `json:"type"`
	Path []any  `json:"path"`
}

func (g *graphClient) query(ctx context.Context, query string, vars map[string]any, out any) ([]graphError, *syncError) {
	body, _ := json.Marshal(map[string]any{"query": query, "variables": vars})
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, g.api+"/graphql", bytes.NewReader(body))
	if err != nil {
		return nil, errGitHub
	}
	r.Header.Set("authorization", "Bearer "+g.token)
	r.Header.Set("content-type", "application/json")
	r.Header.Set("accept", "application/vnd.github+json")
	res, err := g.http.Do(r)
	if err != nil {
		slog.WarnContext(ctx, "GitHub GraphQL request failed")
		return nil, errGitHub
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return nil, errGitHub
	}
	switch {
	case res.StatusCode == http.StatusUnauthorized:
		return nil, errRejected
	case res.StatusCode == http.StatusTooManyRequests ||
		(res.StatusCode == http.StatusForbidden && (res.Header.Get("x-ratelimit-remaining") == "0" || res.Header.Get("retry-after") != "")):
		return nil, errRateLimit
	case res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusNotFound:
		return nil, errCannotRead
	case res.StatusCode != http.StatusOK:
		return nil, errGitHub
	}
	var envelope struct {
		Data   json.RawMessage `json:"data"`
		Errors []graphError    `json:"errors"`
	}
	if json.Unmarshal(raw, &envelope) != nil {
		return nil, errGitHub
	}
	for _, e := range envelope.Errors {
		if e.Type == "RATE_LIMITED" {
			return nil, errRateLimit
		}
	}
	if len(envelope.Data) == 0 || string(envelope.Data) == "null" || json.Unmarshal(envelope.Data, out) != nil {
		if len(envelope.Errors) > 0 {
			return envelope.Errors, nil
		}
		return nil, errGitHub
	}
	return envelope.Errors, nil
}

// onlyNotFoundAt says every error is GitHub hiding the named top-level field from the caller.
func onlyNotFoundAt(errs []graphError, field string) bool {
	for _, e := range errs {
		if e.Type != "NOT_FOUND" || len(e.Path) == 0 || e.Path[0] != field {
			return false
		}
	}
	return true
}

// The identity read and the linked-projects read are separate requests (D4), so GitHub's refusal
// of the project list never hides the identity, the owner type or the role.
const identityQuery = `query Identity($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { databaseId viewerPermission owner { __typename } }
}`

const projectsQuery = `query Projects($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    projectsV2(first: 100) {
      nodes { id createdAt fields(first: 100) { nodes { ... on ProjectV2IterationField { id createdAt } } } }
    }
  }
}`

// refusedAtProjects says every error is GitHub refusing the caller the linked-projects list: a
// forbidden, not-found or missing-permission answer (R1).
func refusedAtProjects(errs []graphError) bool {
	for _, e := range errs {
		switch e.Type {
		case "FORBIDDEN", "NOT_FOUND", "INSUFFICIENT_SCOPES":
		default:
			return false
		}
	}
	return true
}

// readProjects reads the repository's linked projects. For a personal repository, GitHub's refusal
// of the list, or no list at all, is no linked project. Any other error still fails the load, and
// an organization repository fails on every error as it did before (R1).
func readProjects(ctx context.Context, gh *graphClient, owner, name string, personal bool) ([]linkedProject, *syncError) {
	var data struct {
		Repository *struct {
			ProjectsV2 struct {
				Nodes []linkedProject `json:"nodes"`
			} `json:"projectsV2"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, projectsQuery, map[string]any{"owner": owner, "name": name}, &data)
	if fail != nil {
		if personal && fail == errCannotRead {
			return nil, nil
		}
		return nil, fail
	}
	if data.Repository == nil {
		if personal && refusedAtProjects(errs) {
			return nil, nil
		}
		if onlyNotFoundAt(errs, "repository") {
			return nil, errCannotRead
		}
		return nil, errGitHub
	}
	if len(errs) > 0 {
		if personal && refusedAtProjects(errs) {
			return nil, nil
		}
		return nil, errGitHub
	}
	return data.Repository.ProjectsV2.Nodes, nil
}

const sourceQuery = `query Source($id: ID!) { node(id: $id) { ... on ProjectV2 { id } } }`

const iterationsQuery = `query Iterations($id: ID!) {
  node(id: $id) {
    ... on ProjectV2IterationField {
      id
      name
      configuration {
        iterations { id title startDate duration }
        completedIterations { id title startDate duration }
      }
    }
  }
}`

const milestonesQuery = `query Milestones($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    milestones(first: 100, after: $cursor, states: [OPEN, CLOSED]) {
      pageInfo { hasNextPage endCursor }
      nodes { id number title dueOn description state closedAt }
    }
  }
}`

// milestoneRecord is a milestone as a synced record. The sync and the milestone create both write
// this form, so a sync after a create finds nothing to change (epic #214, D7).
// closed is the moment GitHub closed the milestone, or "" for a milestone that is open (epic #264,
// D3): an open or reopened milestone carries none, whatever GitHub reports.
func milestoneRecord(id string, number int, title, due, description, state, closed string) store.Item {
	if state != "CLOSED" {
		closed = ""
	}
	return store.Item{SK: milestonePrefix + id, Attrs: map[string]string{
		"origin": originGitHub, "number": strconv.Itoa(number), "title": title, "due": due,
		"description": description, "state": state, "closed": closed,
	}}
}

// milestoneAnswer is a milestone record as the page reads it.
func milestoneAnswer(it store.Item) map[string]any {
	number, _ := strconv.Atoi(it.Attrs["number"])
	return map[string]any{
		"id": strings.TrimPrefix(it.SK, milestonePrefix), "number": number, "title": it.Attrs["title"], "due": it.Attrs["due"],
		"description": it.Attrs["description"], "state": it.Attrs["state"], "closed": it.Attrs["closed"], "origin": origin(it.Attrs),
	}
}

// readMilestones reads every milestone, open and closed, page by page, as milestone records (D4).
func readMilestones(ctx context.Context, gh *graphClient, owner, name string) ([]store.Item, *syncError) {
	var out []store.Item
	var cursor any
	for page := 0; page < maxPages; page++ {
		var data struct {
			Repository *struct {
				Milestones struct {
					PageInfo struct {
						HasNextPage bool   `json:"hasNextPage"`
						EndCursor   string `json:"endCursor"`
					} `json:"pageInfo"`
					Nodes []struct {
						ID          string  `json:"id"`
						Number      int     `json:"number"`
						Title       string  `json:"title"`
						DueOn       *string `json:"dueOn"`
						Description *string `json:"description"`
						State       string  `json:"state"`
						ClosedAt    *string `json:"closedAt"`
					} `json:"nodes"`
				} `json:"milestones"`
			} `json:"repository"`
		}
		errs, fail := gh.query(ctx, milestonesQuery, map[string]any{"owner": owner, "name": name, "cursor": cursor}, &data)
		if fail != nil {
			return nil, fail
		}
		if data.Repository == nil {
			if onlyNotFoundAt(errs, "repository") {
				return nil, errCannotRead
			}
			return nil, errGitHub
		}
		if len(errs) > 0 {
			return nil, errGitHub
		}
		for _, m := range data.Repository.Milestones.Nodes {
			if m.ID == "" || m.Number <= 0 {
				return nil, errGitHub
			}
			due, description, closed := "", "", ""
			if m.DueOn != nil {
				due = *m.DueOn
			}
			if m.Description != nil {
				description = *m.Description
			}
			if m.ClosedAt != nil {
				closed = *m.ClosedAt
			}
			out = append(out, milestoneRecord(m.ID, m.Number, m.Title, due, description, m.State, closed))
		}
		info := data.Repository.Milestones.PageInfo
		if !info.HasNextPage {
			return out, nil
		}
		if info.EndCursor == "" {
			return nil, errGitHub
		}
		cursor = info.EndCursor
	}
	return nil, errGitHub
}

type linkedProject struct {
	ID        string `json:"id"`
	CreatedAt string `json:"createdAt"`
	Fields    struct {
		Nodes []struct {
			ID        string `json:"id"`
			CreatedAt string `json:"createdAt"`
		} `json:"nodes"`
	} `json:"fields"`
}

type iteration struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	StartDate string `json:"startDate"`
	Duration  int    `json:"duration"`
}

// iterationFields lists a project's iteration fields, earliest created first.
func (p linkedProject) iterationFields() []string {
	type f struct{ id, created string }
	var list []f
	for _, n := range p.Fields.Nodes {
		if n.ID != "" {
			list = append(list, f{n.ID, n.CreatedAt})
		}
	}
	sort.SliceStable(list, func(i, j int) bool {
		if list[i].created != list[j].created {
			return list[i].created < list[j].created
		}
		return list[i].id < list[j].id
	})
	out := make([]string, len(list))
	for i, x := range list {
		out[i] = x.id
	}
	return out
}

// syncSource is the project and iteration field that supply sprints (D3). FieldName is the
// field's current name, read live with its iterations and never stored, so the page can filter
// the project's items by sprint.
type syncSource struct {
	Project   string `json:"project"`
	Field     string `json:"field"`
	FieldName string `json:"fieldName,omitempty"`
}

// pickSource takes the earliest-created linked project the caller can read that has an iteration
// field, and its earliest-created iteration field (D3).
func pickSource(projects []linkedProject) *syncSource {
	sorted := append([]linkedProject(nil), projects...)
	sort.SliceStable(sorted, func(i, j int) bool {
		if sorted[i].CreatedAt != sorted[j].CreatedAt {
			return sorted[i].CreatedAt < sorted[j].CreatedAt
		}
		return sorted[i].ID < sorted[j].ID
	})
	for _, p := range sorted {
		if fields := p.iterationFields(); len(fields) > 0 {
			return &syncSource{Project: p.ID, Field: fields[0]}
		}
	}
	return nil
}

// pickBacklogProject names the project the backlog lists (D1): the sprint project when one
// exists, otherwise the earliest-created linked project the caller can read, otherwise "". The
// linked list holds only projects the caller can read. One rule here keeps the backlog and the
// sprints on the same project (G2, G3).
func pickBacklogProject(source *syncSource, projects []linkedProject) string {
	if source != nil {
		return source.Project
	}
	best := -1
	for i, p := range projects {
		if p.ID == "" {
			continue
		}
		if best < 0 || p.CreatedAt < projects[best].CreatedAt ||
			(p.CreatedAt == projects[best].CreatedAt && p.ID < projects[best].ID) {
			best = i
		}
	}
	if best < 0 {
		return ""
	}
	return projects[best].ID
}

func (s *syncSource) stillLinked(projects []linkedProject) bool {
	for _, p := range projects {
		if p.ID != s.Project {
			continue
		}
		for _, f := range p.iterationFields() {
			if f == s.Field {
				return true
			}
		}
	}
	return false
}

// lastDay is an iteration's last day: its start plus its duration in days, less one.
func lastDay(start string, days int) (string, bool) {
	t, err := time.Parse("2006-01-02", start)
	if err != nil || days < 1 {
		return "", false
	}
	return t.AddDate(0, 0, days-1).Format("2006-01-02"), true
}

// iterationRecord is an iteration as a synced sprint record. The sync and the iteration create
// both write this form, so a sync after a create finds nothing to change (epic #214, D7).
func iterationRecord(field string, it iteration, end string) store.Item {
	return store.Item{SK: sprintPrefix + field + "#" + it.ID, Attrs: map[string]string{
		"origin": originGitHub, "field": field, "iteration": it.ID, "name": it.Title, "start": it.StartDate, "end": end,
	}}
}

// sprintAnswerOf is a sprint record as the page reads it.
func sprintAnswerOf(it store.Item) map[string]string {
	return map[string]string{
		"id": strings.TrimPrefix(it.SK, sprintPrefix), "field": it.Attrs["field"], "iteration": it.Attrs["iteration"],
		"name": it.Attrs["name"], "start": it.Attrs["start"], "end": it.Attrs["end"], "origin": origin(it.Attrs),
	}
}

// readSprints reads every active and completed iteration of the source field as sprint records,
// and sets the source's field name from the same read.
func readSprints(ctx context.Context, gh *graphClient, src *syncSource) ([]store.Item, *syncError) {
	var data struct {
		Node *struct {
			ID            string `json:"id"`
			Name          string `json:"name"`
			Configuration struct {
				Iterations          []iteration `json:"iterations"`
				CompletedIterations []iteration `json:"completedIterations"`
			} `json:"configuration"`
		} `json:"node"`
	}
	errs, fail := gh.query(ctx, iterationsQuery, map[string]any{"id": src.Field}, &data)
	if fail != nil {
		return nil, fail
	}
	if len(errs) > 0 || data.Node == nil || data.Node.ID != src.Field {
		return nil, errGitHub
	}
	src.FieldName = data.Node.Name
	var out []store.Item
	all := append(append([]iteration{}, data.Node.Configuration.CompletedIterations...), data.Node.Configuration.Iterations...)
	for _, it := range all {
		end, ok := lastDay(it.StartDate, it.Duration)
		if !ok || it.ID == "" {
			return nil, errGitHub
		}
		out = append(out, iterationRecord(src.Field, it, end))
	}
	return out, nil
}

// syncPlan is the writes one sync makes. A sync creates, changes or deletes only records marked
// as synced, under the prefixes it owns. It never touches a Raiden-owned record or a record keyed
// to a sprint or an issue (D2, D4, G10, G17).
type syncPlan struct {
	puts    []store.Item
	deletes []string
}

func sameAttrs(a, b map[string]string) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if b[k] != v {
			return false
		}
	}
	return true
}

func (p *syncPlan) reconcile(existing map[string]store.Item, prefix string, desired []store.Item) {
	want := map[string]bool{}
	for _, it := range desired {
		want[it.SK] = true
		if old, ok := existing[it.SK]; ok && old.Attrs["origin"] != originGitHub {
			continue
		} else if ok && sameAttrs(old.Attrs, it.Attrs) {
			continue
		}
		p.puts = append(p.puts, it)
	}
	keys := make([]string, 0, len(existing))
	for sk := range existing {
		keys = append(keys, sk)
	}
	sort.Strings(keys)
	for _, sk := range keys {
		if strings.HasPrefix(sk, prefix) && existing[sk].Attrs["origin"] == originGitHub && !want[sk] {
			p.deletes = append(p.deletes, sk)
		}
	}
}

// pickRecordedSource keeps a recorded sync source when it is still linked or readable, and picks
// again otherwise (D3). A caller who cannot read it changes nothing (G14). A caller who can read it
// and finds it unlinked, or without the field, clears the pick and picks again.
func pickRecordedSource(ctx context.Context, gh *graphClient, existing map[string]store.Item, projects []linkedProject) (*syncSource, *syncError) {
	rec, ok := existing[sourceKey]
	if !ok || rec.Attrs["project"] == "" || rec.Attrs["field"] == "" {
		return pickSource(projects), nil
	}
	recorded := &syncSource{Project: rec.Attrs["project"], Field: rec.Attrs["field"]}
	if recorded.stillLinked(projects) {
		return recorded, nil
	}
	var node struct {
		Node *struct {
			ID string `json:"id"`
		} `json:"node"`
	}
	errs, fail := gh.query(ctx, sourceQuery, map[string]any{"id": recorded.Project}, &node)
	if fail != nil {
		return nil, fail
	}
	if node.Node == nil || node.Node.ID != recorded.Project {
		if onlyNotFoundAt(errs, "node") {
			return nil, errProjectHidden
		}
		return nil, errGitHub
	}
	return pickSource(projects), nil
}

func runGroomingSync(ctx context.Context, gh *graphClient, records store.Records, owner, name string) (map[string]any, *syncError) {
	var repo struct {
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
			Owner            struct {
				Typename string `json:"__typename"`
			} `json:"owner"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, identityQuery, map[string]any{"owner": owner, "name": name}, &repo)
	if fail != nil {
		return nil, fail
	}
	// GitHub refuses the caller for the repository: no record is read or written (G4).
	if repo.Repository == nil {
		if onlyNotFoundAt(errs, "repository") {
			return nil, errCannotRead
		}
		return nil, errGitHub
	}
	if len(errs) > 0 || repo.Repository.DatabaseID <= 0 {
		return nil, errGitHub
	}
	ownerUser := ownerIsUser(repo.Repository.Owner.Typename)
	pk := "repo#" + strconv.FormatInt(repo.Repository.DatabaseID, 10)

	items, err := records.Query(ctx, pk)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return nil, errStore
	}
	existing := map[string]store.Item{}
	for _, it := range items {
		existing[it.SK] = it
	}

	_, onRaiden := existing[planningKey]

	// Story #293, D4, D5: on a Raiden Project no project step runs. The saved choice is read before
	// any project request, a recorded sync source is ignored, and no sprint or source record is
	// added, changed or deleted.
	var projects []linkedProject
	var source *syncSource
	var sprints []store.Item
	if !onRaiden {
		projects, fail = readProjects(ctx, gh, owner, name, ownerUser)
		if fail != nil {
			return nil, fail
		}
		source, fail = pickRecordedSource(ctx, gh, existing, projects)
		if fail != nil {
			return nil, fail
		}
		if source != nil {
			if sprints, fail = readSprints(ctx, gh, source); fail != nil {
				return nil, fail
			}
		}
	}

	milestones, fail := readMilestones(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}

	plan := &syncPlan{}
	if !onRaiden {
		if source == nil {
			if _, ok := existing[sourceKey]; ok {
				plan.deletes = append(plan.deletes, sourceKey)
			}
		} else {
			plan.reconcile(existing, sourceKey, []store.Item{{SK: sourceKey, Attrs: map[string]string{
				"origin": originGitHub, "project": source.Project, "field": source.Field,
			}}})
		}
		plan.reconcile(existing, sprintPrefix, sprints)
	}
	plan.reconcile(existing, milestonePrefix, milestones)

	// Answer only after every write succeeded.
	for _, it := range plan.puts {
		if err := records.Put(ctx, pk, it); err != nil {
			slog.ErrorContext(ctx, "failed to write synced record")
			return nil, errStore
		}
		existing[it.SK] = it
	}
	for _, sk := range plan.deletes {
		if err := records.Delete(ctx, pk, sk); err != nil {
			slog.ErrorContext(ctx, "failed to delete synced record")
			return nil, errStore
		}
		delete(existing, sk)
	}
	slog.DebugContext(ctx, "grooming sync done", "writes", len(plan.puts), "deletes", len(plan.deletes))
	answer := partitionAnswer(repo.Repository.DatabaseID, source, existing, onRaiden)
	// D1: the backlog's project is named here, by the one rule, and nowhere else (G4).
	answer["backlogProject"] = nil
	if id := pickBacklogProject(source, projects); id != "" {
		answer["backlogProject"] = id
	}
	// D3: the may-edit flag comes from the repository read the sync already made.
	answer["mayEdit"] = isGoalEditor(repo.Repository.ViewerPermission)
	// Story #292, D3: who owns the repository and whether it is on a Raiden Project decide whether
	// the page shows the red banner and its button.
	answer["ownerUser"] = ownerUser
	answer["onRaiden"] = onRaiden
	return answer, nil
}

func origin(attrs map[string]string) string {
	if attrs["origin"] == originGitHub {
		return originGitHub
	}
	return "raiden"
}

// partitionAnswer is the whole partition the page needs: the sync source, every sprint and
// milestone record, synced or Raiden-owned, every sprint goal (D2), and every sprint assignment
// (story #114, D3).
func partitionAnswer(repoID int64, source *syncSource, items map[string]store.Item, onRaiden bool) map[string]any {
	keys := make([]string, 0, len(items))
	for sk := range items {
		keys = append(keys, sk)
	}
	sort.Strings(keys)
	// Story #293, D4, D5: on a Raiden Project a leftover synced sprint stays stored but is not
	// shown, and neither is its goal.
	hidden := func(sprintSK string) bool {
		return onRaiden && items[sprintSK].Attrs["origin"] == originGitHub
	}
	sprints := []map[string]string{}
	for _, sk := range keys {
		it := items[sk]
		if strings.HasPrefix(sk, sprintPrefix) && !hidden(sk) {
			sprints = append(sprints, sprintAnswerOf(it))
		}
	}
	milestones := []map[string]any{}
	for _, sk := range keys {
		it := items[sk]
		if strings.HasPrefix(sk, milestonePrefix) {
			milestones = append(milestones, milestoneAnswer(it))
		}
	}
	goals := []map[string]string{}
	for _, sk := range keys {
		if strings.HasPrefix(sk, goalPrefix+sprintPrefix) && !hidden(strings.TrimPrefix(sk, goalPrefix)) {
			goals = append(goals, map[string]string{"sprint": strings.TrimPrefix(sk, goalPrefix+sprintPrefix), "text": items[sk].Attrs["text"]})
		}
	}
	answer := map[string]any{"repository": repoID, "source": nil, "sprints": sprints, "milestones": milestones, "goals": goals,
		"assignments": assignmentsAnswer(keys, items), "orders": ordersAnswer(items), "placements": placementsAnswer(keys, items, hidden),
		"objectives": objectivesAnswer(items), "objectiveLimit": objectiveLimitOf(items)}
	if source != nil {
		answer["source"] = source
	}
	return answer
}
