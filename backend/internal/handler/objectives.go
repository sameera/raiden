package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Sprint objectives (epic #263, story #266). Each sprint keeps one ordered objective list record,
// apart from its goal record (D1, D2). A goal editor's page sends one change; the server applies it
// to the list as saved at that moment and saves it with a guarded save (D3). The repository's
// objective limit is one more record (D5, D11). Nothing is written to GitHub (G4).

const (
	objectivesPrefix = "objectives#"
	limitKey         = "limit#objectives"
	// DefaultObjectiveLimit holds when the repository has no saved limit (G33).
	DefaultObjectiveLimit = 3
	// MaxObjectiveLimit is the highest limit a goal editor may set (G33).
	MaxObjectiveLimit = 50
	// guardedTries is how many times a change is read and applied again after a raced save.
	guardedTries = 5
	// moveTop names the first place in a move.
	moveTop = "top"
)

var (
	errObjectiveLimit   = &syncError{http.StatusConflict, "objective-limit"}
	errUnknownObjective = &syncError{http.StatusConflict, "unknown-objective"}
	errObjectivesBusy   = &syncError{http.StatusConflict, "objectives-changed"}
	objectiveID         = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)
)

// Owner is the record of an objective's owner (epic #265, D1): the kind, GitHub's number for the
// person or team, and the handle at the time it was assigned. It holds no name, email or picture.
type Owner struct {
	Kind   string `json:"kind"` // "person" or "team"
	ID     int64  `json:"id"`
	Handle string `json:"handle"`
}

// Objective is one entry of a sprint's list. Owner is missing when the objective has none.
type Objective struct {
	ID    string `json:"id"`
	Text  string `json:"text"`
	Owner *Owner `json:"owner,omitempty"`
}

// objectiveChange is one change to a list.
type objectiveChange struct {
	Kind  string // "add", "edit", "remove" or "move"; an older page's "text" is read as an edit
	ID    string
	Text  string
	After string // for a move: "top", or the objective it now sits directly below
	// HasText and HasOwner say what an edit names; it leaves the rest as saved (D3). A named
	// owner of nil clears the owner.
	HasText  bool
	HasOwner bool
	Owner    *Owner
}

const maxHandle = 140

var (
	personHandle = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`)
	teamHandle   = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9_.-]{1,100}$`)
)

// validOwner checks an owner record's shape only. It asks GitHub nothing (D5, G12, G13).
func validOwner(o *Owner) bool {
	if o == nil || o.ID <= 0 || len(o.Handle) > maxHandle {
		return false
	}
	switch o.Kind {
	case "person":
		return personHandle.MatchString(o.Handle)
	case "team":
		return teamHandle.MatchString(o.Handle)
	}
	return false
}

// applyObjective applies one change to a list and returns the new list. It never changes the list
// it is given. changed is false when the change leaves the list as it was (D3, D4).
func applyObjective(list []Objective, c objectiveChange, limit int) (out []Objective, changed bool, err *syncError) {
	if c.Kind == "text" { // an older page's text change is an edit that names only text
		c.Kind, c.HasText = "edit", true
	}
	at := -1
	for i, o := range list {
		if o.ID == c.ID {
			at = i
		}
	}
	out = append([]Objective{}, list...)
	switch c.Kind {
	case "add":
		if at >= 0 {
			return out, false, nil
		}
		if len(list) >= limit {
			return nil, false, errObjectiveLimit
		}
		return append(out, Objective{ID: c.ID, Text: c.Text, Owner: c.Owner}), true, nil
	case "edit":
		if at < 0 {
			return nil, false, errUnknownObjective
		}
		next := out[at]
		if c.HasText {
			next.Text = c.Text
		}
		if c.HasOwner {
			next.Owner = c.Owner
		}
		if next.Text == out[at].Text && sameOwner(next.Owner, out[at].Owner) {
			return out, false, nil
		}
		out[at] = next
		return out, true, nil
	case "move":
		after := -1
		for i, o := range list {
			if o.ID == c.After {
				after = i
			}
		}
		if at < 0 || (c.After != moveTop && after < 0) {
			return nil, false, errUnknownObjective
		}
		moved := list[at]
		rest := append([]Objective{}, list[:at]...)
		rest = append(rest, list[at+1:]...)
		place := 0
		for i, o := range rest {
			if c.After != moveTop && o.ID == c.After {
				place = i + 1
			}
		}
		out = append(append(append([]Objective{}, rest[:place]...), moved), rest[place:]...)
		return out, out[at].ID != moved.ID, nil
	default: // remove
		if at < 0 {
			return out, false, nil
		}
		return append(out[:at], out[at+1:]...), true, nil
	}
}

