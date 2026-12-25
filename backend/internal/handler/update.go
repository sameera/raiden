package handler

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// The daily update save (epic #362, stories #365, #366 and #367). It serves programs outside a browser,
// and accepts only a sign-in from the team's App for terminals. It
// keeps one update per issue, engineer and day, in a second partition of the repository, apart from
// the planning records. The engineer is whoever GitHub says the token belongs to, and only an
// engineer with write access to the repository saves there. It reads GitHub with the caller's token and never writes to GitHub. The
// engineer's text is never logged or repeated in a refusal.
// The published description is docs/setup/daily-updates.md.

const (
	updatesPartition = "updates#"
	updatePrefix     = "update#"
	// TextCap is the longest words or next step Raiden accepts, in characters.
	TextCap = 10000
	// The largest issue number GitHub's API takes.
	maxIssueNumber = 1<<31 - 1
)

var (
	errBrowser        = &syncError{http.StatusForbidden, "browser-not-accepted"}
	errSignInNeeded   = &syncError{http.StatusUnauthorized, "sign-in-needed"}
	errUnreadable     = &syncError{http.StatusBadRequest, "unreadable-request"}
	errInvalidField   = &syncError{http.StatusBadRequest, "invalid-field"}
	errNoWriteAccess  = &syncError{http.StatusForbidden, "no-write-access"}
	errRepoUnreadable = &syncError{http.StatusForbidden, "repository-unreadable"}
	errIssueNotFound  = &syncError{http.StatusNotFound, "issue-not-found"}
	errSavingNotSetUp = &syncError{http.StatusServiceUnavailable, "saving-not-set-up"}
)

// updateReasons is every reason a save is refused with. The published page lists each one.
var updateReasons = []string{
	errSavingNotSetUp.cause, errBrowser.cause, errSignInNeeded.cause, errUnreadable.cause, errInvalidField.cause,
	errRepoUnreadable.cause, errNoWriteAccess.cause,
	errIssueNotFound.cause, errRateLimit.cause, errGitHub.cause, errStore.cause,
}

// dailyUpdate is a correctly formed save request.
type dailyUpdate struct {
	Owner    string `json:"owner"`
	Name     string `json:"name"`
	Issue    int    `json:"issue"`
	Day      string `json:"day"`
	Words    string `json:"words"`
	NextStep string `json:"nextStep"`
	ETA      string `json:"eta"`
	Blocked  bool   `json:"blocked"`
	NoChange bool   `json:"noChange"`
}

// savedUpdate is the answer to a save: the update as kept and the engineer it was kept for.
type savedUpdate struct {
	dailyUpdate
	Engineer string `json:"engineer"`
}

// namesOrigin says the request carries an Origin header, whatever its value. A browser names one.
func namesOrigin(req events.APIGatewayV2HTTPRequest) bool {
	for k := range req.Headers {
		if strings.EqualFold(k, "origin") {
			return true
		}
	}
	return false
}

func (h *Handler) saveUpdate(ctx context.Context, req events.APIGatewayV2HTTPRequest) events.APIGatewayV2HTTPResponse {
	savedAt := time.Now().UTC()
	refuse := func(e *syncError) events.APIGatewayV2HTTPResponse {
		slog.InfoContext(ctx, "daily update refused", "request_id", req.RequestContext.RequestID, "cause", e.cause)
		return failWith(e, nil)
	}
	if !h.Auth.savesUpdates() || h.Store == nil {
		return refuse(errSavingNotSetUp)
	}
	if namesOrigin(req) {
		return refuse(errBrowser)
	}
	token := bearer(req)
	if token == "" {
		return refuse(errSignInNeeded)
	}
	in, field, fail := readUpdate(req)
	if fail != nil {
		if field != "" {
			slog.InfoContext(ctx, "daily update refused", "request_id", req.RequestContext.RequestID, "cause", fail.cause, "field", field)
			return respond(fail.status, map[string]string{"error": fail.cause, "field": field})
		}
		return refuse(fail)
	}
	if fail := h.Auth.terminalToken(ctx, token); fail != nil {
		return refuse(fail)
	}
	gh := &graphClient{api: h.Auth.apiURL(), http: h.Auth.client(), token: token}
	login, fail := keepUpdate(ctx, gh, h.Store, in, savedAt)
	if fail != nil {
		return refuse(fail)
	}
	return respond(http.StatusOK, savedUpdate{dailyUpdate: in, Engineer: login})
}

