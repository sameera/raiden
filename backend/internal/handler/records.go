package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"strconv"
	"strings"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The sprint-records check (epic #337, story #339; D4). The web view sends the repositories the
// person can reach. GitHub, read with the caller's token, confirms each one and gives its permanent
// identity. Only then does the check read that repository's partition, and it answers with the
// confirmed repositories that hold a sprint record their own Grooming page would show. A repository
// GitHub does not return is never looked up in Raiden's records, so the answer cannot reveal
// whether an unreadable repository has records (G6). The check writes nothing.

const (
	// Repositories confirmed in one GitHub request (D4).
	confirmBatch = 100
	// The most repositories one check accepts.
	maxRecordsRepos = 2000
)

type repoRef struct {
	Owner string `json:"owner"`
	Name  string `json:"name"`
}

func validRef(r repoRef) bool {
	return namePart.MatchString(r.Owner) && namePart.MatchString(r.Name) && r.Owner != ".." && r.Name != ".."
}

func (h *Handler) groomingRecords(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Repositories []repoRef `json:"repositories"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || len(in.Repositories) > maxRecordsRepos {
		return failWith(errBadRequest, cors)
	}
	seen := map[repoRef]bool{}
	var refs []repoRef
	for _, r := range in.Repositories {
		if !validRef(r) {
			return failWith(errBadRequest, cors)
		}
		if !seen[r] {
			seen[r] = true
			refs = append(refs, r)
		}
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	found, err := readSprintRecords(ctx, gh, h.Store, refs)
	if err != nil {
		slog.InfoContext(ctx, "sprint records check failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"repositories": found}, cors)
}

type confirmedRepo struct {
	DatabaseID int64  `json:"databaseId"`
	Name       string `json:"name"`
	Owner      struct {
		Login string `json:"login"`
	} `json:"owner"`
}

// confirmQuery asks GitHub for each repository by alias. GitHub answers null, with a NOT_FOUND
// error at the alias, for one the caller cannot read.
func confirmQuery(n int) (string, map[string]any) {
	var decl, body strings.Builder
	vars := map[string]any{}
	for i := 0; i < n; i++ {
		if i > 0 {
			decl.WriteString(", ")
		}
		fmt.Fprintf(&decl, "$o%d: String!, $n%d: String!", i, i)
		fmt.Fprintf(&body, "  r%d: repository(owner: $o%d, name: $n%d) { databaseId name owner { login } }\n", i, i, i)
	}
	return "query Confirm(" + decl.String() + ") {\n" + body.String() + "}", vars
}

// onlyNotFoundAtAliases says every error is GitHub hiding one of the aliased repositories.
func onlyNotFoundAtAliases(errs []graphError) bool {
	for _, e := range errs {
		if e.Type != "NOT_FOUND" || len(e.Path) == 0 {
			return false
		}
		alias, ok := e.Path[0].(string)
		if !ok || !strings.HasPrefix(alias, "r") {
			return false
		}
	}
	return true
}

func confirmRepos(ctx context.Context, gh *graphClient, refs []repoRef) ([]confirmedRepo, *syncError) {
	var out []confirmedRepo
	for start := 0; start < len(refs); start += confirmBatch {
		end := start + confirmBatch
		if end > len(refs) {
			end = len(refs)
		}
		batch := refs[start:end]
		query, vars := confirmQuery(len(batch))
		for i, r := range batch {
			vars["o"+strconv.Itoa(i)] = r.Owner
			vars["n"+strconv.Itoa(i)] = r.Name
		}
		var data map[string]*confirmedRepo
		errs, fail := gh.query(ctx, query, vars, &data)
		if fail != nil {
			return nil, fail
		}
		if data == nil || !onlyNotFoundAtAliases(errs) {
			return nil, errGitHub
		}
		for i := range batch {
			if r := data["r"+strconv.Itoa(i)]; r != nil && r.DatabaseID > 0 {
				out = append(out, *r)
			}
		}
	}
	return out, nil
}

// holdsSprint says the partition has a sprint record its own page would show: a Raiden-owned one,
// or a synced one on a repository that is not on a Raiden Project (story #293, D4, D5).
func holdsSprint(items []store.Item) bool {
	onRaiden := false
	for _, it := range items {
		if it.SK == planningKey {
			onRaiden = true
		}
	}
	for _, it := range items {
		if strings.HasPrefix(it.SK, sprintPrefix) && !(onRaiden && it.Attrs["origin"] == originGitHub) {
			return true
		}
	}
	return false
}

func readSprintRecords(ctx context.Context, gh *graphClient, records store.Records, refs []repoRef) ([]repoRef, *syncError) {
	confirmed, fail := confirmRepos(ctx, gh, refs)
	if fail != nil {
		return nil, fail
	}
	found := []repoRef{}
	seen := map[int64]bool{}
	for _, c := range confirmed {
		if seen[c.DatabaseID] {
			continue
		}
		seen[c.DatabaseID] = true
		items, err := records.Query(ctx, "repo#"+strconv.FormatInt(c.DatabaseID, 10))
		if err != nil {
			slog.ErrorContext(ctx, "failed to read repository partition")
			return nil, errStore
		}
		if holdsSprint(items) {
			found = append(found, repoRef{Owner: c.Owner.Login, Name: c.Name})
		}
	}
	sort.Slice(found, func(i, j int) bool {
		if found[i].Owner != found[j].Owner {
			return found[i].Owner < found[j].Owner
		}
		return found[i].Name < found[j].Name
	})
	return found, nil
}