func sameOwner(a, b *Owner) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// dataRequest runs the checks every data write makes before it reads any record or calls GitHub:
// the origin, the preflight and the token (G3). done is true when res is the answer.
func (h *Handler) dataRequest(ctx context.Context, req events.APIGatewayV2HTTPRequest) (cors map[string]string, token string, res events.APIGatewayV2HTTPResponse, done bool) {
	cors = h.Auth.dataCors(header(req, "origin"))
	if cors == nil {
		slog.DebugContext(ctx, "data request rejected by origin policy", "request_id", req.RequestContext.RequestID)
		return nil, "", failWith(errOriginRefused, nil), true
	}
	if req.RequestContext.HTTP.Method == http.MethodOptions {
		res = events.APIGatewayV2HTTPResponse{StatusCode: http.StatusNoContent, Headers: map[string]string{}}
		for k, v := range cors {
			res.Headers[k] = v
		}
		return cors, "", res, true
	}
	token = bearer(req)
	if token == "" {
		return cors, "", failWith(errTokenRequired, cors), true
	}
	return cors, token, res, false
}

// objectiveText normalizes and checks one objective's text (G8).
func objectiveText(raw string) (string, bool) {
	text := strings.TrimSpace(raw)
	ok := text != "" && utf8.RuneCountInString(text) <= GoalCap && !strings.ContainsAny(text, "\r\n") && utf8.ValidString(text)
	return text, ok
}

