package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"math/rand"
	"reflect"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"
	"testing/quick"
	"time"

	"github.com/aws/aws-lambda-go/events"

	"github.com/raiden/raiden/backend/internal/store"
)

// Epic #363, story #385: Raiden gives its pages the saved updates of the issues they list.

const (
	updatesReadPath = "/updates/read"
	readPartition   = "updates#7"
	today           = "2026-12-20"
)

// QueryNewest gives the records under a sort key prefix, newest first, until visit says stop.
func (m *memStore) QueryNewest(_ context.Context, pk, prefix string, visit func(store.Item) bool) error {
	m.calls++
	if m.fail {
		return context.DeadlineExceeded
	}
	var keys []string
	for sk := range m.parts[pk] {
		if strings.HasPrefix(sk, prefix) {
			keys = append(keys, sk)
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(keys)))
	for _, sk := range keys {
		if !visit(m.parts[pk][sk]) {
			break
		}
	}
	return nil
}

type kept struct {
	issue, day, engineer, words string
	blocked, noChange           bool
}

// keep stores one update as the save does, next step and ETA included.
func keep(s *memStore, partition string, k kept) {
	if s.parts[partition] == nil {
		s.parts[partition] = map[string]store.Item{}
	}
	sk := updatePrefix + k.issue + "#" + k.day + "#U_" + k.engineer
	s.parts[partition][sk] = store.Item{SK: sk, Attrs: map[string]string{
		"issue": k.issue, "issueNumber": "1", "day": k.day, "engineer": "U_" + k.engineer, "login": k.engineer,
		"words": k.words, "nextStep": "SECRET-NEXT-STEP", "eta": "2031-01-01",
		"blocked": strconv.FormatBool(k.blocked), "noChange": strconv.FormatBool(k.noChange),
	}}
}

func readUpdatesReq(origin, token, body string) events.APIGatewayV2HTTPRequest {
	r := syncReq(origin, token, body)
	r.RawPath = updatesReadPath
	return r
}

func readBody(day string, issues ...string) string {
	b, _ := json.Marshal(map[string]any{"owner": "acme", "name": "widgets", "issues": issues, "today": day})
	return string(b)
}

type answeredEntry struct {
	SavedAt           string
	Login, Words      string
	Blocked, NoChange bool
}

type answeredDay struct {
	Day     string
	Entries []answeredEntry
}

type answeredIssue struct {
	Issue      string
	Day        string
	Entries    []answeredEntry
	LastChange *answeredDay
}

func readAnswer(t *testing.T, h *Handler, day string, issues ...string) map[string]answeredIssue {
	t.Helper()
	res, err := h.Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, readBody(day, issues...)))
	if err != nil || res.StatusCode != 200 {
		t.Fatalf("status %d body %s err %v", res.StatusCode, res.Body, err)
	}
	var out struct{ Issues []answeredIssue }
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatal(err)
	}
	got := map[string]answeredIssue{}
	for _, i := range out.Issues {
		got[i.Issue] = i
	}
	return got
}

func rig(t *testing.T, records ...kept) (*Handler, *memStore, *graphGitHub) {
	t.Helper()
	g, s := personal("READ"), newMemStore()
	for _, k := range records {
		keep(s, readPartition, k)
	}
	return syncHandler(t, g, s), s, g
}

func TestUpdatesReadLatestDay(t *testing.T) {
	words := "  two  spaces\n\n<b>[x](http://e)</b>\ttab 🎉 "
	t.Run("returns the latest day word for word, one entry each (363:G16)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-18", engineer: "ada", words: "old"},
			kept{issue: "I_1", day: "2026-12-19", engineer: "bob", words: words, blocked: true},
			kept{issue: "I_1", day: "2026-12-19", engineer: "ada", words: "mine"},
			kept{issue: "I_10", day: "2026-12-20", engineer: "eve", words: "another issue"},
		)
		got := readAnswer(t, h, today, "I_1", "I_2")
		want := answeredIssue{Issue: "I_1", Day: "2026-12-19", Entries: []answeredEntry{
			{Login: "ada", Words: "mine"}, {Login: "bob", Words: words, Blocked: true},
		}}
		if len(got) != 1 || !reflect.DeepEqual(got["I_1"], want) {
			t.Fatalf("got %+v", got)
		}
	})
	t.Run("counts one or two days ahead as today and hides later dates (363:G18)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-20", engineer: "ada", words: "today"},
			kept{issue: "I_1", day: "2026-12-22", engineer: "ada", words: "two ahead"},
			kept{issue: "I_1", day: "2026-12-21", engineer: "bob", words: "one ahead"},
			kept{issue: "I_1", day: "2026-12-23", engineer: "cy", words: "three ahead"},
			kept{issue: "I_1", day: "2027-12-20", engineer: "ada", words: "wrong year"},
			kept{issue: "I_2", day: "2026-12-23", engineer: "cy", words: "only far ahead"},
		)
		got := readAnswer(t, h, today, "I_1", "I_2")
		want := answeredIssue{Issue: "I_1", Day: today, Entries: []answeredEntry{
			{Login: "ada", Words: "two ahead"}, {Login: "bob", Words: "one ahead"},
		}}
		if len(got) != 1 || !reflect.DeepEqual(got["I_1"], want) {
			t.Fatalf("got %+v", got)
		}
	})
}

