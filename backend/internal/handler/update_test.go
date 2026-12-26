package handler

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/quick"
	"time"
	"unicode/utf8"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #362, story #365: Raiden keeps one update per issue, engineer and day.

const updateToken = "ghu_engineer_token_secret"

// updateGitHub plays GitHub for the save request: who the token belongs to, the repository's
// permanent identity and the issue's.
type updateGitHub struct {
	repoID int
	viewer string
	// The engineer's role on the repository, as GitHub's viewerPermission. Empty answers null.
	permission string
	status     int
	header     map[string]string
	raw        string
	methods    []string
	paths      []string
	queries    []string
	auths      []string
	// The App check: what the backend asked, and how GitHub answers it. By default GitHub says
	// the terminal App issued the token. issuedToken, when set, says which tokens it still knows.
	checks      []appCheck
	checkStatus int
	checkRaw    string
	issuedToken func(token string) bool
}

// appCheck is one question whether the terminal App issued a token. order is the number of other
// GitHub requests made before it.
type appCheck struct {
	method, path, user, password, token string
	order                               int
}

func (g *updateGitHub) answerCheck(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AccessToken string `json:"access_token"`
	}
	_ = json.NewDecoder(r.Body).Decode(&in)
	user, password, _ := r.BasicAuth()
	g.checks = append(g.checks, appCheck{r.Method, r.URL.Path, user, password, in.AccessToken, len(g.paths)})
	for k, v := range g.header {
		w.Header().Set(k, v)
	}
	switch {
	case g.checkStatus != 0:
		w.WriteHeader(g.checkStatus)
		_, _ = w.Write([]byte(g.checkRaw))
	case g.checkRaw != "":
		_, _ = w.Write([]byte(g.checkRaw))
	case g.issuedToken != nil && !g.issuedToken(in.AccessToken):
		w.WriteHeader(http.StatusNotFound)
	default:
		_ = json.NewEncoder(w).Encode(map[string]any{"app": map[string]any{"client_id": user}})
	}
}

func newUpdateGitHub() *updateGitHub {
	return &updateGitHub{repoID: 7, viewer: "U_ada", permission: "WRITE"}
}

func (g *updateGitHub) server() *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/applications/") {
			g.answerCheck(w, r)
			return
		}
		g.methods = append(g.methods, r.Method)
		g.paths = append(g.paths, r.URL.Path)
		g.auths = append(g.auths, r.Header.Get("authorization"))
		var in struct {
			Query     string         `json:"query"`
			Variables map[string]any `json:"variables"`
		}
		_ = json.NewDecoder(r.Body).Decode(&in)
		g.queries = append(g.queries, in.Query)
		for k, v := range g.header {
			w.Header().Set(k, v)
		}
		if g.status != 0 {
			w.WriteHeader(g.status)
		}
		if g.raw != "" || g.status != 0 {
			_, _ = w.Write([]byte(g.raw))
			return
		}
		number, _ := in.Variables["number"].(float64)
		var permission any
		if g.permission != "" {
			permission = g.permission
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{
			"viewer": map[string]any{"id": g.viewer, "login": strings.TrimPrefix(g.viewer, "U_")},
			"repository": map[string]any{
				"databaseId":       g.repoID,
				"viewerPermission": permission,
				"issue":            map[string]any{"id": "I_" + strconv.Itoa(int(number))},
			},
		}})
	}))
}

// updateRig is a backend wired to a fake GitHub and an in-memory table.
type updateRig struct {
	gh    *updateGitHub
	store *memStore
	h     *Handler
}

func newUpdateRig(t *testing.T) *updateRig {
	t.Helper()
	gh := newUpdateGitHub()
	srv := gh.server()
	t.Cleanup(srv.Close)
	s := newMemStore()
	h := authHandler(srv)
	h.Store = s
	h.Auth.TerminalClientID, h.Auth.TerminalClientSecret = terminalID, terminalSecret
	return &updateRig{gh: gh, store: s, h: h}
}

func updateReq(body string) events.APIGatewayV2HTTPRequest {
	r := req("POST", "/updates")
	r.Headers = map[string]string{"content-type": "application/json", "authorization": "Bearer " + updateToken}
	r.Body = body
	return r
}

func (rig *updateRig) send(t *testing.T, r events.APIGatewayV2HTTPRequest) (int, map[string]any) {
	t.Helper()
	res, err := rig.h.Handle(context.Background(), r)
	if err != nil {
		t.Fatal(err)
	}
	var out map[string]any
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatalf("answer is not JSON: %q", res.Body)
	}
	return res.StatusCode, out
}

