package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/aws/aws-lambda-go/events"
)

// The request for a repository's feature graph (epic #444, stories #445 and #446; D4, D7, D8).
// GitHub is asked, as the caller, whether they can read the repository before any record of the
// graph is read. An opening returns the kept graph, says whether a build is due and saves nothing.
// A request with "build" set builds the graph when one is due.

const (
	stateCurrent           = "current"
	stateBuildDue          = "build-due"
	stateBuilding          = "building"
	stateMissingFileAccess = "missing-file-access"
	stateMissingPullAccess = "missing-pull-request-access"
	stateNothing           = "nothing-to-show"
	stateCheckFailed       = "check-failed"
)

// graphAnswer is what an opening or a build answers.
type graphAnswer struct {
	State string `json:"state"`
	// Set when a build found pull request access missing too, beside file access.
	AlsoMissing string          `json:"alsoMissing,omitempty"`
	Graph       json.RawMessage `json:"graph,omitempty"`
}

func accessAnswer(graph json.RawMessage, files, pulls bool) graphAnswer {
	switch {
	case files && pulls:
		return graphAnswer{State: stateMissingFileAccess, AlsoMissing: "pull-request-access", Graph: graph}
	case files:
		return graphAnswer{State: stateMissingFileAccess, Graph: graph}
	}
	return graphAnswer{State: stateMissingPullAccess, Graph: graph}
}

func (a graphAnswer) compressed() (string, error) {
	text, err := json.Marshal(a)
	if err != nil {
		return "", err
	}
	return compressed(text)
}

// respond sends an answer that carries a graph compressed.
func (a graphAnswer) respond(cors map[string]string) events.APIGatewayV2HTTPResponse {
	if a.Graph == nil {
		return authRespond(http.StatusOK, a, cors)
	}
	body, err := a.compressed()
	if err != nil {
		return failWith(errStore, cors)
	}
	res := authRespond(http.StatusOK, struct{}{}, cors)
	res.Headers["content-encoding"] = "gzip"
	res.Body, res.IsBase64Encoded = body, true
	return res
}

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
		Build bool   `json:"build"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	var answer graphAnswer
	var fail *syncError
	if in.Build {
		answer, fail = h.buildGraph(ctx, gh, in.Owner, in.Name)
	} else {
		answer, fail = h.openGraph(ctx, gh, in.Owner, in.Name)
	}
	if fail != nil {
		slog.InfoContext(ctx, "feature graph request failed", "request_id", req.RequestContext.RequestID, "cause", fail.cause)
		return failWith(fail, cors)
	}
	return answer.respond(cors)
}

// graphFor reads the repository as the caller and only then names its graph partition.
func (h *Handler) graphFor(ctx context.Context, gh *graphClient, owner, name string) (*graphBuild, *syncError) {
	repo, fail := readFeatureRepo(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}
	kept := graphStore{records: h.Store, pk: graphPartition + strconv.FormatInt(repo.ID, 10)}
	return newGraphBuild(gh, kept, owner, name, repo.Branch), nil
}

// openGraph gives the kept graph and its state. It saves nothing.
func (h *Handler) openGraph(ctx context.Context, gh *graphClient, owner, name string) (graphAnswer, *syncError) {
	b, fail := h.graphFor(ctx, gh, owner, name)
	if fail != nil {
		return graphAnswer{}, fail
	}
	record, graph, fail := b.read(ctx)
	switch {
	case fail != nil:
		return graphAnswer{}, fail
	case record.claimedByOther(b.id):
		return graphAnswer{State: stateBuilding, Graph: graph}, nil
	case graph != nil:
		return b.opened(ctx, record, graph), nil
	}
	// With no graph kept, the build finds and names every missing access.
	return graphAnswer{State: stateBuildDue}, nil
}

// opened answers an opening that has a kept graph, which shows whatever the check gives.
func (b *graphBuild) opened(ctx context.Context, record currentRecord, graph json.RawMessage) graphAnswer {
	due, _, fail := b.check(ctx, record)
	switch {
	case fail == errFileAccess:
		return accessAnswer(graph, true, false)
	case fail == errPullAccess:
		return accessAnswer(graph, false, true)
	case fail != nil:
		slog.InfoContext(ctx, "failed to check for newer distill merges", "cause", fail.cause)
		return graphAnswer{State: stateCheckFailed, Graph: graph}
	case due:
		return graphAnswer{State: stateBuildDue, Graph: graph}
	}
	return graphAnswer{State: stateCurrent, Graph: graph}
}

func (h *Handler) buildGraph(ctx context.Context, gh *graphClient, owner, name string) (graphAnswer, *syncError) {
	start := time.Now()
	ctx, cancel := context.WithTimeout(ctx, buildLimit)
	defer cancel()
	b, fail := h.graphFor(ctx, gh, owner, name)
	if fail != nil {
		return graphAnswer{}, fail
	}
	answer, fail := b.run(ctx)
	if fail != nil && ctx.Err() != nil {
		fail = errBuildTimeout
	}
	outcome := answer.State
	if fail != nil {
		outcome = fail.cause
	}
	// kept tells a build that kept a new graph from a request that found a current one.
	slog.InfoContext(ctx, "feature graph build ended", "duration", time.Since(start), "outcome", outcome, "kept", b.kept)
	return answer, fail
}