func TestUpdatesReadNoChange(t *testing.T) {
	t.Run("adds the most recent earlier change when the whole latest day is no change (363:G19)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-10", engineer: "ada", words: "older change"},
			kept{issue: "I_1", day: "2026-12-14", engineer: "ada", words: "change a"},
			kept{issue: "I_1", day: "2026-12-14", engineer: "bob", noChange: true},
			kept{issue: "I_1", day: "2026-12-14", engineer: "cy", words: "change c", blocked: true},
			kept{issue: "I_1", day: "2026-12-16", engineer: "ada", noChange: true},
			kept{issue: "I_1", day: "2026-12-18", engineer: "bob", noChange: true, words: "waiting"},
		)
		got := readAnswer(t, h, today, "I_1")["I_1"]
		want := &answeredDay{Day: "2026-12-14", Entries: []answeredEntry{
			{Login: "ada", Words: "change a"}, {Login: "cy", Words: "change c", Blocked: true},
		}}
		if got.Day != "2026-12-18" || len(got.Entries) != 1 || !got.Entries[0].NoChange || got.Entries[0].Words != "waiting" || !reflect.DeepEqual(got.LastChange, want) {
			t.Fatalf("got %+v %+v", got, got.LastChange)
		}
	})
	t.Run("sends no earlier change when someone changed on the latest day (363:G19)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-14", engineer: "ada", words: "earlier"},
			kept{issue: "I_1", day: "2026-12-18", engineer: "ada", noChange: true},
			kept{issue: "I_1", day: "2026-12-18", engineer: "bob", words: "moved"},
		)
		if got := readAnswer(t, h, today, "I_1")["I_1"]; got.LastChange != nil || len(got.Entries) != 2 {
			t.Fatalf("got %+v", got)
		}
	})
	t.Run("keeps a change that the engineer's later update of the shown day displaces (363:G19)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-14", engineer: "ada", words: "older change"},
			kept{issue: "I_1", day: "2026-12-20", engineer: "ada", words: "built it"},
			kept{issue: "I_1", day: "2026-12-21", engineer: "ada", noChange: true},
		)
		got := readAnswer(t, h, today, "I_1")["I_1"]
		want := &answeredDay{Day: today, Entries: []answeredEntry{{Login: "ada", Words: "built it"}}}
		if got.Day != today || len(got.Entries) != 1 || !got.Entries[0].NoChange || !reflect.DeepEqual(got.LastChange, want) {
			t.Fatalf("got %+v %+v", got, got.LastChange)
		}
	})
	t.Run("sends no earlier change when every update is no change (363:G20)", func(t *testing.T) {
		h, _, _ := rig(t,
			kept{issue: "I_1", day: "2026-12-14", engineer: "ada", noChange: true},
			kept{issue: "I_1", day: "2026-12-18", engineer: "ada", noChange: true},
		)
		if got := readAnswer(t, h, today, "I_1")["I_1"]; got.LastChange != nil || got.Day != "2026-12-18" || !got.Entries[0].NoChange {
			t.Fatalf("got %+v", got)
		}
	})
}

// history is a random set of saved updates around today, at most one for each engineer and day.
type history []kept

func (history) Generate(r *rand.Rand, _ int) reflect.Value {
	var h history
	seen := map[string]bool{}
	for n := r.Intn(14); n > 0; n-- {
		day := time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC).AddDate(0, 0, r.Intn(12)-6).Format(time.DateOnly)
		who := []string{"ada", "bob", "cy"}[r.Intn(3)]
		if !seen[day+who] {
			seen[day+who] = true
			h = append(h, kept{issue: "I_1", day: day, engineer: who, words: day + " " + who, noChange: r.Intn(3) > 0})
		}
	}
	return reflect.ValueOf(h)
}