func (rig *updateRig) save(t *testing.T, fields map[string]any) (int, map[string]any) {
	t.Helper()
	return rig.send(t, updateReq(updateJSON(fields)))
}

// update is a correctly formed save request, with the given fields replaced. A nil value removes
// the field.
func update(changes ...map[string]any) map[string]any {
	out := map[string]any{"owner": "acme", "name": "widgets", "issue": 12, "day": "2026-12-24",
		"words": "Wired the save.", "nextStep": "Write the page.", "eta": "2026-12-28"}
	for _, c := range changes {
		for k, v := range c {
			if v == nil {
				delete(out, k)
			} else {
				out[k] = v
			}
		}
	}
	return out
}

func updateJSON(fields map[string]any) string {
	b, _ := json.Marshal(fields)
	return string(b)
}

// kept returns every stored update of a repository, by sort key.
func (rig *updateRig) kept(repo int) map[string]store.Item {
	return rig.store.parts["updates#"+strconv.Itoa(repo)]
}

func (rig *updateRig) only(t *testing.T) store.Item {
	t.Helper()
	part := rig.kept(7)
	if len(part) != 1 {
		t.Fatalf("want one stored update, got %d", len(part))
	}
	for _, it := range part {
		return it
	}
	return store.Item{}
}

func check(t *testing.T, f any) {
	t.Helper()
	if err := quick.Check(f, &quick.Config{MaxCount: 150}); err != nil {
		t.Error(err)
	}
}

func TestUpdateKeptExactly(t *testing.T) {
	t.Run("keeps the words, next step, ETA and day as sent and answers with them (362:G1)", func(t *testing.T) {
		rig := newUpdateRig(t)
		words, next := "  Line one\r\nLine two\n\ttabbed <b>&</b> \u2028 héllo 🚀  ", "\nShip it  "
		status, got := rig.save(t, update(map[string]any{"words": words, "nextStep": next}))
		if status != http.StatusOK {
			t.Fatalf("status %d: %v", status, got)
		}
		want := map[string]any{"owner": "acme", "name": "widgets", "issue": float64(12), "day": "2026-12-24",
			"engineer": "ada", "words": words, "nextStep": next, "eta": "2026-12-28", "blocked": false, "noChange": false}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("answer %#v, want %#v", got, want)
		}
		it := rig.only(t)
		for k, v := range map[string]string{"day": "2026-12-24", "words": words, "nextStep": next, "eta": "2026-12-28",
			"issue": "I_12", "engineer": "U_ada", "login": "ada"} {
			if it.Attrs[k] != v {
				t.Errorf("stored %s = %q, want %q", k, it.Attrs[k], v)
			}
		}
	})

	t.Run("keeps each mark with the update (362:G1)", func(t *testing.T) {
		for _, c := range []struct{ blocked, noChange bool }{{true, false}, {false, true}, {true, true}, {false, false}} {
			rig := newUpdateRig(t)
			status, got := rig.save(t, update(map[string]any{"blocked": c.blocked, "noChange": c.noChange}))
			if status != http.StatusOK || got["blocked"] != c.blocked || got["noChange"] != c.noChange {
				t.Errorf("%+v: status %d, answer %v", c, status, got)
			}
			it := rig.only(t)
			if it.Attrs["blocked"] != strconv.FormatBool(c.blocked) || it.Attrs["noChange"] != strconv.FormatBool(c.noChange) {
				t.Errorf("%+v: stored %v", c, it.Attrs)
			}
		}
	})

	t.Run("property: any text is kept character for character (362:G1)", func(t *testing.T) {
		rig := newUpdateRig(t)
		check(t, func(words, next string, blocked, noChange bool) bool {
			status, got := rig.save(t, update(map[string]any{"words": "w" + words, "nextStep": "n" + next,
				"blocked": blocked, "noChange": noChange}))
			return status == http.StatusOK && got["words"] == "w"+words && got["nextStep"] == "n"+next &&
				got["blocked"] == blocked && got["noChange"] == noChange
		})
	})

	t.Run("reads a body the gateway base64-encoded without changing the text (362:G1)", func(t *testing.T) {
		rig := newUpdateRig(t)
		r := updateReq(base64.StdEncoding.EncodeToString([]byte(updateJSON(update(map[string]any{"words": "héllo\n"})))))
		r.IsBase64Encoded = true
		status, got := rig.send(t, r)
		if status != http.StatusOK || got["words"] != "héllo\n" {
			t.Fatalf("status %d: %v", status, got)
		}
	})
}

