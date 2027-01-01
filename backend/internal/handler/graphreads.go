package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/raiden/raiden/backend/internal/featuregraph"
)

// The reads a build makes besides the repository's files (epic #444, story #446; D6, D10): the
// feature and epic issues, and the distill merges its commit has to hold.

const (
	distillPrefix = "distill/"
	listPage      = 100
)

var errPullAccess = &syncError{http.StatusForbidden, "missing-pull-request-access"}

// conceptFiles leaves out hidden files.
func conceptFiles(names []string) []string {
	return slices.DeleteFunc(names, func(n string) bool { return strings.HasPrefix(n, ".") })
}

const issuesQuery = `query GraphIssues($owner: String!, $name: String!, $label: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $after, labels: [$label], states: [OPEN, CLOSED]) {
      pageInfo { hasNextPage endCursor }
      nodes { number title state body }
    }
  }
}`

// readLabelled reads every issue with the label. It fails unless the whole list arrives.
func readLabelled(ctx context.Context, gh *graphClient, owner, name, label string) ([]featuregraph.Issue, *syncError) {
	var out []featuregraph.Issue
	vars := map[string]any{"owner": owner, "name": name, "label": label, "after": nil}
	for {
		repo, fail := queryFiles(ctx, gh, issuesQuery, vars)
		if fail != nil {
			return nil, fail
		}
		var page struct {
			PageInfo *struct {
				HasNextPage *bool  `json:"hasNextPage"`
				EndCursor   string `json:"endCursor"`
			} `json:"pageInfo"`
			Nodes []*struct {
				Number int     `json:"number"`
				Title  string  `json:"title"`
				State  string  `json:"state"`
				Body   *string `json:"body"`
			} `json:"nodes"`
		}
		if json.Unmarshal(repo["issues"], &page) != nil || page.PageInfo == nil || page.PageInfo.HasNextPage == nil || page.Nodes == nil {
			return nil, errGitHub
		}
		for _, n := range page.Nodes {
			if n == nil || n.Number <= 0 || n.Body == nil {
				return nil, errGitHub
			}
			out = append(out, featuregraph.Issue{Number: n.Number, Title: n.Title, Body: *n.Body, Open: n.State == "OPEN"})
		}
		if !*page.PageInfo.HasNextPage {
			return out, nil
		}
		if page.PageInfo.EndCursor == "" || page.PageInfo.EndCursor == vars["after"] {
			return nil, errGitHub
		}
		vars["after"] = page.PageInfo.EndCursor
	}
}

type distillMerge struct {
	SHA      string
	MergedAt time.Time
}

type pullRequest struct {
	Number int `json:"number"`
	Head   struct {
		Ref string `json:"ref"`
	} `json:"head"`
	MergedAt  *time.Time `json:"merged_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	MergeSHA  string     `json:"merge_commit_sha"`
}

// merge gives the pull request as a distill merge since the time, when it is one.
func (p pullRequest) merge(since time.Time) (distillMerge, bool) {
	if p.MergedAt == nil || p.MergedAt.Before(since) || !strings.HasPrefix(p.Head.Ref, distillPrefix) {
		return distillMerge{}, false
	}
	return distillMerge{SHA: p.MergeSHA, MergedAt: *p.MergedAt}, true
}

// getPulls reads part of the pull request list or search. A refusal that names pull requests is
// missing pull request access.
func getPulls(ctx context.Context, gh *graphClient, path string, out any) *syncError {
	status, h, body, fail := gh.get(ctx, path)
	switch {
	case fail != nil:
		return fail
	case rateLimited(status, h, body):
		return errRateLimit
	case status == http.StatusForbidden && strings.Contains(h.Get("x-accepted-github-permissions"), "pull_requests=") && githubMessage(body) == notAccessible:
		return errPullAccess
	case status != http.StatusOK || json.Unmarshal(body, out) != nil:
		return errGitHub
	}
	return nil
}

// listDistillMerges gives the distill merges into the branch since the time, latest first. It reads
// the pull requests closed into the branch that were updated last. When they do not reach back far
// enough, GitHub's search adds the merged distill pull requests. When only the search fails, it
// gives what the list showed and that failure as searchFail.
func listDistillMerges(ctx context.Context, gh *graphClient, owner, name, branch string, since time.Time) (out []distillMerge, searchFail, fail *syncError) {
	var pulls []pullRequest
	path := repoPath(owner, name) + "/pulls?state=closed&sort=updated&direction=desc&per_page=" + strconv.Itoa(listPage) + "&base=" + url.QueryEscape(branch)
	if fail := getPulls(ctx, gh, path, &pulls); fail != nil {
		return nil, nil, fail
	}
	seen := map[string]bool{}
	listed := map[int]bool{}
	add := func(p pullRequest) *syncError {
		m, ok := p.merge(since)
		switch {
		case !ok || seen[m.SHA]:
		case m.SHA == "":
			return errGitHub
		default:
			seen[m.SHA] = true
			out = append(out, m)
		}
		return nil
	}
	for _, p := range pulls {
		listed[p.Number] = true
		if fail := add(p); fail != nil {
			return nil, nil, fail
		}
	}
	search := func() *syncError {
		query := "repo:" + owner + "/" + name + " is:pr is:merged base:" + branch + " head:" + distillPrefix +
			" merged:>=" + since.UTC().Format(time.RFC3339)
		var found struct {
			Incomplete bool `json:"incomplete_results"`
			Items      []struct {
				Number int `json:"number"`
			} `json:"items"`
		}
		if fail := getPulls(ctx, gh, "/search/issues?per_page="+strconv.Itoa(listPage)+"&q="+url.QueryEscape(query), &found); fail != nil {
			return fail
		}
		// Search gives no merge commit, so each one found only there is read.
		for _, item := range found.Items {
			if listed[item.Number] {
				continue
			}
			var p pullRequest
			if fail := getPulls(ctx, gh, repoPath(owner, name)+"/pulls/"+strconv.Itoa(item.Number), &p); fail != nil {
				return fail
			}
			if fail := add(p); fail != nil {
				return fail
			}
		}
		if found.Incomplete {
			return errGitHub
		}
		return nil
	}
	if len(pulls) == listPage && !pulls[listPage-1].UpdatedAt.Before(since) {
		searchFail = search()
		if searchFail == errPullAccess {
			return nil, nil, errPullAccess
		}
	}
	slices.SortStableFunc(out, func(a, b distillMerge) int { return b.MergedAt.Compare(a.MergedAt) })
	return out, searchFail, nil
}
