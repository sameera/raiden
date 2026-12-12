package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The milestone create (epic #214, D3, D7, D8, D9). It checks the caller's role, creates one open
// GitHub milestone with the caller's token and writes the record the next sync would write.

// dueTime is the time of day sent with a due date. GitHub takes a time and shows its day in a
// time zone behind UTC; noon UTC is the same calendar day there and in UTC (D9, R3).
const dueTime = "T12:00:00Z"

var (
	errTitleTaken       = &syncError{http.StatusConflict, "title-taken"}
	errMilestoneRefused = &syncError{http.StatusForbidden, "milestone-write-refused"}
)

// milestoneFields is the checked input of one milestone create. due is "" or "YYYY-MM-DD".
type milestoneFields struct {
	title, due, description string
}

// checkMilestone applies the form's rules again, because the backend is reachable without the page
// (D9). The title and description are sent as entered.
func checkMilestone(f milestoneFields) bool {
	return strings.TrimSpace(f.title) != "" && !lineBreaks.MatchString(f.title) && (f.due == "" || calendarDay(f.due))
}

// groomingMilestone refuses an unknown or missing origin, a request with no token and bad input
// before it reads Raiden's records or calls GitHub.
func (h *Handler) groomingMilestone(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Owner       string `json:"owner"`
		Name        string `json:"name"`
		Title       string `json:"title"`
		Due         string `json:"due"`
		Description string `json:"description"`
	}
	// JSON decoding would turn bytes that are not text into U+FFFD, so the raw body is checked first.
	if !utf8.ValidString(req.Body) {
		return failWith(errBadRequest, cors)
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." {
		return failWith(errBadRequest, cors)
	}
	fields := milestoneFields{title: in.Title, due: in.Due, description: in.Description}
	if !checkMilestone(fields) {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	answer, err := createMilestone(ctx, gh, h.Store, in.Owner, in.Name, fields)
	if err != nil {
		slog.InfoContext(ctx, "milestone create failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, answer, cors)
}

// createMilestone writes to GitHub only after the role check on the same repository passed (G7).
// Once GitHub accepted, the answer is success: an empty one when GitHub's answer cannot be read,
// and the record even when Raiden's write of it fails, so the lead never creates it twice (D7).
func createMilestone(ctx context.Context, gh *graphClient, records store.Records, owner, name string, f milestoneFields) (map[string]any, *syncError) {
	pk, fail := editorPartition(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}
	record, fail := gh.postMilestone(ctx, owner, name, f)
	if fail != nil {
		return nil, fail
	}
	if record == nil {
		slog.ErrorContext(ctx, "GitHub accepted a milestone but its answer could not be read")
		return map[string]any{}, nil
	}
	if err := records.Put(ctx, pk, *record); err != nil {
		slog.ErrorContext(ctx, "failed to write synced milestone record")
	}
	return milestoneAnswer(*record), nil
}

// postMilestone sends the create. GraphQL has no mutation for it, so it uses the REST endpoint. A
// nil record with no failure means GitHub accepted but the answer is unreadable. GitHub's text
// never leaves this function (D8).
func (g *graphClient) postMilestone(ctx context.Context, owner, name string, f milestoneFields) (*store.Item, *syncError) {
	in := map[string]string{"title": f.title, "state": "open", "description": f.description}
	if f.due != "" {
		in["due_on"] = f.due + dueTime
	}
	body, _ := json.Marshal(in)
	r, err := http.NewRequestWithContext(ctx, http.MethodPost, g.api+"/repos/"+owner+"/"+name+"/milestones", bytes.NewReader(body))
	if err != nil {
		return nil, errGitHub
	}
	r.Header.Set("authorization", "Bearer "+g.token)
	r.Header.Set("content-type", "application/json")
	r.Header.Set("accept", "application/vnd.github+json")
	r.Header.Set("x-github-api-version", "2022-11-28")
	res, err := g.http.Do(r)
	if err != nil {
		slog.WarnContext(ctx, "GitHub milestone request failed")
		return nil, errGitHub
	}
	defer res.Body.Close()
	raw, readErr := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	switch {
	case res.StatusCode == http.StatusCreated:
	case res.StatusCode == http.StatusUnauthorized:
		return nil, errRejected
	case res.StatusCode == http.StatusTooManyRequests ||
		(res.StatusCode == http.StatusForbidden && (res.Header.Get("x-ratelimit-remaining") == "0" || res.Header.Get("retry-after") != "")):
		return nil, errRateLimit
	case res.StatusCode == http.StatusForbidden || res.StatusCode == http.StatusNotFound:
		return nil, errMilestoneRefused
	case res.StatusCode == http.StatusUnprocessableEntity && titleExists(raw):
		return nil, errTitleTaken
	default:
		return nil, errGitHub
	}
	var m struct {
		NodeID      string  `json:"node_id"`
		Number      int     `json:"number"`
		Title       string  `json:"title"`
		DueOn       *string `json:"due_on"`
		Description *string `json:"description"`
		State       string  `json:"state"`
	}
	if readErr != nil || json.Unmarshal(raw, &m) != nil || m.NodeID == "" || m.Number <= 0 {
		return nil, nil
	}
	due, description := "", ""
	if m.DueOn != nil {
		due = *m.DueOn
	}
	if m.Description != nil {
		description = *m.Description
	}
	// REST names the state in lower case; the sync's GraphQL read names it in upper case.
	record := milestoneRecord(m.NodeID, m.Number, m.Title, due, description, strings.ToUpper(m.State), "")
	return &record, nil
}

// titleExists reads GitHub's structured validation code for a title already in use.
func titleExists(raw []byte) bool {
	var v struct {
		Errors []struct {
			Code  string `json:"code"`
			Field string `json:"field"`
		} `json:"errors"`
	}
	if json.Unmarshal(raw, &v) != nil {
		return false
	}
	for _, e := range v.Errors {
		if e.Code == "already_exists" && e.Field == "title" {
			return true
		}
	}
	return false
}