func TestUpdateOnePerIssueEngineerDay(t *testing.T) {
	t.Run("a second save replaces the whole update (362:G2)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update(map[string]any{"blocked": true}))
		status, got := rig.save(t, update(map[string]any{"words": "Again.", "nextStep": nil, "eta": nil}))
		if status != http.StatusOK || got["words"] != "Again." {
			t.Fatalf("status %d: %v", status, got)
		}
		it := rig.only(t)
		if it.Attrs["words"] != "Again." || it.Attrs["nextStep"] != "" || it.Attrs["eta"] != "" || it.Attrs["blocked"] != "false" {
			t.Errorf("something of the first save survived: %v", it.Attrs)
		}
	})

	t.Run("property: the table holds exactly the last save of each issue, day and engineer (362:G2, 362:G3)", func(t *testing.T) {
		check(t, func(seed int64) bool {
			rig := newUpdateRig(t)
			rnd := rand.New(rand.NewSource(seed))
			type key struct {
				issue       int
				day, viewer string
			}
			model := map[key]string{}
			for i := 0; i < 12; i++ {
				k := key{1 + rnd.Intn(2), "2026-12-2" + strconv.Itoa(1+rnd.Intn(2)), []string{"U_ada", "U_bo"}[rnd.Intn(2)]}
				words := "save " + strconv.Itoa(i)
				rig.gh.viewer = k.viewer
				if status, _ := rig.save(t, update(map[string]any{"issue": k.issue, "day": k.day, "words": words})); status != http.StatusOK {
					return false
				}
				model[k] = words
			}
			got := map[key]string{}
			for _, it := range rig.kept(7) {
				number, _ := strconv.Atoi(it.Attrs["issueNumber"])
				got[key{number, it.Attrs["day"], it.Attrs["engineer"]}] = it.Attrs["words"]
			}
			return len(rig.kept(7)) == len(model) && reflect.DeepEqual(got, model)
		})
	})

	t.Run("a save changes no other Raiden record (362:G3)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.store.parts = seeded().parts
		before := snapshot(rig.store)
		if status, got := rig.save(t, update()); status != http.StatusOK {
			t.Fatalf("status %d: %v", status, got)
		}
		after := snapshot(rig.store)
		delete(after, "updates#7")
		if !reflect.DeepEqual(after, before) {
			t.Errorf("records changed: %v", after)
		}
	})

	t.Run("an issue's updates sort together (362:G2)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update())
		for sk := range rig.kept(7) {
			if sk != "update#I_12#2026-12-24#U_ada" {
				t.Errorf("sort key %q", sk)
			}
		}
	})
}

// orderStore records what was stored at the moment each write returned.
type orderStore struct {
	*memStore
	written bool
}

func (o *orderStore) Put(ctx context.Context, pk string, it store.Item) error {
	err := o.memStore.Put(ctx, pk, it)
	o.written = err == nil
	return err
}

func TestUpdateSavedOnlyWhenStored(t *testing.T) {
	t.Run("answers saved only after the write succeeded (362:G4)", func(t *testing.T) {
		rig := newUpdateRig(t)
		o := &orderStore{memStore: rig.store}
		rig.h.Store = o
		if status, _ := rig.save(t, update()); status != http.StatusOK || !o.written {
			t.Errorf("status %d, written %v", status, o.written)
		}
	})

	t.Run("a failed write is not reported as saved (362:G4, 362:G27)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.store.failPut = true
		status, got := rig.save(t, update())
		if status != http.StatusServiceUnavailable || !reflect.DeepEqual(got, map[string]any{"error": "store-unavailable"}) {
			t.Errorf("status %d: %v", status, got)
		}
		if len(rig.kept(7)) != 0 {
			t.Error("an update was kept")
		}
	})
}

func syncWidgets(t *testing.T, records store.Records) string {
	t.Helper()
	gh := &graphGitHub{databaseID: 7, permission: "ADMIN"}
	srv := gh.server(t)
	t.Cleanup(srv.Close)
	h := authHandler(srv)
	h.Store = records
	res, err := h.Handle(context.Background(), syncReq(webOrigin, "ghu_lead", widgets))
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("sync: %v %d %s", err, res.StatusCode, res.Body)
	}
	return res.Body
}

