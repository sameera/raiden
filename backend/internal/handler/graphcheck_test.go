package handler

import (
	"encoding/json"
	"maps"
	"strings"
	"testing"
	"testing/quick"
	"time"
)

// Story #449 (epic #444): an opening finds the distill merges the kept graph lacks.

const newSHA = "4444444444444444444444444444444444444444"

// keptRig has a graph of headSHA kept, and a repository whose branch has moved to newSHA since.
func keptRig(t *testing.T, before ...func(*buildGitHub)) (*Handler, *buildGitHub, *memStore) {
	t.Helper()
	h, g, m := graphRig(t)
	for _, change := range before {
		change(g)
	}
	if got := build(t, h); got.State != "current" || got.Graph.Commit != headSHA {
		t.Fatal(got.text)
	}
	g.heads, g.paths, g.sent = []string{newSHA}, nil, nil
	return h, g, m
}

// lacks says the commit does not contain the merge.
func lacks(g *buildGitHub, commit, merge string) {
	g.compare[commit+"..."+merge] = reply{status: 200, body: `{"status":"ahead"}`}
}

func newDistill(g *buildGitHub, age time.Duration) {
	g.merges = append(g.merges, fakeMerge{mergeSHA, "distill/x", age})
	lacks(g, headSHA, mergeSHA)
}

// ago puts the time of the kept graph's list of merges in the past.
func ago(m *memStore, age time.Duration) {
	current(m)["marksAt"] = time.Now().Add(-age).UTC().Format(time.RFC3339)
}

func stays(got graphResult, state string) bool {
	return got.State == state && got.Graph != nil && got.Graph.Commit == headSHA
}

