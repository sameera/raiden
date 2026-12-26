package handler

import (
	"context"
	"encoding/json"
	"math/rand"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/quick"
	"time"

	"github.com/aws/aws-lambda-go/events"
)

// Epic #364, story #395: the sheet's History tab reads every saved update of one issue.

const historyPath = "/updates/history"

// history answers the history read's query: the issue numbered n has the identity "I_n".
func (g *graphGitHub) history(write func(any), vars map[string]any) {
	if g.missingRepo {
		write(map[string]any{"data": map[string]any{"repository": nil},
			"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository"}}}})
		return
	}
	n, _ := vars["number"].(float64)
	repo := g.readerRepo()
	if n == 404 {
		repo["issue"] = nil
		write(map[string]any{"data": map[string]any{"repository": repo},
			"errors": []any{map[string]any{"type": "NOT_FOUND", "path": []any{"repository", "issue"}}}})
		return
	}
	repo["issue"] = map[string]any{"id": "I_" + strconv.Itoa(int(n))}
	write(g.withReaderErrors(map[string]any{"data": map[string]any{"repository": repo}}))
}

func historyReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = historyPath
	return r
}

func historyBody(issue int, day string) string {
	b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "issue": issue, "today": day})
	return string(b)
}

type historyEntry struct {
	Day      string `json:"day"`
	Engineer int    `json:"engineer"`
	Login    string `json:"login"`
	Words    string `json:"words"`
	NextStep string `json:"nextStep"`
	ETA      string `json:"eta"`
	Blocked  bool   `json:"blocked"`
	NoChange bool   `json:"noChange"`
}

func readHistoryAnswer(t *testing.T, h *Handler, issue int) []historyEntry {
	t.Helper()
	res, err := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(issue, today)))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("status %d body %s err %v", res.StatusCode, res.Body, err)
	}
	var out struct{ Updates []historyEntry }
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatal(err)
	}
	return out.Updates
}

// savedHistory is a random set of saved updates, at most one for each engineer and day.
type savedHistory []kept

func (savedHistory) Generate(r *rand.Rand, _ int) reflect.Value {
	var h savedHistory
	seen := map[string]bool{}
	texts := []string{"", "  two  spaces\n\n<b>[x](http://e)</b>\ttab 🎉 ", "line\r\nline", "plain"}
	for n := r.Intn(20); n > 0; n-- {
		day := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC).AddDate(0, 0, r.Intn(40)-34).Format(time.DateOnly)
		who := []string{"ada", "bob", "cy"}[r.Intn(3)]
		if !seen[day+who] {
			seen[day+who] = true
			h = append(h, kept{issue: "I_1", day: day, engineer: who, words: texts[r.Intn(len(texts))] + day + who,
				blocked: r.Intn(3) == 0, noChange: r.Intn(3) == 0})
		}
	}
	return reflect.ValueOf(h)
}

func TestHistoryHoldsEveryUpdateOnce(t *testing.T) {
	t.Run("every saved update once, word for word, except one more than two days ahead (364:G1, 364:G5)", func(t *testing.T) {
		property := func(saved savedHistory) bool {
			h, s, _ := rig(t, saved...)
			keep(s, readPartition, kept{issue: "I_10", day: today, engineer: "eve", words: "ANOTHER-ISSUE"})
			keep(s, "updates#8", kept{issue: "I_1", day: today, engineer: "eve", words: "OTHER-REPOSITORY"})
			var want []string
			for _, k := range saved {
				if k.day <= "2026-12-22" {
					want = append(want, k.day+"|"+k.engineer+"|"+k.words+"|SECRET-NEXT-STEP|2031-01-01|"+strconv.FormatBool(k.blocked)+strconv.FormatBool(k.noChange))
				}
			}
			var got []string
			numbers := map[int]string{}
			for _, e := range readHistoryAnswer(t, h, 1) {
				got = append(got, e.Day+"|"+e.Login+"|"+e.Words+"|"+e.NextStep+"|"+e.ETA+"|"+strconv.FormatBool(e.Blocked)+strconv.FormatBool(e.NoChange))
				// One number for one engineer, inside this answer.
				if who, ok := numbers[e.Engineer]; (ok && who != e.Login) || e.Engineer < 1 {
					return false
				}
				numbers[e.Engineer] = e.Login
			}
			names := map[string]bool{}
			for _, who := range numbers {
				if names[who] {
					return false
				}
				names[who] = true
			}
			slices.Sort(want)
			slices.Sort(got)
			return slices.Equal(got, want)
		}
		if err := quick.Check(property, &quick.Config{MaxCount: 200}); err != nil {
			t.Fatal(err)
		}
	})
	t.Run("an answer holds no save time and no permanent identity (364:G5)", func(t *testing.T) {
		h, s, _ := rig(t, kept{issue: "I_1", day: today, engineer: "ada", words: "w"})
		for _, item := range s.parts[readPartition] {
			item.Attrs["savedAt"] = "2026-12-20T10:11:12Z"
		}
		res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(1, today)))
		for _, bad := range []string{"U_ada", "savedAt", "10:11:12", "issueNumber"} {
			if strings.Contains(res.Body, bad) {
				t.Errorf("answer holds %q: %s", bad, res.Body)
			}
		}
	})
	t.Run("a renamed engineer keeps one number (364:G5)", func(t *testing.T) {
		h, s, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-18", engineer: "ada", words: "before"},
			kept{issue: "I_1", day: "2026-12-19", engineer: "ada", words: "after"},
		)
		for _, item := range s.parts[readPartition] {
			if item.Attrs["words"] == "after" {
				item.Attrs["login"] = "ada-new"
			}
		}
		got := readHistoryAnswer(t, h, 1)
		if len(got) != 2 || got[0].Engineer != got[1].Engineer || got[0].Login != "ada-new" || got[1].Login != "ada" {
			t.Fatalf("got %+v", got)
		}
	})
	t.Run("an issue with no update answers an empty list", func(t *testing.T) {
		h, _, _ := rig(t)
		res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(1, today)))
		if res.StatusCode != 200 || res.Body != `{"updates":[]}` {
			t.Fatal(res.StatusCode, res.Body)
		}
	})
}