func TestUpdateKeptApartFromPlanning(t *testing.T) {
	t.Run("a Grooming sync deletes and changes no update, however old (362:G5, 362:G35)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update(map[string]any{"day": "2001-01-01", "words": "old-words-marker"}))
		rig.store.parts["repo#7"] = seeded().parts["repo#7"]
		before := snapshot(rig.store)["updates#7"]
		answer := syncWidgets(t, rig.store)
		if !reflect.DeepEqual(snapshot(rig.store)["updates#7"], before) || len(before) != 1 {
			t.Errorf("updates changed: %v", rig.kept(7))
		}
		if strings.Contains(answer, "old-words-marker") {
			t.Error("the sync answer carries a daily update")
		}
	})

	t.Run("a stored update carries no expiry (362:G5)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update())
		if _, err := time.Parse(time.RFC3339Nano, rig.only(t).Attrs["savedAt"]); err != nil {
			t.Fatal(err)
		}
		var names []string
		for name := range rig.only(t).Attrs {
			names = append(names, name)
		}
		slices.Sort(names)
		want := []string{"blocked", "day", "engineer", "eta", "issue", "issueNumber", "login", "nextStep", "noChange", "savedAt", "words"}
		if !slices.Equal(names, want) {
			t.Errorf("stored attributes %v, want %v", names, want)
		}
	})

	t.Run("updates are filed by the repository's permanent identity, not its name (362:G36)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.save(t, update())
		rig.save(t, update(map[string]any{"owner": "newowner", "name": "renamed", "day": "2026-12-25"}))
		if len(rig.kept(7)) != 2 || len(rig.store.parts) != 1 {
			t.Errorf("partitions %v", rig.store.parts)
		}
	})

	t.Run("property: every repository's updates go to its own updates partition (362:G35, 362:G36)", func(t *testing.T) {
		check(t, func(id uint32) bool {
			rig := newUpdateRig(t)
			rig.gh.repoID = int(id) + 1
			status, _ := rig.save(t, update())
			return status == http.StatusOK && len(rig.store.parts) == 1 && len(rig.kept(int(id)+1)) == 1
		})
	})
}

func refused(t *testing.T, rig *updateRig, status int, got map[string]any, field string) {
	t.Helper()
	if status != http.StatusBadRequest || !reflect.DeepEqual(got, map[string]any{"error": "invalid-field", "field": field}) {
		t.Errorf("want field %q refused, got %d %v", field, status, got)
	}
	if rig.store.calls != 0 || len(rig.gh.paths) != 0 {
		t.Errorf("a refused update reached the store (%d) or GitHub (%v)", rig.store.calls, rig.gh.paths)
	}
}