func (h *Handler) groomingObjective(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors, token, res, done := h.dataRequest(ctx, req)
	if done {
		return res
	}
	var in struct {
		Owner  string `json:"owner"`
		Name   string `json:"name"`
		Sprint string `json:"sprint"`
		Change string `json:"change"`
		ID     string `json:"id"`
		Text   string `json:"text"`
		After  string `json:"after"`
		// The objective's owner, apart from the repository's "owner" above. Missing is not
		// named; null clears the owner (D3).
		Assign json.RawMessage `json:"objectiveOwner"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || in.Sprint == "" || in.ID == moveTop || !objectiveID.MatchString(in.ID) {
		return failWith(errBadRequest, cors)
	}
	c := objectiveChange{Kind: in.Change, ID: in.ID}
	if in.Change == "text" {
		c.Kind = "edit"
	}
	if in.Assign != nil {
		c.HasOwner = true
		if string(in.Assign) != "null" {
			var o Owner
			dec := json.NewDecoder(strings.NewReader(string(in.Assign)))
			dec.DisallowUnknownFields()
			if dec.Decode(&o) != nil || !validOwner(&o) {
				return failWith(errBadRequest, cors)
			}
			c.Owner = &o
		}
	}
	switch in.Change {
	case "add":
		text, ok := objectiveText(in.Text)
		if !ok {
			return failWith(errBadRequest, cors)
		}
		c.Text, c.HasText = text, true
	case "text", "edit":
		if in.Text != "" || (in.Change == "text" && !c.HasOwner) {
			text, ok := objectiveText(in.Text)
			if !ok {
				return failWith(errBadRequest, cors)
			}
			c.Text, c.HasText = text, true
		}
		if !c.HasText && !c.HasOwner {
			return failWith(errBadRequest, cors)
		}
	case "remove":
	case "move":
		if in.After == "" || in.After == in.ID || (in.After != moveTop && !objectiveID.MatchString(in.After)) {
			return failWith(errBadRequest, cors)
		}
		c.After = in.After
	default:
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	list, err := saveObjective(ctx, gh, h.Store, in.Owner, in.Name, in.Sprint, c)
	if err != nil {
		slog.InfoContext(ctx, "objective write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"sprint": in.Sprint, "objectives": list}, cors)
}

// readObjectives reads a sprint's list and its revision from the partition's records.
func readObjectives(items map[string]store.Item, sprint string) ([]Objective, string) {
	it, ok := items[objectivesPrefix+sprint]
	if !ok {
		return []Objective{}, ""
	}
	var list []Objective
	if json.Unmarshal([]byte(it.Attrs["items"]), &list) != nil || list == nil {
		list = []Objective{}
	}
	return list, it.Attrs[store.RevAttr]
}

// objectiveLimitOf reads the repository's limit, or the default when none is saved.
func objectiveLimitOf(items map[string]store.Item) int {
	if n, err := strconv.Atoi(items[limitKey].Attrs["value"]); err == nil && n >= 1 && n <= MaxObjectiveLimit {
		return n
	}
	return DefaultObjectiveLimit
}

func saveObjective(ctx context.Context, gh *graphClient, records store.Records, owner, name, sprint string, c objectiveChange) ([]Objective, *syncError) {
	pk, fail := editorPartition(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}
	for try := 0; try < guardedTries; try++ {
		rows, err := records.Query(ctx, pk)
		if err != nil {
			slog.ErrorContext(ctx, "failed to read repository partition")
			return nil, errStore
		}
		items := map[string]store.Item{}
		for _, it := range rows {
			items[it.SK] = it
		}
		if _, ok := items[sprintPrefix+sprint]; !ok {
			return nil, errUnknownSprint
		}
		list, rev := readObjectives(items, sprint)
		next, changed, bad := applyObjective(list, c, objectiveLimitOf(items))
		if bad != nil {
			return nil, bad
		}
		if !changed {
			return next, nil
		}
		raw, _ := json.Marshal(next)
		n, _ := strconv.Atoi(rev)
		item := store.Item{SK: objectivesPrefix + sprint, Attrs: map[string]string{"items": string(raw), store.RevAttr: strconv.Itoa(n + 1)}}
		err = records.PutGuarded(ctx, pk, item, rev)
		if err == nil {
			return next, nil
		}
		if !errors.Is(err, store.ErrConflict) {
			slog.ErrorContext(ctx, "failed to write objective record")
			return nil, errStore
		}
	}
	return nil, errObjectivesBusy
}

func (h *Handler) groomingLimit(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	cors, token, res, done := h.dataRequest(ctx, req)
	if done {
		return res
	}
	var in struct {
		Owner string `json:"owner"`
		Name  string `json:"name"`
		Limit *int   `json:"limit"`
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || in.Limit == nil || *in.Limit < 1 || *in.Limit > MaxObjectiveLimit {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	pk, fail := editorPartition(ctx, gh, in.Owner, in.Name)
	if fail == nil {
		if err := h.Store.Put(ctx, pk, store.Item{SK: limitKey, Attrs: map[string]string{"value": strconv.Itoa(*in.Limit)}}); err != nil {
			slog.ErrorContext(ctx, "failed to write objective limit record")
			fail = errStore
		}
	}
	if fail != nil {
		slog.InfoContext(ctx, "objective limit write failed", "request_id", req.RequestContext.RequestID, "cause", fail.cause)
		return failWith(fail, cors)
	}
	return authRespond(http.StatusOK, map[string]any{"limit": *in.Limit}, cors)
}

// objectivesAnswer lists every sprint's saved list, in rank order, for the sync answer (D10).
func objectivesAnswer(items map[string]store.Item) []map[string]any {
	keys := []string{}
	for sk := range items {
		if strings.HasPrefix(sk, objectivesPrefix) {
			keys = append(keys, sk)
		}
	}
	sort.Strings(keys)
	out := []map[string]any{}
	for _, sk := range keys {
		sprint := strings.TrimPrefix(sk, objectivesPrefix)
		list, _ := readObjectives(items, sprint)
		out = append(out, map[string]any{"sprint": sprint, "items": list})
	}
	return out
}
