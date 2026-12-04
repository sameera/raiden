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

// The band order write (epic #149, story #152, D8; epic #159, story #163, D7). One record per
// band, a Raiden sprint, a project sprint or the no-sprint band, holding the band's rows in order,
// overwritten whole by each save. Only an editor may save one. The Grooming sync returns these
// records and never changes or deletes one.

const (
	orderPrefix = "order#"
	// The band key of the no-sprint band.
	orderNone = "none"
	// OrderCap is the most rows one saved order may name.
	OrderCap = 500
)

var errNotOrderEditor = &syncError{http.StatusForbidden, "not-editor"}

func (h *Handler) groomingOrder(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Owner  string          `json:"owner"`
		Name   string          `json:"name"`
		Band   json.RawMessage `json:"band"`
		Issues *[]string       `json:"issues"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || len(in.Band) == 0 || in.Issues == nil || len(*in.Issues) > OrderCap {
		return failWith(errBadRequest, cors)
	}
	var band *string
	if err := json.Unmarshal(in.Band, &band); err != nil || (band != nil && *band == "") {
		return failWith(errBadRequest, cors)
	}
	for _, id := range *in.Issues {
		if strings.TrimSpace(id) == "" {
			return failWith(errBadRequest, cors)
		}
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	if err := saveOrder(ctx, gh, h.Store, in.Owner, in.Name, band, *in.Issues); err != nil {
		slog.InfoContext(ctx, "order write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"band": band, "issues": *in.Issues}, cors)
}

func saveOrder(ctx context.Context, gh *graphClient, records store.Records, owner, name string, band *string, issues []string) *syncError {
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
		return errNotOrderEditor
	}
	pk := "repo#" + strconv.FormatInt(repo.Repository.DatabaseID, 10)
	key := orderNone
	if band != nil {
		items, err := records.Query(ctx, pk)
		if err != nil {
			return errStore
		}
		ok := false
		for _, it := range items {
			// Any sprint the repository's records hold takes a saved order, synced or Raiden's (159:G19).
			if it.SK == sprintPrefix+*band {
				ok = true
			}
		}
		if !ok {
			return errUnknownSprint
		}
		key = *band
	}
	raw, _ := json.Marshal(issues)
	if err := records.Put(ctx, pk, store.Item{SK: orderPrefix + key, Attrs: map[string]string{"issues": string(raw)}}); err != nil {
		slog.ErrorContext(ctx, "failed to write band order record")
		return errStore
	}
	return nil
}

// ordersAnswer lists every band order record; a nil band is the no-sprint band.
func ordersAnswer(items map[string]store.Item) []map[string]any {
	keys := []string{}
	for sk := range items {
		if strings.HasPrefix(sk, orderPrefix) {
			keys = append(keys, sk)
		}
	}
	sort.Strings(keys)
	out := []map[string]any{}
	for _, sk := range keys {
		var issues []string
		if json.Unmarshal([]byte(items[sk].Attrs["issues"]), &issues) != nil {
			continue
		}
		var band any
		if k := strings.TrimPrefix(sk, orderPrefix); k != orderNone {
			band = k
		}
		out = append(out, map[string]any{"band": band, "issues": issues})
	}
	return out
}