func TestHistoryTooLong(t *testing.T) {
	t.Run("an answer past the size limit fails with its own reason and no partial list (364:G10, 364:G6)", func(t *testing.T) {
		logs := captureLogs(t)
		h, s, _ := rig(t)
		for i := range 700 {
			day := time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, i).Format(time.DateOnly)
			keep(s, readPartition, kept{issue: "I_1", day: day, engineer: "ada", words: "SECRET-WORDS" + strings.Repeat("x", TextCap)})
		}
		res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(1, today)))
		if res.StatusCode != http.StatusRequestEntityTooLarge || res.Body != `{"error":"history-too-long"}` {
			t.Fatal(res.StatusCode, len(res.Body))
		}
		if strings.Contains(logs.String(), "SECRET") {
			t.Fatal("logged an update")
		}
	})
}

// refusals is every way the two reads are refused.
func refusals() []struct {
	name, origin, token string
	g                   *graphGitHub
	want                int
} {
	return []struct {
		name, origin, token string
		g                   *graphGitHub
		want                int
	}{
		{"hidden repository", webOrigin, secretToken, &graphGitHub{databaseID: 7, missingRepo: true}, 403},
		{"repository with no identity", webOrigin, secretToken, &graphGitHub{}, 502},
		{"unknown origin", "https://evil.example", secretToken, personal("ADMIN"), 403},
		{"no origin", "", secretToken, personal("ADMIN"), 403},
		{"no token", webOrigin, "", personal("ADMIN"), 401},
		{"credentials rejected", webOrigin, secretToken, &graphGitHub{databaseID: 7, reject: true}, 401},
		{"rate limited", webOrigin, secretToken, &graphGitHub{databaseID: 7, rateLimited: true}, 429},
	}
}

