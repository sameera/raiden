package handler

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The sprint write (stories #122 and #123, D1-D6, D8; epic #214, D4). A create makes a Raiden
// sprint in the repository's partition, or, when the partition holds a recorded sync source, adds
// an iteration to that source's field in GitHub (iterationcreate.go). An edit changes one Raiden
// sprint's name and dates. A Raiden sprint reads GitHub only for the repository's identity and the
// caller's role, with the caller's token, and writes nothing to it.

const (
	// SprintNameCap is the longest sprint name Raiden accepts, in characters (D6, G15).
	SprintNameCap = 100
	// raidenIDPrefix starts every Raiden sprint identity. A synced identity is built from GitHub
	// node identities, which never hold a colon, so the two forms never meet (D1).
	raidenIDPrefix = "raiden:"
	originRaiden   = "raiden"
)

var (
	lineBreaks = regexp.MustCompile(`[\r\n]+`)
	isoDay     = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

// sprintFields is the checked input of one sprint write.
type sprintFields struct {
	name, start, end string
}

// sprintName turns line breaks into spaces and trims the ends. It says false for a name that is
// empty, over the cap or not valid text (D6).
func sprintName(raw string) (string, bool) {
	if !utf8.ValidString(raw) {
		return "", false
	}
	name := strings.TrimSpace(lineBreaks.ReplaceAllString(raw, " "))
	return name, name != "" && utf8.RuneCountInString(name) <= SprintNameCap
}

// calendarDay says the value is a real calendar date written as YYYY-MM-DD.
func calendarDay(v string) bool {
	if !isoDay.MatchString(v) {
		return false
	}
	t, err := time.Parse("2006-01-02", v)
	return err == nil && t.Format("2006-01-02") == v
}

// checkSprint applies the form's rules again, because the backend is reachable without the page
// (D6, G15). Dates have no time of day, the end is the last day and may equal the start.
func checkSprint(title, start, end string) (sprintFields, bool) {
	name, ok := sprintName(title)
	if !ok || !calendarDay(start) || !calendarDay(end) || end < start {
		return sprintFields{}, false
	}
	return sprintFields{name: name, start: start, end: end}, true
}

// newSprintID makes a Raiden sprint identity once, at creation (D1).
func newSprintID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return raidenIDPrefix + hex.EncodeToString(b), nil
}

func sprintRecord(id string, f sprintFields) map[string]string {
	return map[string]string{"id": id, "field": "", "iteration": "", "name": f.name, "start": f.start, "end": f.end, "origin": originRaiden}
}

// groomingSprint refuses an unknown or missing origin, a request with no token and bad input before
// it reads Raiden's records or calls GitHub.
func (h *Handler) groomingSprint(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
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
	// A body with an identity edits that sprint; one without creates a sprint.
	var in struct {
		Owner string  `json:"owner"`
		Name  string  `json:"name"`
		ID    *string `json:"id"`
		Title string  `json:"title"`
		Start string  `json:"start"`
		End   string  `json:"end"`
	}
	// JSON decoding would turn bytes that are not text into U+FFFD, so the raw body is checked first.
	if !utf8.ValidString(req.Body) {
		return failWith(errBadRequest, cors)
	}
	if err := json.Unmarshal([]byte(req.Body), &in); err != nil || !namePart.MatchString(in.Owner) || !namePart.MatchString(in.Name) ||
		in.Name == ".." || in.Owner == ".." || (in.ID != nil && *in.ID == "") {
		return failWith(errBadRequest, cors)
	}
	fields, ok := checkSprint(in.Title, in.Start, in.End)
	if !ok {
		return failWith(errBadRequest, cors)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	var record map[string]string
	var err *syncError
	if in.ID != nil {
		record, err = editSprint(ctx, gh, h.Store, in.Owner, in.Name, *in.ID, fields)
	} else {
		record, err = createSprint(ctx, gh, h.Store, in.Owner, in.Name, fields)
	}
	if err != nil {
		slog.InfoContext(ctx, "sprint write failed", "request_id", req.RequestContext.RequestID, "cause", err.cause)
		return failWith(err, cors)
	}
	return authRespond(http.StatusOK, record, cors)
}

// editorPartition asks GitHub, with the caller's token, for the repository's identity and the
// caller's role, and returns the repository's partition key for a sprint editor (D3, G3).
func editorPartition(ctx context.Context, gh *graphClient, owner, name string) (string, *syncError) {
	var repo struct {
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, goalRepoQuery, map[string]any{"owner": owner, "name": name}, &repo)
	if fail != nil {
		return "", fail
	}
	if repo.Repository == nil {
		if onlyNotFoundAt(errs, "repository") {
			return "", errCannotRead
		}
		return "", errGitHub
	}
	if len(errs) > 0 || repo.Repository.DatabaseID <= 0 {
		return "", errGitHub
	}
	if !isGoalEditor(repo.Repository.ViewerPermission) {
		return "", errNotMoveEditor
	}
	return "repo#" + strconv.FormatInt(repo.Repository.DatabaseID, 10), nil
}

// createSprint makes one sprint for a sprint editor. The recorded sync source decides what it is:
// an iteration of that source's field, or with none a Raiden sprint (epic #214, D4, G12).
func createSprint(ctx context.Context, gh *graphClient, records store.Records, owner, name string, f sprintFields) (map[string]string, *syncError) {
	pk, fail := editorPartition(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}
	items, err := records.Query(ctx, pk)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return nil, errStore
	}
	// Story #293, D4: on a Raiden Project the planning choice decides first. A create always makes
	// a Raiden sprint, whatever sync source is recorded, and no project request is sent.
	onRaiden := false
	for _, it := range items {
		if it.SK == planningKey {
			onRaiden = true
		}
	}
	for _, it := range items {
		if !onRaiden && it.SK == sourceKey && it.Attrs["project"] != "" && it.Attrs["field"] != "" {
			return createIteration(ctx, gh, records, pk, syncSource{Project: it.Attrs["project"], Field: it.Attrs["field"]}, f)
		}
	}
	id, err := newSprintID()
	if err != nil {
		slog.ErrorContext(ctx, "failed to make a sprint identity")
		return nil, errStore
	}
	attrs := map[string]string{"origin": originRaiden, "name": f.name, "start": f.start, "end": f.end}
	if err := records.Put(ctx, pk, store.Item{SK: sprintPrefix + id, Attrs: attrs}); err != nil {
		slog.ErrorContext(ctx, "failed to write sprint record")
		return nil, errStore
	}
	return sprintRecord(id, f), nil
}

// editSprint rewrites the name, start and end of one Raiden sprint of this partition under the same
// identity. A synced sprint, or one this partition does not hold, is refused. The sync source is not
// checked, so a Raiden sprint stays editable after a project is linked (D2, D4, D5, G6, G13). Goal and
// assignment records point at the identity, so they stay with the sprint untouched (G12).
func editSprint(ctx context.Context, gh *graphClient, records store.Records, owner, name, id string, f sprintFields) (map[string]string, *syncError) {
	pk, fail := editorPartition(ctx, gh, owner, name)
	if fail != nil {
		return nil, fail
	}
	items, err := records.Query(ctx, pk)
	if err != nil {
		slog.ErrorContext(ctx, "failed to read repository partition")
		return nil, errStore
	}
	var existing *store.Item
	for i := range items {
		if items[i].SK == sprintPrefix+id {
			existing = &items[i]
			break
		}
	}
	if existing == nil || existing.Attrs["origin"] != originRaiden {
		return nil, errUnknownSprint
	}
	attrs := map[string]string{}
	for k, v := range existing.Attrs {
		attrs[k] = v
	}
	attrs["name"], attrs["start"], attrs["end"] = f.name, f.start, f.end
	if err := records.Put(ctx, pk, store.Item{SK: sprintPrefix + id, Attrs: attrs}); err != nil {
		slog.ErrorContext(ctx, "failed to write sprint record")
		return nil, errStore
	}
	return sprintRecord(id, f), nil
}