func TestUpdateFormChecks(t *testing.T) {
	cases := []struct {
		name    string
		changes map[string]any
		field   string
	}{
		{"no owner", map[string]any{"owner": nil}, "owner"},
		{"dot-dot owner", map[string]any{"owner": ".."}, "owner"},
		{"name with a slash", map[string]any{"name": "a/b"}, "name"},
		{"no issue", map[string]any{"issue": nil}, "issue"},
		{"issue zero", map[string]any{"issue": 0}, "issue"},
		{"issue as text", map[string]any{"issue": "12"}, "issue"},
		{"issue with a fraction", map[string]any{"issue": 1.5}, "issue"},
		{"issue too large for GitHub", map[string]any{"issue": int64(1) << 31}, "issue"},
		{"no day", map[string]any{"day": nil}, "day"},
		{"day that is not real", map[string]any{"day": "2026-02-30"}, "day"},
		{"day in another form", map[string]any{"day": "24/12/2026"}, "day"},
		{"day with a time", map[string]any{"day": "2026-12-24T10:00:00Z"}, "day"},
		{"no words and no no-change mark", map[string]any{"words": nil}, "words"},
		{"words of only spaces", map[string]any{"words": " \n\t "}, "words"},
		{"blocked with no words", map[string]any{"words": "", "blocked": true}, "words"},
		{"words that are not text", map[string]any{"words": 4}, "words"},
		{"next step without ETA", map[string]any{"eta": nil}, "eta"},
		{"ETA without next step", map[string]any{"nextStep": nil}, "nextStep"},
		{"empty next step with ETA", map[string]any{"nextStep": ""}, "nextStep"},
		{"next step that is not text", map[string]any{"nextStep": []string{"a"}}, "nextStep"},
		{"ETA that is not real", map[string]any{"eta": "2027-02-29"}, "eta"},
		{"blocked that is not a boolean", map[string]any{"blocked": "yes"}, "blocked"},
		{"noChange that is not a boolean", map[string]any{"noChange": 1}, "noChange"},
		{"the first wrong field is named", map[string]any{"day": "nope", "eta": "nope", "words": nil}, "day"},
	}
	for _, c := range cases {
		t.Run("refuses "+c.name+" (362:G6)", func(t *testing.T) {
			rig := newUpdateRig(t)
			status, got := rig.save(t, update(c.changes))
			refused(t, rig, status, got, c.field)
		})
	}

	t.Run("property: the words, pair and date rules decide every refusal (362:G6)", func(t *testing.T) {
		check(t, func(words, noChange, next, eta, realDay, realETA bool) bool {
			rig := newUpdateRig(t)
			day, when := "2026-12-24", "2027-01-05"
			if !realDay {
				day = "2026-13-01"
			}
			if !realETA {
				when = "2027-04-31"
			}
			changes := map[string]any{"noChange": noChange, "day": day, "words": nil, "nextStep": nil, "eta": nil}
			fields := update(changes)
			if words {
				fields["words"] = "Did it."
			}
			if next {
				fields["nextStep"] = "Do more."
			}
			if eta {
				fields["eta"] = when
			}
			want := ""
			switch {
			case !realDay:
				want = "day"
			case !words && !noChange:
				want = "words"
			case eta && !next:
				want = "nextStep"
			case next && !eta, eta && !realETA:
				want = "eta"
			}
			status, got := rig.save(t, fields)
			if want == "" {
				return status == http.StatusOK
			}
			return status == http.StatusBadRequest && got["field"] == want && rig.store.calls == 0
		})
	})

	for _, field := range []string{"words", "nextStep"} {
		t.Run("property: "+field+" is kept whole up to 10,000 characters and refused beyond (362:G7)", func(t *testing.T) {
			check(t, func(over int8, wide bool) bool {
				rig := newUpdateRig(t)
				char := "a"
				if wide {
					char = "🚀"
				}
				length := TextCap + int(over)%3
				text := strings.Repeat(char, length)
				status, got := rig.save(t, update(map[string]any{field: text}))
				if length <= 10000 {
					return status == http.StatusOK && got[field] == text
				}
				return status == http.StatusBadRequest && got["field"] == field && rig.store.calls == 0
			})
		})

		t.Run("refuses "+field+" that is not valid Unicode (362:G7)", func(t *testing.T) {
			for _, bad := range []string{"a\xffb", `a\ud800b`, `a\udc00`, `\ud800\u0041`} {
				rig := newUpdateRig(t)
				fields := update(map[string]any{field: "PLACEHOLDER"})
				body := strings.Replace(updateJSON(fields), "PLACEHOLDER", bad, 1)
				status, got := rig.send(t, updateReq(body))
				refused(t, rig, status, got, field)
			}
		})
	}

	t.Run("accepts paired surrogates, an escaped backslash and a real replacement character (362:G7)", func(t *testing.T) {
		for escaped, want := range map[string]string{`\ud83d\ude80`: "🚀", `\\ud800`: `\ud800`, `\ufffd`: "\ufffd", "\ufffd": "\ufffd"} {
			rig := newUpdateRig(t)
			body := strings.Replace(updateJSON(update(map[string]any{"words": "PLACEHOLDER"})), "PLACEHOLDER", escaped, 1)
			status, got := rig.send(t, updateReq(body))
			if status != http.StatusOK || got["words"] != want {
				t.Errorf("%q: %d %v", escaped, status, got)
			}
		}
	})

	t.Run("accepts an ETA before its day and a day that is not today (362:G8)", func(t *testing.T) {
		rig := newUpdateRig(t)
		if status, got := rig.save(t, update(map[string]any{"day": "1999-06-30", "eta": "1999-01-01"})); status != http.StatusOK {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("accepts a no-change update with no words and no next step (362:G8)", func(t *testing.T) {
		rig := newUpdateRig(t)
		status, got := rig.save(t, update(map[string]any{"words": nil, "nextStep": nil, "eta": nil, "noChange": true, "blocked": true}))
		if status != http.StatusOK || got["words"] != "" || got["nextStep"] != "" || got["eta"] != "" {
			t.Errorf("%d %v", status, got)
		}
	})

	t.Run("property: any real day, ETA and wording is accepted (362:G8)", func(t *testing.T) {
		rig := newUpdateRig(t)
		check(t, func(day, eta uint16, words string) bool {
			base := time.Date(1970, 1, 1, 0, 0, 0, 0, time.UTC)
			status, _ := rig.save(t, update(map[string]any{
				"day":   base.AddDate(0, 0, int(day)).Format(time.DateOnly),
				"eta":   base.AddDate(0, 0, int(eta)).Format(time.DateOnly),
				"words": "x" + words,
			}))
			return status == http.StatusOK && utf8.ValidString(words)
		})
	})
}

func TestUpdateRefusesBrowserPages(t *testing.T) {
	browser := func(t *testing.T, method, header, origin string) bool {
		rig := newUpdateRig(t)
		r := updateReq(updateJSON(update()))
		r.RequestContext.HTTP.Method = method
		r.Headers[header] = origin
		res, err := rig.h.Handle(context.Background(), r)
		if err != nil {
			t.Fatal(err)
		}
		_, allowed := res.Headers["access-control-allow-origin"]
		return res.StatusCode == http.StatusForbidden && res.Body == `{"error":"browser-not-accepted"}` &&
			!allowed && rig.store.calls == 0 && len(rig.gh.paths) == 0
	}

	t.Run("refuses the web view, the extension, a stranger, null and an empty origin (362:G14)", func(t *testing.T) {
		for _, method := range []string{"POST", "OPTIONS"} {
			for _, origin := range []string{webOrigin, extOrigin, "https://evil.example", "null", ""} {
				if !browser(t, method, "Origin", origin) {
					t.Errorf("%s from %q was not refused", method, origin)
				}
			}
		}
	})

	t.Run("property: any named origin is refused (362:G14)", func(t *testing.T) {
		check(t, func(origin string) bool { return browser(t, "POST", "origin", origin) })
	})

	t.Run("existing requests refuse and allow the same browser pages as before (362:G34)", func(t *testing.T) {
		rig := newUpdateRig(t)
		data := []string{"/grooming/sync", "/grooming/records", "/grooming/switch", "/grooming/choice", "/grooming/goal",
			"/grooming/place", "/grooming/objective", "/grooming/limit", "/grooming/move", "/grooming/order",
			"/grooming/sprint", "/grooming/milestone"}
		status := func(path, origin string) (int, string) {
			r := req("OPTIONS", path)
			r.Headers = map[string]string{}
			if origin != "" {
				r.Headers["origin"] = origin
			}
			res, err := rig.h.Handle(context.Background(), r)
			if err != nil {
				t.Fatal(err)
			}
			return res.StatusCode, res.Headers["access-control-allow-origin"]
		}
		for _, path := range data {
			for _, origin := range []string{"", "https://evil.example"} {
				if code, _ := status(path, origin); code != http.StatusForbidden {
					t.Errorf("%s from %q: %d", path, origin, code)
				}
			}
			if code, allow := status(path, webOrigin); code != http.StatusNoContent || allow != webOrigin {
				t.Errorf("%s from the web view: %d %q", path, code, allow)
			}
		}
		for _, path := range []string{"/auth/exchange", "/auth/refresh"} {
			res, err := rig.h.Handle(context.Background(), post(path, "https://evil.example", "{}"))
			if err != nil || res.StatusCode != http.StatusForbidden {
				t.Errorf("%s: %v %d", path, err, res.StatusCode)
			}
		}
	})
}

// updateFailures is every way a save is refused, with the status and reason each one gets.
var updateFailures = []struct {
	name   string
	status int
	reason string
	break_ func(rig *updateRig, r *events.APIGatewayV2HTTPRequest)
}{
	{"a browser origin", 403, "browser-not-accepted", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.Headers["origin"] = webOrigin }},
	{"no token", 401, "sign-in-needed", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { delete(r.Headers, "authorization") }},
	{"a body that is not JSON", 400, "unreadable-request", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.Body = "words=hi" }},
	{"a body that is not an object", 400, "unreadable-request", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.Body = `["a"]` }},
	{"a null body", 400, "unreadable-request", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.Body = `null` }},
	{"a broken base64 body", 400, "unreadable-request", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.IsBase64Encoded = true }},
	{"a wrong field", 400, "invalid-field", func(_ *updateRig, r *events.APIGatewayV2HTTPRequest) { r.Body = `{}` }},
	{"a token GitHub rejects", 401, "sign-in-needed", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.status = 401 }},
	{"GitHub's rate limit", 429, "rate-limit", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.status, rig.gh.header = 403, map[string]string{"x-ratelimit-remaining": "0"}
	}},
	{"a rate limit in the answer", 429, "rate-limit", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":null,"errors":[{"type":"RATE_LIMITED"}]}`
	}},
	{"a role below write", 403, "no-write-access", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.permission = "TRIAGE" }},
	{"a repository GitHub hides", 403, "repository-unreadable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":null},"errors":[{"type":"NOT_FOUND","path":["repository"]}]}`
	}},
	{"a request GitHub forbids", 403, "repository-unreadable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.status = 403 }},
	{"an issue GitHub does not find", 404, "issue-not-found", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":{"databaseId":7,"viewerPermission":"WRITE","issue":null}},"errors":[{"type":"NOT_FOUND","path":["repository","issue"]}]}`
	}},
	{"a GitHub outage", 502, "github-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.status = 503 }},
	{"an unreadable GitHub answer", 502, "github-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.raw = `<html>` }},
	{"an unexpected GitHub error", 502, "github-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":null},"errors":[{"type":"SERVICE_UNAVAILABLE","path":["repository"],"message":"github-detail"}]}`
	}},
	{"an answer with no account", 502, "github-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":{"repository":{"databaseId":7,"viewerPermission":"WRITE","issue":{"id":"I_1"}}}}`
	}},
	{"an answer with no issue and no error", 502, "github-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) {
		rig.gh.raw = `{"data":{"viewer":{"id":"U_ada","login":"ada"},"repository":{"databaseId":7,"viewerPermission":"WRITE","issue":null}}}`
	}},
	{"no terminal App", 503, "saving-not-set-up", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.h.Auth.TerminalClientSecret = "" }},
	{"a sign-in from another App", 401, "sign-in-needed", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.gh.checkStatus = 404 }},
	{"a storage fault", 503, "store-unavailable", func(rig *updateRig, _ *events.APIGatewayV2HTTPRequest) { rig.store.failPut = true }},
}