// expected works the answer out from the whole history, the slow and plain way.
func expected(h history) *answeredIssue {
	shown := func(k kept) string { return min(k.day, today) }
	var usable []kept
	for _, k := range h {
		if k.day <= "2026-12-22" {
			usable = append(usable, k)
		}
	}
	if len(usable) == 0 {
		return nil
	}
	latest := ""
	for _, k := range usable {
		latest = max(latest, shown(k))
	}
	byName := func(e []answeredEntry) {
		slices.SortFunc(e, func(a, b answeredEntry) int { return strings.Compare(a.Login, b.Login) })
	}
	picked := map[string]kept{}
	for _, k := range usable {
		if shown(k) == latest && k.day > picked[k.engineer].day {
			picked[k.engineer] = k
		}
	}
	out := &answeredIssue{Issue: "I_1", Day: latest}
	allNoChange := true
	for _, k := range picked {
		out.Entries = append(out.Entries, answeredEntry{Login: k.engineer, Words: k.words, NoChange: k.noChange})
		allNoChange = allNoChange && k.noChange
	}
	byName(out.Entries)
	// A change that the same engineer's later update displaced from the latest day is the last one.
	displaced := map[string]kept{}
	for _, k := range usable {
		if allNoChange && !k.noChange && shown(k) == latest && k.day > displaced[k.engineer].day {
			displaced[k.engineer] = k
		}
	}
	if len(displaced) > 0 {
		out.LastChange = &answeredDay{Day: latest}
		for _, k := range displaced {
			out.LastChange.Entries = append(out.LastChange.Entries, answeredEntry{Login: k.engineer, Words: k.words})
		}
		byName(out.LastChange.Entries)
		return out
	}
	last := ""
	for _, k := range usable {
		if allNoChange && !k.noChange && shown(k) < latest {
			last = max(last, shown(k))
		}
	}
	if last != "" {
		out.LastChange = &answeredDay{Day: last}
		for _, k := range usable {
			if shown(k) == last && !k.noChange {
				out.LastChange.Entries = append(out.LastChange.Entries, answeredEntry{Login: k.engineer, Words: k.words})
			}
		}
		byName(out.LastChange.Entries)
	}
	return out
}

func TestUpdatesReadMatchesTheWholeHistory(t *testing.T) {
	t.Run("for any history (363:G16, 363:G18, 363:G19, 363:G20)", func(t *testing.T) {
		property := func(h history) bool {
			handler, _, _ := rig(t, h...)
			got, ok := readAnswer(t, handler, today, "I_1")["I_1"]
			want := expected(h)
			if want == nil {
				return !ok
			}
			return reflect.DeepEqual(got, *want)
		}
		if err := quick.Check(property, &quick.Config{MaxCount: 300}); err != nil {
			t.Fatal(err)
		}
	})
}

func TestUpdatesReadAnswerHoldsOnlyWhatThePageShows(t *testing.T) {
	t.Run("only the asked issues of the named repository, no next step, ETA or identity (363:G32)", func(t *testing.T) {
		h, s, _ := rig(t,
			kept{issue: "I_1", day: today, engineer: "ada", words: "asked"},
			kept{issue: "I_2", day: today, engineer: "ada", words: "NOT-ASKED"},
		)
		keep(s, "updates#8", kept{issue: "I_1", day: today, engineer: "bob", words: "OTHER-REPOSITORY"})
		res, _ := h.Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, readBody(today, "I_1")))
		for _, bad := range []string{"NOT-ASKED", "OTHER-REPOSITORY", "SECRET-NEXT-STEP", "2031-01-01", "U_ada", "nextStep", "eta", "engineer"} {
			if strings.Contains(res.Body, bad) {
				t.Errorf("answer holds %q: %s", bad, res.Body)
			}
		}
		if !strings.Contains(res.Body, "asked") {
			t.Fatal(res.Body)
		}
	})
	t.Run("refuses an unreadable body before reading anything (363:G32)", func(t *testing.T) {
		many := make([]string, 51)
		for i := range many {
			many[i] = "I_" + strconv.Itoa(i)
		}
		for _, body := range []string{"nope", readBody(today), readBody(today, many...), readBody(today, "I_1#2026"), readBody("2026-13-01", "I_1"),
			`{"owner":"..","name":"x","issues":["I_1"],"today":"2026-12-20"}`} {
			h, s, g := rig(t)
			res, _ := h.Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, body))
			if res.StatusCode != 400 || s.calls != 0 || len(g.queries) != 0 {
				t.Errorf("%s: %d, %d store calls", body, res.StatusCode, s.calls)
			}
		}
		h, _, _ := rig(t)
		if res, _ := h.Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, readBody(today, many[:50]...))); res.StatusCode != 200 {
			t.Fatal(res.Body)
		}
	})
}

