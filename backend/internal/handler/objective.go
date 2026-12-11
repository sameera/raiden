package handler

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Ranked sprint objectives (epic #263, story #266, D1, D3, D4, D5, D11). Each sprint's objectives
// are one ordered list record, apart from the sprint goal. A change is one add, text change, remove
// or (story #267, D3) move, applied to the list as it is saved at that moment and saved with a guarded save. The
// repository's objective limit is its own record. Neither write touches GitHub except to read the
// caller's role with the caller's token.

const (
	objectivesPrefix = "objectives#"
	limitKey         = "limit#objectives"
	// DefaultObjectiveLimit holds for a repository with no saved limit (D5).
	DefaultObjectiveLimit = 3
	// MaxObjectiveLimit is the highest limit a goal editor may set.
	MaxObjectiveLimit = 50
	// objectiveTries is how many times a change reads and saves again after losing a race.
	objectiveTries = 5
)

var (
	errUnknownObjective = &syncError{http.StatusConflict, "unknown-objective"}
	errObjectiveLimit   = &syncError{http.StatusConflict, "objective-limit"}
	errObjectivesBusy   = &syncError{http.StatusConflict, "objectives-busy"}
	objectiveID         = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

type objective struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type objectiveChange struct {
	Kind string
	ID   string
	Text string
	// After is where a move puts the objective: "top", or the objective it sits directly below.
	After string
}

func objectivesKey(sprintID string) string { return objectivesPrefix + sprintPrefix + sprintID }

// applyObjective returns the list with one change applied, or the list unchanged and why not.
func applyObjective(list []objective, c objectiveChange, limit int) ([]objective, *syncError) {
	at := -1
	for i, o := range list {
		if o.ID == c.ID {
			at = i
		}
	}
	switch c.Kind {
	case "add":
		if at >= 0 {
			return list, nil
		}
		if len(list) >= limit {
			return list, errObjectiveLimit
		}
		return append(append([]objective{}, list...), objective{ID: c.ID, Text: c.Text}), nil
	case "text":
		if at < 0 {
			return list, errUnknownObjective
		}
		out := append([]objective{}, list...)
		out[at].Text = c.Text
		return out, nil
	case "remove":
		if at < 0 {
			return list, nil
		}
		return append(append([]objective{}, list[:at]...), list[at+1:]...), nil
	case "move":
		if at < 0 {
			return list, errUnknownObjective
		}
		rest := make([]objective, 0, len(list))
		for _, o := range list {
			if o.ID != c.ID {
				rest = append(rest, o)
			}
		}
		pos := 0
		if c.After != "top" {
			pos = -1
			for i, o := range rest {
				if o.ID == c.After {
					pos = i + 1
				}
			}
			if pos < 0 {
				return list, errUnknownObjective
			}
		}
		out := append(append(append([]objective{}, rest[:pos]...), list[at]), rest[pos:]...)
		return out, nil
	}
	return list, errBadRequest
}

// dataPrelude does what every data write does first: refuse an unknown origin and a missing token
// before any record or GitHub is touched. It answers the preflight itself.
func (h *Handler) dataPrelude(ctx context.Context, req events.APIGatewayV2HTTPRequest) (cors map[string]string, token string, done *events.APIGatewayV2HTTPResponse) {
	cors = h.Auth.dataCors(header(req, "origin"))
	if cors == nil {
		slog.DebugContext(ctx, "data request rejected by origin policy", "request_id", req.RequestContext.RequestID)
		res := failWith(errOriginRefused, nil)
		return nil, "", &res
	}
	if req.RequestContext.HTTP.Method == http.MethodOptions {
		res := events.APIGatewayV2HTTPResponse{StatusCode: http.StatusNoContent, Headers: map[string]string{}}
		for k, v := range cors {
			res.Headers[k] = v
		}
		return cors, "", &res
	}
	if token = bearer(req); token == "" {
		res := failWith(errTokenRequired, cors)
		return cors, "", &res
	}
	return cors, token, nil
}

func validRepo(owner, name string) bool {
	return namePart.MatchString(owner) && namePart.MatchString(name) && owner != ".." && name != ".."
}

func (h *Handler) groomingObjective(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors, token, done := h.dataPrelude(ctx, req)
	if done != nil {
		return *done
	}
	var in struct {
		Owner  string `json:"owner"`
		Name   string `json:"name"`
		Sprint string `json:"sprint"`
		Change string `json:"change"`
		ID     string `json:"id"`
		Text   string `json:"text"`
		After  string `json:"after"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !validRepo(in.Owner, in.Name) || in.Sprint == "" || !objectiveID.MatchString(in.ID) {
		return failWith(errBadRequest, cors)
	}
	text := strings.TrimSpace(in.Text)
	switch in.Change {
	case "add", "text":
		if text == "" || utf8.RuneCountInString(text) > GoalCap || strings.ContainsAny(text, "\r\n") || !utf8.ValidString(text) {
			return failWith(errBadRequest, cors)
		}
	case "remove":
		text = ""
	case "move":
		text = ""
		if in.After == in.ID || (in.After != "top" && !objectiveID.MatchString(in.After)) {
			return failWith(errBadRequest, cors)
		}
	default:
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	list, limit, err := saveObjective(ctx, gh, h.Store, in.Owner, in.Name, in.Sprint, objectiveChange{Kind: in.Change, ID: in.ID, Text: text, After: in.After})
	if err != nil {
		slog.InfoContext(ctx, "objective write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"sprint": in.Sprint, "objectives": list, "limit": limit}, cors)
}

// readObjectives decodes the sprint's list record and its revision. No record is an empty list.
func readObjectives(items []store.Item, sprint string) ([]objective, string, bool) {
	list := []objective{}
	known := false
	rev := ""
	for _, it := range items {
		switch it.SK {
		case sprintPrefix + sprint:
			known = true
		case objectivesKey(sprint):
			rev = it.Attrs["rev"]
			if json.Unmarshal([]byte(it.Attrs["list"]), &list) != nil || list == nil {
				list = []objective{}
			}
		}
	}
	return list, rev, known
}

func limitOfItems(items []store.Item) int {
	for _, it := range items {
		if it.SK == limitKey {
			if n, err := strconv.Atoi(it.Attrs["value"]); err == nil && n >= 1 && n <= MaxObjectiveLimit {
				return n
			}
		}
	}
	return DefaultObjectiveLimit
}

// saveObjective checks the caller's role, then applies the change to the list as saved now and
// saves it with a guarded save, reading and applying again when another write got there first.
func saveObjective(ctx context.Context, gh *graphClient, records store.Records, owner, name, sprint string, c objectiveChange) ([]objective, int, *syncError) {
	pk, fail := editorPartition(ctx, gh, owner, name)
	if fail != nil {
		return nil, 0, fail
	}
	for try := 0; try < objectiveTries; try++ {
		items, err := records.Query(ctx, pk)
		if err != nil {
			slog.ErrorContext(ctx, "failed to read repository partition")
			return nil, 0, errStore
		}
		list, rev, known := readObjectives(items, sprint)
		if !known {
			return nil, 0, errUnknownSprint
		}
		limit := limitOfItems(items)
		next, ferr := applyObjective(list, c, limit)
		if ferr != nil {
			return nil, 0, ferr
		}
		if rev != "" && len(next) == len(list) && sameObjectives(next, list) {
			return list, limit, nil
		}
		raw, _ := json.Marshal(next)
		n, _ := strconv.Atoi(rev)
		item := store.Item{SK: objectivesKey(sprint), Attrs: map[string]string{"list": string(raw), "rev": strconv.Itoa(n + 1)}}
		switch err := records.PutGuarded(ctx, pk, item, rev); err {
		case nil:
			return next, limit, nil
		case store.ErrConflict:
			continue
		default:
			slog.ErrorContext(ctx, "failed to write objective list")
			return nil, 0, errStore
		}
	}
	return nil, 0, errObjectivesBusy
}

func sameObjectives(a, b []objective) bool {
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func (h *Handler) groomingLimit(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors, token, done := h.dataPrelude(ctx, req)
	if done != nil {
		return *done
	}
	var in struct {
		Owner string          `json:"owner"`
		Name  string          `json:"name"`
		Limit json.RawMessage `json:"limit"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !validRepo(in.Owner, in.Name) {
		return failWith(errBadRequest, cors)
	}
	limit, err := strconv.Atoi(string(in.Limit))
	if err != nil || limit < 1 || limit > MaxObjectiveLimit {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	pk, fail := editorPartition(ctx, gh, in.Owner, in.Name)
	if fail != nil {
		slog.InfoContext(ctx, "limit write failed", "request_id", req.RequestContext.RequestID, "cause", fail.cause)
		return failWith(fail, cors)
	}
	if err := h.Store.Put(ctx, pk, store.Item{SK: limitKey, Attrs: map[string]string{"value": strconv.Itoa(limit)}}); err != nil {
		slog.ErrorContext(ctx, "failed to write objective limit record")
		return failWith(errStore, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"limit": limit}, cors)
}

// objectivesAnswer lists every sprint's objective list for the sync answer, in rank order.
func objectivesAnswer(keys []string, items map[string]store.Item) []map[string]any {
	out := []map[string]any{}
	for _, sk := range keys {
		if !strings.HasPrefix(sk, objectivesPrefix+sprintPrefix) {
			continue
		}
		var list []objective
		if json.Unmarshal([]byte(items[sk].Attrs["list"]), &list) != nil || len(list) == 0 {
			continue
		}
		out = append(out, map[string]any{"sprint": strings.TrimPrefix(sk, objectivesPrefix+sprintPrefix), "items": list})
	}
	return out
}

func limitOf(items map[string]store.Item) int {
	it, ok := items[limitKey]
	if !ok {
		return DefaultObjectiveLimit
	}
	return limitOfItems([]store.Item{it})
}
