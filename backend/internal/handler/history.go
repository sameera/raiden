package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The history read (epic #364, story #395; D1, D2, D3, D4). It gives the issue sheet's History tab
// every saved update of one issue in one answer, with each next step and ETA. It answers no save
// time and no engineer's permanent identity, and the engineer's text is never logged.

// The largest answer Lambda can return is 6,291,556 bytes, headers and escaping included.
const maxHistoryAnswer = 6_000_000

var errHistoryTooLong = &syncError{http.StatusRequestEntityTooLarge, "history-too-long"}

const historyQuery = `query IssueHistory($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { ` + readerFields + ` issue(number: $number) { id } }
}`

type historyUpdate struct {
	Day string `json:"day"`
	// A number for the engineer that means nothing outside this answer.
	Engineer int    `json:"engineer"`
	Login    string `json:"login"`
	Words    string `json:"words"`
	NextStep string `json:"nextStep"`
	ETA      string `json:"eta"`
	Blocked  bool   `json:"blocked"`
	NoChange bool   `json:"noChange"`
}

func (h *Handler) readHistory(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
		Issue int    `json:"issue"`
		Today string `json:"today"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || !realDate(in.Today) || in.Issue < 1 || in.Issue > maxIssueNumber {
		return failWith(errBadRequest, cors)
	}
	refuse := func(e *syncError) events.APIGatewayV2HTTPResponse {
		slog.InfoContext(ctx, "history read failed", "request_id", req.RequestContext.RequestID, "cause", e.cause)
		return failWith(e, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	updates, fail := issueHistory(ctx, gh, h.Store, in.Owner, in.Name, in.Issue, in.Today)
	if fail != nil {
		return refuse(fail)
	}
	res := authRespond(http.StatusOK, map[string][]historyUpdate{"updates": updates}, cors)
	// The whole response is measured, because the body is escaped again inside it. No part of a
	// history is ever returned.
	if whole, err := json.Marshal(res); err != nil || len(whole) > maxHistoryAnswer {
		return refuse(errHistoryTooLong)
	}
	return res
}

// issueHistory asks GitHub, as the caller, for the permanent identities of the repository and the
// issue, the same ones a save keys its record by. It reads the updates partition only after
// readableUpdates allows the caller. It answers newest day first and leaves out updates dated more
// than two days ahead.
func issueHistory(ctx context.Context, gh *graphClient, records store.Records, owner, name string, number int, today string) ([]historyUpdate, *syncError) {
	var found struct {
		Issue *struct {
			ID string `json:"id"`
		} `json:"issue"`
	}
	partition, errs, fail := readableUpdates(ctx, gh, historyQuery, map[string]any{"owner": owner, "name": name, "number": number}, &found)
	switch {
	case fail != nil:
		return nil, fail
	case found.Issue == nil && notFoundIssue(errs):
		return nil, errIssueNotFound
	case len(errs) > 0 || found.Issue == nil || !issueIdentity.MatchString(found.Issue.ID):
		return nil, errGitHub
	}
	limit, err := daysAfter(today, maxDaysAhead)
	if err != nil {
		return nil, errBadRequest
	}
	out := []historyUpdate{}
	engineers := map[string]int{}
	err = records.QueryNewest(ctx, partition, updatePrefix+found.Issue.ID+"#", func(it store.Item) bool {
		day := it.Attrs["day"]
		if day > limit {
			return true
		}
		who := it.Attrs["engineer"]
		if engineers[who] == 0 {
			engineers[who] = len(engineers) + 1
		}
		out = append(out, historyUpdate{
			Day: day, Engineer: engineers[who], Login: it.Attrs["login"], Words: it.Attrs["words"],
			NextStep: it.Attrs["nextStep"], ETA: it.Attrs["eta"],
			Blocked: it.Attrs["blocked"] == "true", NoChange: it.Attrs["noChange"] == "true",
		})
		return true
	})
	if err != nil {
		slog.ErrorContext(ctx, "failed to read daily update records")
		return nil, errStore
	}
	return out, nil
}