func TestUpdatesReadAccess(t *testing.T) {
	saved := kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"}
	t.Run("answers any role that can read, asking GitHub on each request (363:G31)", func(t *testing.T) {
		for _, role := range []string{"ADMIN", "WRITE", "TRIAGE", "READ"} {
			g, s := personal(role), newMemStore()
			keep(s, readPartition, saved)
			h := syncHandler(t, g, s)
			readAnswer(t, h, today, "I_1")
			readAnswer(t, h, today, "I_1")
			if len(g.queries) != 2 || mutations(g) != 0 || len(projectTraffic(g)) != 0 {
				t.Fatalf("%s: %v", role, g.queries)
			}
		}
	})
	cases := []struct {
		name, origin, token string
		g                   *graphGitHub
		want                int
	}{
		{"hidden repository", webOrigin, secretToken, &graphGitHub{databaseID: 7, missingRepo: true}, 403},
		{"unknown origin", "https://evil.example", secretToken, personal("ADMIN"), 403},
		{"no origin", "", secretToken, personal("ADMIN"), 403},
		{"no token", webOrigin, "", personal("ADMIN"), 401},
		{"credentials rejected", webOrigin, secretToken, &graphGitHub{databaseID: 7, reject: true}, 401},
		{"rate limited", webOrigin, secretToken, &graphGitHub{databaseID: 7, rateLimited: true}, 429},
	}
	for _, c := range cases {
		t.Run(c.name+" gets no words (363:G31, 363:G34)", func(t *testing.T) {
			s := newMemStore()
			keep(s, readPartition, saved)
			res, _ := syncHandler(t, c.g, s).Handle(context.Background(), readUpdatesReq(c.origin, c.token, readBody(today, "I_1")))
			if res.StatusCode != c.want || strings.Contains(res.Body, "SECRET-WORDS") || s.calls != 0 {
				t.Fatalf("status %d body %s calls %d", res.StatusCode, res.Body, s.calls)
			}
			if (c.token == "" || c.origin != webOrigin) && len(c.g.queries) != 0 {
				t.Fatalf("called GitHub: %v", c.g.queries)
			}
		})
	}
	t.Run("answers the preflight of a configured address only (363:G34)", func(t *testing.T) {
		h, s, g := rig(t, saved)
		for origin, want := range map[string]int{webOrigin: 204, extOrigin: 204, "https://evil.example": 403} {
			r := readUpdatesReq(origin, "", "")
			r.RequestContext.HTTP.Method = "OPTIONS"
			if res, _ := h.Handle(context.Background(), r); res.StatusCode != want {
				t.Errorf("%s: %d", origin, res.StatusCode)
			}
		}
		if s.calls != 0 || len(g.queries) != 0 {
			t.Fatal("a preflight read something")
		}
	})
}

func TestUpdatesReadKeepsSecrets(t *testing.T) {
	var logs bytes.Buffer
	before := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(before) })
	var bodies strings.Builder
	for _, c := range []struct {
		g    *graphGitHub
		fail bool
	}{{personal("READ"), false}, {personal("READ"), true}, {&graphGitHub{databaseID: 7, reject: true}, false}} {
		s := newMemStore()
		keep(s, readPartition, kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"})
		s.fail = c.fail
		res, _ := syncHandler(t, c.g, s).Handle(context.Background(), readUpdatesReq(webOrigin, secretToken, readBody(today, "I_1")))
		if res.StatusCode != 200 {
			bodies.WriteString(res.Body)
		}
		if strings.Contains(res.Body, secretToken) {
			t.Errorf("answer returns the sign-in (363:G43)")
		}
		for _, items := range s.parts {
			for _, it := range items {
				for _, v := range it.Attrs {
					if strings.Contains(v, secretToken) {
						t.Errorf("a record stores the sign-in")
					}
				}
			}
		}
	}
	t.Run("words never reach a log or a refusal (363:G33)", func(t *testing.T) {
		if strings.Contains(logs.String()+bodies.String(), "SECRET-WORDS") {
			t.Fatal(logs.String() + bodies.String())
		}
	})
	t.Run("the sign-in is never logged or returned (363:G43)", func(t *testing.T) {
		if logs.Len() == 0 || strings.Contains(logs.String()+bodies.String(), secretToken) {
			t.Fatal(logs.String())
		}
	})
}