// captureLogs records everything logged, at every level, until the test ends.
func captureLogs(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	old := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(old) })
	return &buf
}

func TestUpdateRefusals(t *testing.T) {
	for _, c := range updateFailures {
		t.Run(c.name+" gets one listed reason and keeps nothing (362:G27, 362:G28)", func(t *testing.T) {
			logs := captureLogs(t)
			rig := newUpdateRig(t)
			r := updateReq(updateJSON(update(map[string]any{"words": "private-words", "nextStep": "private-next"})))
			c.break_(rig, &r)
			res, err := rig.h.Handle(context.Background(), r)
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]string
			if err := json.Unmarshal([]byte(res.Body), &got); err != nil {
				t.Fatal(err)
			}
			if res.StatusCode != c.status || got["error"] != c.reason {
				t.Errorf("got %d %v, want %d %s", res.StatusCode, got, c.status, c.reason)
			}
			if !slices.Contains(updateReasons, got["error"]) {
				t.Errorf("%q is not a listed reason", got["error"])
			}
			delete(got, "error")
			delete(got, "field")
			if len(got) != 0 {
				t.Errorf("a refusal says more than its reason: %v", got)
			}
			if len(rig.kept(7)) != 0 {
				t.Error("a refused update was kept")
			}
			for _, secret := range []string{"private-words", "private-next", "github-detail", updateToken} {
				if strings.Contains(res.Body, secret) || strings.Contains(logs.String(), secret) {
					t.Errorf("%q appears in the refusal or the log", secret)
				}
			}
		})
	}

	t.Run("property: the text never appears in a log or a refusal (362:G28)", func(t *testing.T) {
		logs := captureLogs(t)
		check(t, func(n uint32, which uint8, long bool) bool {
			rig := newUpdateRig(t)
			marker := "private-" + strconv.FormatUint(uint64(n), 10) + "-text"
			text := marker
			if long {
				text += strings.Repeat("a", TextCap)
			}
			r := updateReq(updateJSON(update(map[string]any{"words": text, "nextStep": text})))
			updateFailures[int(which)%len(updateFailures)].break_(rig, &r)
			logs.Reset()
			res, err := rig.h.Handle(context.Background(), r)
			return err == nil && res.StatusCode != http.StatusOK &&
				!strings.Contains(res.Body, marker) && !strings.Contains(logs.String(), marker)
		})
	})

	t.Run("a saved update is not logged (362:G28)", func(t *testing.T) {
		logs := captureLogs(t)
		rig := newUpdateRig(t)
		rig.save(t, update(map[string]any{"words": "private-words", "nextStep": "private-next"}))
		if strings.Contains(logs.String(), "private-") {
			t.Errorf("logged: %s", logs)
		}
	})

	t.Run("is off without sign-in settings (362:G20)", func(t *testing.T) {
		rig := newUpdateRig(t)
		rig.h.Auth = nil
		status, got := rig.save(t, update())
		if status != http.StatusServiceUnavailable || got["error"] != "saving-not-set-up" || !slices.Contains(updateReasons, "saving-not-set-up") {
			t.Errorf("%d %v", status, got)
		}
	})
}