func TestAnOpeningFollowsDistillMerges(t *testing.T) {
	t.Run("a distill merge after the graph's commit makes a build due, and the build contains it (444:G19, 444:G14)", func(t *testing.T) {
		h, g, m := keptRig(t)
		newDistill(g, time.Minute)
		saved := maps.Clone(current(m))
		if got := open(t, h); !stays(got, "build-due") || !maps.Equal(current(m), saved) {
			t.Fatalf("opening: %s", got.text)
		}
		got := build(t, h)
		if got.State != "current" || got.Graph.Commit != newSHA {
			t.Fatalf("build: %s", got.text)
		}
		var marks []mergeMark
		_ = json.Unmarshal([]byte(current(m)["marks"]), &marks)
		if len(marks) != 1 || marks[0].SHA != mergeSHA || !marks[0].Contained {
			t.Errorf("%v", marks)
		}
		if again := open(t, h); again.State != "current" || again.Graph.Commit != newSHA {
			t.Errorf("next opening: %s", again.text)
		}
	})

	t.Run("only a distill merge the kept commit lacks makes a build due (444:G18, 444:G53)", func(t *testing.T) {
		check := func(merges []struct{ Distill, Missing bool }) bool {
			h, g, m := keptRig(t)
			due := false
			for i, pr := range merges[:min(len(merges), 6)] {
				sha, branch := strings.Repeat(string(rune('a'+i)), 40), "feature/x"
				if pr.Distill {
					branch = "distill/x"
				}
				g.merges = append(g.merges, fakeMerge{sha, branch, time.Duration(i+1) * time.Minute})
				if pr.Missing {
					lacks(g, headSHA, sha)
					due = due || pr.Distill
				}
			}
			saved := maps.Clone(current(m))
			want := "current"
			if due {
				want = "build-due"
			}
			return stays(open(t, h), want) && maps.Equal(current(m), saved)
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 40}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a build beside a kept graph builds nothing when only other branches merged (444:G18)", func(t *testing.T) {
		h, g, _ := keptRig(t)
		g.merges = []fakeMerge{{mergeSHA, "feature/x", time.Minute}}
		lacks(g, headSHA, mergeSHA)
		if got := build(t, h); !stays(got, "current") || g.issueReads() != 0 || g.asked("/commits") != 0 {
			t.Errorf("%s %v", got.text, g.paths)
		}
	})

	t.Run("other branches' pull requests add no requests, however many closed (444:G53)", func(t *testing.T) {
		check := func(n uint8) bool {
			h, g, _ := keptRig(t)
			count := int(n) % 101
			for range count {
				g.merges = append(g.merges, fakeMerge{secondSHA, "feature/x", time.Hour})
			}
			got := open(t, h)
			want := 2
			if count == listPage {
				want = 3
			}
			return stays(got, "current") && len(g.paths) == want
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 30}); err != nil {
			t.Error(err)
		}
		h, g, _ := keptRig(t)
		for range listPage {
			g.merges = append(g.merges, fakeMerge{secondSHA, "feature/x", time.Hour})
		}
		if got := open(t, h); !stays(got, "current") || len(g.paths) != 3 {
			t.Errorf("a full page: %s %v", got.text, g.paths)
		}
	})

	t.Run("a distill merge found only by search makes a build due (444:G20)", func(t *testing.T) {
		h, g, _ := keptRig(t)
		for range listPage {
			g.merges = append(g.merges, fakeMerge{secondSHA, "feature/x", time.Hour})
		}
		g.search = reply{status: 200, body: `{"incomplete_results":false,"items":[{"number":900},{"number":1}]}`}
		g.singles = map[int]fakeMerge{900: {mergeSHA, "distill/x", 2 * time.Hour}}
		lacks(g, headSHA, mergeSHA)
		// Only the one found by search alone is read.
		if got := open(t, h); !stays(got, "build-due") || g.asked("/pulls/") != 1 {
			t.Errorf("%s %v", got.text, g.paths)
		}
	})

	t.Run("a merge during a build, or listed up to 24 hours late, is found later (444:G20)", func(t *testing.T) {
		h, g, _ := graphRig(t)
		g.issueFn = func() *reply {
			if len(g.merges) == 0 {
				newDistill(g, 0)
			}
			return nil
		}
		build(t, h)
		if got := open(t, h); !stays(got, "build-due") {
			t.Errorf("during a build: %s", got.text)
		}
		check := func(minutes, since uint16) bool {
			h, g, m := keptRig(t)
			// Merged up to 24 hours before the build, whose list lacked it, however long ago that was.
			built := time.Duration(since%5000) * time.Minute
			ago(m, built)
			newDistill(g, built+time.Duration(minutes%1439)*time.Minute+30*time.Second)
			return stays(open(t, h), "build-due")
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 30}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a due merge older than the build's 24 hours still gets a new graph (444:G19)", func(t *testing.T) {
		h, g, m := keptRig(t)
		ago(m, 30*time.Hour)
		newDistill(g, 40*time.Hour)
		if got := build(t, h); got.State != "current" || got.Graph.Commit != newSHA {
			t.Errorf("%s", got.text)
		}
		if again := open(t, h); again.State != "current" || again.Graph.Commit != newSHA {
			t.Errorf("%s", again.text)
		}
	})

	t.Run("a merge the build's commit lacked is due once the newest commit has it, for 24 hours (444:G19)", func(t *testing.T) {
		check := func(hours uint8, arrived bool) bool {
			h, g, m := keptRig(t, func(g *buildGitHub) { newDistill(g, time.Hour) })
			if !arrived {
				lacks(g, newSHA, mergeSHA)
			}
			since := time.Duration(hours%48)*time.Hour + time.Minute
			ago(m, since)
			want := "current"
			if arrived && since < 24*time.Hour {
				want = "build-due"
			}
			return stays(open(t, h), want)
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 40}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a merge that made a build due does not make one again (444:G19)", func(t *testing.T) {
		h, g, _ := keptRig(t, func(g *buildGitHub) { newDistill(g, time.Hour) })
		lacks(g, headSHA, mergeSHA)
		got := build(t, h)
		if got.State != "current" || got.Graph.Commit != newSHA {
			t.Fatalf("%s", got.text)
		}
		if again := open(t, h); again.State != "current" {
			t.Errorf("%s", again.text)
		}
	})

	t.Run("a commit GitHub does not know counts as lacking the merge (444:G51)", func(t *testing.T) {
		for _, message := range []string{`{"message":"Not Found"}`, `{"message":"No common ancestor between the two."}`} {
			h, g, _ := keptRig(t)
			g.merges = []fakeMerge{{mergeSHA, "distill/x", time.Minute}}
			g.compare[headSHA+"..."+mergeSHA] = reply{status: 404, body: message}
			if got := open(t, h); !stays(got, "build-due") {
				t.Errorf("%s", got.text)
			}
		}
	})

	t.Run("any other failed comparison is a check that failed (444:G51, 444:G21)", func(t *testing.T) {
		check := func(status uint16) bool {
			code := 400 + int(status)%200
			if code == 404 {
				code = 500
			}
			h, g, m := keptRig(t)
			newDistill(g, time.Minute)
			g.compare[headSHA+"..."+mergeSHA] = reply{status: code, body: `{"message":"no"}`}
			saved := maps.Clone(current(m))
			return stays(open(t, h), "check-failed") && maps.Equal(current(m), saved)
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 30}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a failed list or search is a check that failed, and the next opening tries again (444:G21)", func(t *testing.T) {
		h, g, _ := keptRig(t)
		g.pulls = &reply{status: 500}
		if got := open(t, h); !stays(got, "check-failed") {
			t.Errorf("list: %s", got.text)
		}
		if got := build(t, h); got.status != 502 || got.Graph != nil {
			t.Errorf("build: %s", got.text)
		}
		g.pulls = nil
		for range listPage {
			g.merges = append(g.merges, fakeMerge{secondSHA, "feature/x", time.Hour})
		}
		for _, search := range []reply{{status: 500}, {status: 200, body: `{"incomplete_results":true,"items":[]}`}} {
			g.search = search
			if got := open(t, h); !stays(got, "check-failed") {
				t.Errorf("search: %s", got.text)
			}
		}
		// A build is still due when the list alone shows a missing merge.
		g.merges[0] = fakeMerge{mergeSHA, "distill/x", time.Minute}
		lacks(g, headSHA, mergeSHA)
		if got := open(t, h); !stays(got, "build-due") {
			t.Errorf("found despite search: %s", got.text)
		}
	})

	t.Run("a refused comparison or commit is missing file access, beside the kept graph (444:G2, 444:G21, 444:G16)", func(t *testing.T) {
		h, g, m := keptRig(t)
		newDistill(g, time.Minute)
		g.compare[headSHA+"..."+mergeSHA] = refusal("contents=read")
		for _, got := range []graphResult{open(t, h), build(t, h)} {
			if !stays(got, "missing-file-access") {
				t.Errorf("%s", got.text)
			}
		}
		if current(m)["claimBy"] != "" {
			t.Errorf("claimed: %v", current(m))
		}
		g.compare[headSHA+"..."+mergeSHA] = reply{status: 404}
		commits := refusal("contents=read")
		g.commits = &commits
		if got := open(t, h); !stays(got, "missing-file-access") {
			t.Errorf("unknown commit: %s", got.text)
		}
	})

	t.Run("a refused list is missing pull request access, and a build names both (444:G48, 444:G2)", func(t *testing.T) {
		h, g, m := keptRig(t)
		pulls := refusal("pull_requests=read")
		g.pulls = &pulls
		for _, got := range []graphResult{open(t, h), build(t, h)} {
			if !stays(got, "missing-pull-request-access") || got.AlsoMissing != "" {
				t.Errorf("%s", got.text)
			}
		}
		commits := refusal("contents=read")
		g.commits = &commits
		if got := build(t, h); !stays(got, "missing-file-access") || got.AlsoMissing != "pull-request-access" || current(m)["claimBy"] != "" {
			t.Errorf("%s", got.text)
		}
	})

	t.Run("a failed build of a newer graph leaves the earlier one, and the next opening tries again (444:G21, 444:G52)", func(t *testing.T) {
		h, g, m := keptRig(t)
		newDistill(g, time.Minute)
		before := partKeys(m)
		g.issueFn = func() *reply { return &reply{status: 500} }
		if got := build(t, h); got.status != 502 {
			t.Fatalf("%s", got.text)
		}
		if got := open(t, h); !stays(got, "build-due") || len(partKeys(m)) != len(before) || current(m)["claimBy"] != "" {
			t.Errorf("%s", got.text)
		}
	})
}