func TestUpdatesStayApartFromPlanning(t *testing.T) {
	t.Run("the Grooming sync returns no update (363:G44)", func(t *testing.T) {
		h, _, _ := rig(t, kept{issue: "I_1", day: today, engineer: "ada", words: "SECRET-WORDS"})
		res, _ := h.Handle(context.Background(), syncReq(webOrigin, secretToken, widgets))
		if res.StatusCode != 200 || strings.Contains(res.Body, "SECRET-WORDS") {
			t.Fatal(res.StatusCode, res.Body)
		}
	})
	t.Run("saving an update still refuses a configured browser address (363:G44)", func(t *testing.T) {
		rig := newUpdateRig(t)
		for _, method := range []string{"POST", "OPTIONS"} {
			r := syncReq(webOrigin, updateToken, "{}")
			r.RawPath = "/updates"
			r.RequestContext.HTTP.Method = method
			res, _ := rig.h.Handle(context.Background(), r)
			if res.StatusCode != 403 || res.Headers["access-control-allow-origin"] != "" || rig.store.calls != 0 {
				t.Fatalf("%s: %d %s", method, res.StatusCode, res.Body)
			}
		}
	})
}

func TestPublishedPageSaysWhoReadsUpdates(t *testing.T) {
	// Epic #393 (D6) replaced the wording that #363 gave this section.
	t.Run("names readers of the repository and public repositories (363:G35)", func(t *testing.T) {
		section := flatten(docSection(t, dailyPage, "Who can read"))
		for _, want := range []string{"anyone who can read the repository on GitHub", "On a public repository, only its members"} {
			if !strings.Contains(section, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
		if strings.Contains(flatten(readDoc(t, dailyPage)), "No Raiden page shows updates yet") {
			t.Error("the page still says no page shows updates")
		}
	})
	t.Run("says who can read updates on each kind of repository, why the read role is shut out and what to ask for (393:G18)", func(t *testing.T) {
		section := flatten(docSection(t, dailyPage, "Who can read"))
		for _, want := range []string{
			"On a private or internal repository, anyone who can read the repository on GitHub can read every saved update",
			"On a public repository, only its members can read them. A member has the triage role or higher: triage, moderate, write, maintain or admin.",
			"The read role is not enough on a public repository. GitHub gives that role to every stranger there, so Raiden cannot tell",
			"ask for the triage role or, on a personal repository, to be added as a collaborator",
		} {
			if !strings.Contains(section, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})
	t.Run("keeps the advice on what not to write and the note about save times (393:G18)", func(t *testing.T) {
		section := flatten(docSection(t, dailyPage, "Who can read"))
		for _, want := range []string{
			"Write nothing in an update that those people must not see, about people, customers or security for example.",
			"They also see when Raiden received each update, so over time they can see when an engineer works.",
		} {
			if !strings.Contains(section, want) {
				t.Errorf("the page lacks %q", want)
			}
		}
	})
	t.Run("nothing on the page opens a public repository's updates to any signed-in GitHub user (393:G19)", func(t *testing.T) {
		everyone := regexp.MustCompile(`(?i)\b(any|every|all) (signed-in|GitHub) `)
		anyReader := regexp.MustCompile(`(?i)\b(anyone|everyone|whoever|any person|every person)\b.*\bread`)
		for _, sentence := range strings.Split(flatten(readDoc(t, dailyPage)), ". ") {
			if everyone.MatchString(sentence) || strings.Contains(sentence, "includes the read role") {
				t.Errorf("the page says %q", sentence)
			}
			if anyReader.MatchString(sentence) && !strings.Contains(sentence, "private or internal repository") {
				t.Errorf("the page does not limit %q to private and internal repositories", sentence)
			}
		}
	})
}

func TestReadSaveTime(t *testing.T) {
	h, s, _ := rig(t, kept{issue: "I_1", day: today, engineer: "ada", noChange: true})
	const stamp = "2026-12-20T14:00:00Z"
	for _, item := range s.parts[readPartition] {
		item.Attrs["savedAt"] = stamp
	}
	if got := readAnswer(t, h, today, "I_1")["I_1"].Entries[0].SavedAt; got != stamp {
		t.Fatalf("savedAt = %q", got)
	}
}