func TestUpdateWritesNothingToGitHub(t *testing.T) {
	t.Run("a save only reads GitHub, with the caller's token (362:G33)", func(t *testing.T) {
		rig := newUpdateRig(t)
		if status, got := rig.save(t, update()); status != http.StatusOK {
			t.Fatalf("%d %v", status, got)
		}
		if !slices.Equal(rig.gh.paths, []string{"/graphql"}) || !strings.HasPrefix(rig.gh.queries[0], "query ") ||
			strings.Contains(rig.gh.queries[0], "mutation") || rig.gh.auths[0] != "Bearer "+updateToken {
			t.Errorf("GitHub got %v %v", rig.gh.paths, rig.gh.queries)
		}
	})

	t.Run("the team's App keeps its two write permissions (362:G33)", func(t *testing.T) {
		if n := strings.Count(readDoc(t, "docs/setup/github-app.md"), ":** Read and write"); n != 2 {
			t.Errorf("the guide grants %d write permissions, want 2", n)
		}
	})
}

func readDoc(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile("../../../" + path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestUpdatePublishedPage(t *testing.T) {
	const page = "docs/setup/daily-updates.md"

	t.Run("states every field, limit, answer and refusal reason (362:G26)", func(t *testing.T) {
		doc := readDoc(t, page)
		flat := strings.Join(strings.Fields(doc), " ")
		for _, field := range []string{"owner", "name", "issue", "day", "words", "nextStep", "eta", "blocked", "noChange"} {
			if !strings.Contains(doc, "| `"+field+"` |") {
				t.Errorf("the page lacks the field %q", field)
			}
		}
		for _, reason := range updateReasons {
			if !strings.Contains(doc, "`"+reason+"`") {
				t.Errorf("the page lacks the reason %q", reason)
			}
		}
		for _, f := range updateFailures {
			if !strings.Contains(doc, "| "+strconv.Itoa(f.status)+" | `"+f.reason+"`") {
				t.Errorf("the page lacks %d %q", f.status, f.reason)
			}
		}
		for _, want := range []string{"POST /updates", "`authorization: Bearer <token>`", "10,000 characters", "`engineer`", "YYYY-MM-DD", "`Origin`",
			"Do not release or update a deployed backend"} {
			if !strings.Contains(flat, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})

	t.Run("the page's example request is accepted as written (362:G26)", func(t *testing.T) {
		_, rest, found := strings.Cut(readDoc(t, page), "```json\n")
		example, rest, _ := strings.Cut(rest, "```")
		if !found {
			t.Fatal("no example request")
		}
		rig := newUpdateRig(t)
		status, got := rig.send(t, updateReq(example))
		if status != http.StatusOK {
			t.Fatalf("%d %v", status, got)
		}
		_, rest, _ = strings.Cut(rest, "```json\n")
		answer, _, _ := strings.Cut(rest, "```")
		var want map[string]any
		if err := json.Unmarshal([]byte(answer), &want); err != nil {
			t.Fatal(err)
		}
		want["engineer"] = got["engineer"]
		if !reflect.DeepEqual(got, want) {
			t.Errorf("the page's example answer %v differs from %v", want, got)
		}
	})

	t.Run("says which issue to name (408:G12)", func(t *testing.T) {
		flat := flatten(docSection(t, page, "Which issue to name"))
		for _, want := range []string{
			"Name the epic: the first epic above the story you worked on, whether or not that epic is in the sprint.",
			"Send the epic's own repository and number",
			"Naming a story as well is optional.",
			"When an issue has no epic above it, name the issue itself.",
		} {
			if !strings.Contains(flat, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})

	t.Run("the standards name both partitions (362:G35)", func(t *testing.T) {
		for _, path := range []string{"docs/system/standards/standards.md", "docs/system/stack.md", "docs/setup/github-app.md"} {
			if !strings.Contains(readDoc(t, path), "a second partition") {
				t.Errorf("%s does not name the second partition", path)
			}
		}
	})
}