// readUpdate checks the form of a save request, never what it says. It reads the fields in the
// order the published page lists them and names the first wrong one.
func readUpdate(req events.APIGatewayV2HTTPRequest) (dailyUpdate, string, *syncError) {
	var in dailyUpdate
	body := []byte(req.Body)
	if req.IsBase64Encoded {
		decoded, err := base64.StdEncoding.DecodeString(req.Body)
		if err != nil {
			return in, "", errUnreadable
		}
		body = decoded
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(body, &raw); err != nil || raw == nil {
		return in, "", errUnreadable
	}
	// An absent or null field is left at its zero value.
	read := func(field string, out any) bool {
		v, ok := raw[field]
		return !ok || json.Unmarshal(v, out) == nil
	}
	// Go's decoder silently replaces invalid characters, so text is checked before it is decoded.
	text := func(field string, out *string) bool {
		return validUnicode(raw[field]) && read(field, out) && utf8.RuneCountInString(*out) <= TextCap
	}
	wrong := func(field string) (dailyUpdate, string, *syncError) { return dailyUpdate{}, field, errInvalidField }

	if !read("owner", &in.Owner) || !namePart.MatchString(in.Owner) || in.Owner == ".." {
		return wrong("owner")
	}
	if !read("name", &in.Name) || !namePart.MatchString(in.Name) || in.Name == ".." {
		return wrong("name")
	}
	if !read("issue", &in.Issue) || in.Issue < 1 || in.Issue > maxIssueNumber {
		return wrong("issue")
	}
	if !read("day", &in.Day) || !realDate(in.Day) {
		return wrong("day")
	}
	// The no-change mark decides whether words are needed, so it is read early and judged last.
	noChangeRead := read("noChange", &in.NoChange)
	if !text("words", &in.Words) || (noChangeRead && !in.NoChange && strings.TrimSpace(in.Words) == "") {
		return wrong("words")
	}
	nextRead := text("nextStep", &in.NextStep)
	etaRead := read("eta", &in.ETA)
	if !nextRead || (in.NextStep == "" && (!etaRead || in.ETA != "")) {
		return wrong("nextStep")
	}
	if !etaRead || (in.NextStep != "" && !realDate(in.ETA)) {
		return wrong("eta")
	}
	if !read("blocked", &in.Blocked) {
		return wrong("blocked")
	}
	if !noChangeRead {
		return wrong("noChange")
	}
	return in, "", nil
}

// realDate says s is a calendar date that exists, written YYYY-MM-DD.
func realDate(s string) bool {
	_, err := time.Parse(time.DateOnly, s)
	return err == nil
}

// validUnicode says a raw JSON value holds only valid UTF-8 and no half of a surrogate pair.
func validUnicode(raw []byte) bool {
	if !utf8.Valid(raw) {
		return false
	}
	escape := func(at int) rune {
		if at+6 > len(raw) || raw[at] != '\\' || raw[at+1] != 'u' {
			return -1
		}
		n, err := strconv.ParseUint(string(raw[at+2:at+6]), 16, 32)
		if err != nil {
			return -1
		}
		return rune(n)
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] != '\\' {
			continue
		}
		r := escape(i)
		switch {
		case r >= 0xDC00 && r <= 0xDFFF:
			return false
		case r >= 0xD800 && r <= 0xDBFF:
			if low := escape(i + 6); low < 0xDC00 || low > 0xDFFF {
				return false
			}
			i += 11
		default:
			// Skip the escaped character, so an escaped backslash starts no escape of its own.
			i++
		}
	}
	return true
}