func TestHistoryAccess(t *testing.T) {
	saved := kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"}
	t.Run("answers any role that can read, asking GitHub on each request (364:G3)", func(t *testing.T) {
		for _, role := range []string{"ADMIN", "WRITE", "TRIAGE", "READ"} {
			h, s, g := rig(t)
			g.permission = role
			keep(s, readPartition, saved)
			readHistoryAnswer(t, h, 1)
			readHistoryAnswer(t, h, 1)
			if len(g.queries) != 2 || mutations(g) != 0 || len(projectTraffic(g)) != 0 {
				t.Fatalf("%s: %v", role, g.queries)
			}
		}
	})
	t.Run("a refusal holds no update, next step, ETA or name and reads nothing (364:G3, 364:G4, 364:G6)", func(t *testing.T) {
		for _, c := range refusals() {
			logs := captureLogs(t)
			for path, req := range map[string]events.APIGatewayV2HTTPRequest{
				"history": historyReq(c.origin, c.token, historyBody(1, today)),
				"sprint":  readUpdatesReq(c.origin, c.token, readBody(today, "I_1")),
			} {
				s := newMemStore()
				keep(s, readPartition, saved)
				res, _ := syncHandler(t, c.g, s).Handle(context.Background(), req)
				if res.StatusCode != c.want || s.calls != 0 {
					t.Errorf("%s %s: status %d calls %d", c.name, path, res.StatusCode, s.calls)
				}
				for _, bad := range []string{"SECRET", "2031-01-01", "ada"} {
					if strings.Contains(res.Body, bad) {
						t.Errorf("%s %s: body holds %q", c.name, path, bad)
					}
				}
			}
			if strings.Contains(logs.String(), "SECRET") {
				t.Errorf("%s: logged an update", c.name)
			}
		}
	})
	t.Run("an issue the repository does not hold reads nothing (364:G3)", func(t *testing.T) {
		h, s, _ := rig(t, saved)
		res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(404, today)))
		if res.StatusCode != 404 || s.calls != 0 || strings.Contains(res.Body, "SECRET") {
			t.Fatal(res.StatusCode, res.Body)
		}
	})
	t.Run("refuses an unreadable body before asking or reading anything (364:G3)", func(t *testing.T) {
		for _, body := range []string{"nope", historyBody(0, today), historyBody(-1, today), historyBody(1<<31, today), historyBody(1, "2026-13-01"),
			`{"owner":"..","name":"x","issue":1,"today":"2026-12-20"}`} {
			h, s, g := rig(t, saved)
			res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, body))
			if res.StatusCode != 400 || s.calls != 0 || len(g.queries) != 0 {
				t.Errorf("%s: %d", body, res.StatusCode)
			}
		}
	})
	t.Run("answers the preflight of a configured address only (364:G3)", func(t *testing.T) {
		h, s, g := rig(t, saved)
		for origin, want := range map[string]int{webOrigin: 204, extOrigin: 204, "https://evil.example": 403} {
			r := historyReq(origin, "", "")
			r.RequestContext.HTTP.Method = "OPTIONS"
			if res, _ := h.Handle(context.Background(), r); res.StatusCode != want {
				t.Errorf("%s: %d", origin, res.StatusCode)
			}
		}
		if s.calls != 0 || len(g.queries) != 0 {
			t.Fatal("a preflight read something")
		}
	})
	t.Run("a failed store read is refused and logs no update (364:G10, 364:G6)", func(t *testing.T) {
		logs := captureLogs(t)
		h, s, _ := rig(t, saved)
		s.fail = true
		res, _ := h.Handle(context.Background(), historyReq(webOrigin, secretToken, historyBody(1, today)))
		if res.StatusCode != 503 || strings.Contains(res.Body+logs.String(), "SECRET") {
			t.Fatal(res.StatusCode, res.Body)
		}
	})
	t.Run("a successful read logs no words or next step (364:G6)", func(t *testing.T) {
		logs := captureLogs(t)
		h, _, _ := rig(t, saved)
		readHistoryAnswer(t, h, 1)
		if strings.Contains(logs.String(), "SECRET") {
			t.Fatal(logs.String())
		}
	})
}

func TestHistoryLeavesOtherReadsAsTheyWere(t *testing.T) {
	saved := kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"}
	t.Run("the sprint read still holds no next step, ETA or identity (364:G33)", func(t *testing.T) {
		h, _, _ := rig(t, saved)
		readHistoryAnswer(t, h, 1)
		res, _ := h.Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, readBody(today, "I_1")))
		for _, bad := range []string{"SECRET-NEXT-STEP", "2031-01-01", "U_ada", "nextStep", "eta", "engineer"} {
			if strings.Contains(res.Body, bad) {
				t.Errorf("answer holds %q: %s", bad, res.Body)
			}
		}
	})
	t.Run("no planning request returns a daily update (364:G34)", func(t *testing.T) {
		for _, path := range []string{"/grooming/records", "/grooming/sync", "/grooming/choice"} {
			h, s, _ := rig(t, saved)
			r := syncReq(webOrigin, secretToken, widgets)
			r.RawPath = path
			res, _ := h.Handle(context.Background(), r)
			if strings.Contains(res.Body, "SECRET") {
				t.Errorf("%s: %s", path, res.Body)
			}
			if len(s.parts[readPartition]) != 1 {
				t.Errorf("%s changed the updates partition", path)
			}
		}
	})
}

func TestHistoryPublishedPage(t *testing.T) {
	t.Run("the page says who can read every update with its next step and ETA, and where (364:G7)", func(t *testing.T) {
		flat := strings.Join(strings.Fields(readDoc(t, "docs/setup/daily-updates.md")), " ")
		for _, want := range []string{
			"anyone who can read the repository on GitHub can read every saved update on an issue, with its next step and ETA, however old.",
			"On a public repository, only its members can read them.",
			"The History tab of the issue sheet shows them.",
		} {
			if !strings.Contains(flat, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})
}
