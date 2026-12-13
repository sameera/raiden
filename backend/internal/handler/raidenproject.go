package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The switch to a Raiden Project (epic #291, story #292; D1, D2). The choice is one Raiden-owned
// record in the repository's partition, which no sync replaces or deletes. Its presence means the
// repository is on a Raiden Project; it has no expiry and no off value. Switching writes this
// record and nothing else, in Raiden or in GitHub (G6, G10).

// planningKey is the planning choice record's sort key (D1). It is under no prefix a sync owns.
const planningKey = "planning"

// errNotSwitchable is the one fixed cause of every refused switch (G8).
var errNotSwitchable = &syncError{http.StatusForbidden, "not-switchable"}

const switchRepoQuery = `query SwitchRepo($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { databaseId viewerPermission owner { __typename } }
}`

// ownerIsUser says GitHub reports a user account as the repository's owner.
func ownerIsUser(typename string) bool { return typename == "User" }

// isSwitcher says the caller may switch a repository: a user-account owner and the maintain or
// admin role. Any other or unreadable answer is a refusal (D2, G4).
func isSwitcher(ownerType, permission string) bool {
	return ownerIsUser(ownerType) && isGoalEditor(permission)
}

// groomingSwitch refuses an unknown or missing origin and a request with no token before it reads
// Raiden's records or calls GitHub.
func (h *Handler) groomingSwitch(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
	if err := saveSwitch(ctx, gh, h.Store, in.Owner, in.Name); err != nil {
		slog.InfoContext(ctx, "switch failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]bool{"onRaiden": true}, cors)
}

// saveSwitch asks GitHub, as the caller, for the repository's identity, owner type and the
// caller's role, and saves the choice only when both answers allow it (D2). A repeat leaves the
// same single record (D1, G3).
func saveSwitch(ctx context.Context, gh *graphClient, records store.Records, owner, name string) *syncError {
	var repo struct {
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
			Owner            struct {
				Typename string `json:"__typename"`
			} `json:"owner"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, switchRepoQuery, map[string]any{"owner": owner, "name": name}, &repo)
	if fail != nil {
		return fail
	}
	if repo.Repository == nil {
		if onlyNotFoundAt(errs, "repository") {
			return errNotSwitchable
		}
		return errGitHub
	}
	if len(errs) > 0 || repo.Repository.DatabaseID <= 0 {
		return errGitHub
	}
	if !isSwitcher(repo.Repository.Owner.Typename, repo.Repository.ViewerPermission) {
		return errNotSwitchable
	}
	pk := "repo#" + strconv.FormatInt(repo.Repository.DatabaseID, 10)
	if err := records.Put(ctx, pk, store.Item{SK: planningKey, Attrs: map[string]string{"origin": "raiden", "choice": "raiden-project"}}); err != nil {
		slog.ErrorContext(ctx, "failed to write planning choice")
		return errStore
	}
	return nil
}

// The choice read (epic #291, story #294; D8, D9). It answers only whether the repository is on a
// Raiden Project. GitHub must first confirm that the caller can read the repository, so the answer
// is never given to a person who cannot see it. It reads one partition and writes nothing; it sends
// no GitHub project request. When Raiden's records cannot be read it fails and never answers "not on".
func (h *Handler) groomingChoice(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
	on, err := readChoice(ctx, gh, h.Store, in.Owner, in.Name)
	if err != nil {
		slog.InfoContext(ctx, "choice read failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]bool{"onRaiden": on}, cors)
}

func readChoice(ctx context.Context, gh *graphClient, records store.Records, owner, name string) (bool, *syncError) {
	var repo struct {
		Repository *struct {
			DatabaseID int64 `json:"databaseId"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, identityQuery, map[string]any{"owner": owner, "name": name}, &repo)
	if fail != nil {
		return false, fail
	}
	if repo.Repository == nil {
		if onlyNotFoundAt(errs, "repository") {
			return false, errCannotRead
		}
		return false, errGitHub
	}
	if len(errs) > 0 || repo.Repository.DatabaseID <= 0 {
		return false, errGitHub
	}
	items, err := records.Query(ctx, "repo#"+strconv.FormatInt(repo.Repository.DatabaseID, 10))
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return false, errStore
	}
	for _, it := range items {
		if it.SK == planningKey {
			return true, nil
		}
	}
	return false, nil
}