const updateQuery = `query DailyUpdate($owner: String!, $name: String!, $number: Int!) {
  viewer { id login }
  repository(owner: $owner, name: $name) { databaseId viewerPermission issue(number: $number) { id } }
}`

// mayWriteUpdates says whether GitHub's viewerPermission gives the caller write access (D6). Goals
// and planning keep their own, narrower rule.
func mayWriteUpdates(permission string) bool {
	return permission == "WRITE" || permission == "MAINTAIN" || permission == "ADMIN"
}

// notFoundIssue says every error is GitHub not finding the issue in the repository.
func notFoundIssue(errs []graphError) bool {
	for _, e := range errs {
		if e.Type != "NOT_FOUND" || len(e.Path) != 2 || e.Path[0] != "repository" || e.Path[1] != "issue" {
			return false
		}
	}
	return len(errs) > 0
}

// keepUpdate asks GitHub who is saving, their role on the repository and whether the issue is in it,
// then writes that one record. A later save for the same issue, day and engineer replaces the whole record. It
// answers the engineer's login.
func keepUpdate(ctx context.Context, gh *graphClient, records store.Records, in dailyUpdate, savedAt time.Time) (string, *syncError) {
	var data struct {
		Viewer struct {
			ID    string `json:"id"`
			Login string `json:"login"`
		} `json:"viewer"`
		Repository *struct {
			DatabaseID       int64  `json:"databaseId"`
			ViewerPermission string `json:"viewerPermission"`
			Issue            *struct {
				ID string `json:"id"`
			} `json:"issue"`
		} `json:"repository"`
	}
	errs, fail := gh.query(ctx, updateQuery, map[string]any{"owner": in.Owner, "name": in.Name, "number": in.Issue}, &data)
	switch {
	case fail == errRejected:
		return "", errSignInNeeded
	case fail == errCannotRead:
		return "", errRepoUnreadable
	case fail != nil:
		return "", fail
	case data.Repository == nil:
		if len(errs) > 0 && onlyNotFoundAt(errs, "repository") {
			return "", errRepoUnreadable
		}
		return "", errGitHub
	// A missing issue is the one error that still leaves the role readable.
	case len(errs) > 0 && !notFoundIssue(errs):
		return "", errGitHub
	case !mayWriteUpdates(data.Repository.ViewerPermission):
		return "", errNoWriteAccess
	case data.Repository.Issue == nil:
		if notFoundIssue(errs) {
			return "", errIssueNotFound
		}
		return "", errGitHub
	case len(errs) > 0 || data.Repository.DatabaseID <= 0 || data.Repository.Issue.ID == "" ||
		data.Viewer.ID == "" || data.Viewer.Login == "":
		return "", errGitHub
	}
	issue := data.Repository.Issue.ID
	item := store.Item{
		SK: updatePrefix + issue + "#" + in.Day + "#" + data.Viewer.ID,
		Attrs: map[string]string{
			"issue": issue, "issueNumber": strconv.Itoa(in.Issue), "day": in.Day,
			"engineer": data.Viewer.ID, "login": data.Viewer.Login,
			"words": in.Words, "nextStep": in.NextStep, "eta": in.ETA,
			"savedAt": savedAt.Format(time.RFC3339Nano),
			"blocked": strconv.FormatBool(in.Blocked), "noChange": strconv.FormatBool(in.NoChange),
		},
	}
	if err := records.Put(ctx, updatesPartition+strconv.FormatInt(data.Repository.DatabaseID, 10), item); err != nil {
		slog.ErrorContext(ctx, "failed to write daily update record")
		return "", errStore
	}
	return data.Viewer.Login, nil
}
