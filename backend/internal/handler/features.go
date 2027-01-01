package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"

	"github.com/aws/aws-lambda-go/events"
)

// The request for a repository's feature graph (epic #444, story #445; D8). It reads the
// repository and then its newest commit as the caller, and says when Raiden may not read the
// repository's files. No graph is built or kept yet, so with file access a build is due.

const (
	stateBuildDue          = "build-due"
	stateMissingFileAccess = "missing-file-access"
)

func (h *Handler) featuresGraph(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
	state, fail := graphState(ctx, gh, in.Owner, in.Name)
	if fail != nil {
		slog.InfoContext(ctx, "feature graph request failed", "request_id", req.RequestContext.RequestID, "cause", fail.cause)
		return failWith(fail, cors)
	}
	return authRespond(http.StatusOK, map[string]string{"state": state}, cors)
}

func graphState(ctx context.Context, gh *graphClient, owner, name string) (string, *syncError) {
	repo, fail := readFeatureRepo(ctx, gh, owner, name)
	if fail != nil {
		return "", fail
	}
	switch _, fail := readNewestCommit(ctx, gh, owner, name, repo.Branch); fail {
	case nil:
		return stateBuildDue, nil
	case errFileAccess:
		return stateMissingFileAccess, nil
	default:
		return "", fail
	}
}
