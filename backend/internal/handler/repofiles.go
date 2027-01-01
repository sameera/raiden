package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
)

// Raiden's reads of a repository's files (epic #444, story #445; D8). From the files it reads only
// the newest commit, the list of pages directly in .nexus/concepts/ and those pages, plus the
// comparison of two commits.
//
// readFeatureRepo is the access read. It needs only the Metadata permission, and it alone may
// answer a rejected sign-in or no access. Every later refusal is a rate limit, missing file access
// or a general failure.

const (
	conceptsDir = ".nexus/concepts"
	// Concept pages read in one GitHub request.
	pageBatch = 100
	// GitHub's message when the App lacks the permission a request needs.
	notAccessible = "Resource not accessible by integration"
)

var (
	errFileAccess    = &syncError{http.StatusForbidden, "missing-file-access"}
	errUnknownCommit = &syncError{http.StatusBadGateway, "unknown-commit"}
	errNoCommit      = &syncError{http.StatusBadGateway, "no-commit"}
)

// get sends one REST read with the caller's token.
func (g *graphClient) get(ctx context.Context, path string) (int, http.Header, []byte, *syncError) {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, g.api+path, nil)
	if err != nil {
		return 0, nil, nil, errGitHub
	}
	r.Header.Set("authorization", "Bearer "+g.token)
	r.Header.Set("accept", "application/vnd.github+json")
	res, err := g.http.Do(r)
	if err != nil {
		slog.WarnContext(ctx, "GitHub REST request failed")
		return 0, nil, nil, errGitHub
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return 0, nil, nil, errGitHub
	}
	return res.StatusCode, res.Header, raw, nil
}

func repoPath(owner, name string) string {
	return "/repos/" + url.PathEscape(owner) + "/" + url.PathEscape(name)
}

func githubMessage(body []byte) string {
	var m struct {
		Message string `json:"message"`
	}
	_ = json.Unmarshal(body, &m)
	return m.Message
}

func rateLimited(status int, h http.Header, body []byte) bool {
	return status == http.StatusTooManyRequests || (status == http.StatusForbidden &&
		(h.Get("x-ratelimit-remaining") == "0" || h.Get("retry-after") != "" || strings.Contains(githubMessage(body), "rate limit")))
}

// namesContents says GitHub names repository Contents among the permissions the request accepts.
// The header lists them as "contents=read", separated by commas or semicolons.
func namesContents(accepted string) bool {
	for _, p := range strings.FieldsFunc(accepted, func(r rune) bool { return r == ',' || r == ';' }) {
		if name, _, _ := strings.Cut(strings.TrimSpace(p), "="); name == "contents" {
			return true
		}
	}
	return false
}

// laterRefusal judges a failed read made after the access read.
func laterRefusal(status int, h http.Header, body []byte) *syncError {
	switch {
	case rateLimited(status, h, body):
		return errRateLimit
	case status == http.StatusForbidden && namesContents(h.Get("x-accepted-github-permissions")) && githubMessage(body) == notAccessible:
		return errFileAccess
	}
	return errGitHub
}

type featureRepo struct {
	ID     int64  `json:"id"`
	Branch string `json:"default_branch"`
}

// readFeatureRepo asks GitHub, as the caller, for the repository.
func readFeatureRepo(ctx context.Context, gh *graphClient, owner, name string) (featureRepo, *syncError) {
	var repo featureRepo
	status, h, body, fail := gh.get(ctx, repoPath(owner, name))
	switch {
	case fail != nil:
		return repo, fail
	case status == http.StatusUnauthorized:
		return repo, errRejected
	case rateLimited(status, h, body):
		return repo, errRateLimit
	case status == http.StatusForbidden || status == http.StatusNotFound:
		return repo, errCannotRead
	case status != http.StatusOK || json.Unmarshal(body, &repo) != nil || repo.ID <= 0 || repo.Branch == "":
		return repo, errGitHub
	}
	return repo, nil
}

// readNewestCommit gives the id of the newest commit of the branch.
func readNewestCommit(ctx context.Context, gh *graphClient, owner, name, branch string) (string, *syncError) {
	status, h, body, fail := gh.get(ctx, repoPath(owner, name)+"/commits?per_page=1&sha="+url.QueryEscape(branch))
	if fail != nil {
		return "", fail
	}
	if status == http.StatusConflict && githubMessage(body) == "Git Repository is empty." {
		return "", errNoCommit
	}
	if status != http.StatusOK {
		return "", laterRefusal(status, h, body)
	}
	var commits []struct {
		SHA string `json:"sha"`
	}
	if json.Unmarshal(body, &commits) != nil || len(commits) == 0 || commits[0].SHA == "" {
		return "", errGitHub
	}
	return commits[0].SHA, nil
}

// commitContains says whether the commit base contains the commit head. It answers
// errUnknownCommit when GitHub does not know one of them or finds no common history.
func commitContains(ctx context.Context, gh *graphClient, owner, name, base, head string) (bool, *syncError) {
	status, h, body, fail := gh.get(ctx, repoPath(owner, name)+"/compare/"+url.PathEscape(base)+"..."+url.PathEscape(head)+"?per_page=1")
	switch {
	case fail != nil:
		return false, fail
	case status == http.StatusNotFound:
		return false, errUnknownCommit
	case status != http.StatusOK:
		return false, laterRefusal(status, h, body)
	}
	var out struct {
		Status string `json:"status"`
	}
	if json.Unmarshal(body, &out) != nil {
		return false, errGitHub
	}
	switch out.Status {
	case "behind", "identical":
		return true, nil
	case "ahead", "diverged":
		return false, nil
	}
	return false, errGitHub
}

// queryFiles runs a file query after the access read. It gives the repository object only when
// GitHub answered without any error.
func queryFiles(ctx context.Context, gh *graphClient, query string, vars map[string]any) (map[string]json.RawMessage, *syncError) {
	var data struct {
		Repository map[string]json.RawMessage `json:"repository"`
	}
	errs, fail := gh.query(ctx, query, vars, &data)
	switch {
	case fail == errRateLimit:
		return nil, errRateLimit
	case fail != nil || len(errs) > 0 || data.Repository == nil:
		return nil, errGitHub
	}
	return data.Repository, nil
}

const conceptListQuery = `query ConceptList($owner: String!, $name: String!, $e: String!) {
  repository(owner: $owner, name: $name) { object(expression: $e) { __typename ... on Tree { entries { name type } } } }
}`

// listConceptPages names the Markdown files directly in the concept folder at the commit. A folder
// GitHub says is not there gives no names.
func listConceptPages(ctx context.Context, gh *graphClient, owner, name, commit string) ([]string, *syncError) {
	repo, fail := queryFiles(ctx, gh, conceptListQuery, map[string]any{"owner": owner, "name": name, "e": commit + ":" + conceptsDir})
	if fail != nil {
		return nil, fail
	}
	var folder *struct {
		Entries []struct {
			Name string `json:"name"`
			Type string `json:"type"`
		} `json:"entries"`
	}
	raw, answered := repo["object"]
	if !answered || json.Unmarshal(raw, &folder) != nil {
		return nil, errGitHub
	}
	out := []string{}
	if folder == nil {
		return out, nil
	}
	for _, e := range folder.Entries {
		if e.Type == "blob" && strings.HasSuffix(e.Name, ".md") {
			out = append(out, e.Name)
		}
	}
	return out, nil
}

// conceptPagesQuery asks for n files by alias.
func conceptPagesQuery(n int) string {
	var decl, body strings.Builder
	for i := range n {
		fmt.Fprintf(&decl, ", $e%d: String!", i)
		fmt.Fprintf(&body, "    p%d: object(expression: $e%d) { ... on Blob { text isTruncated } }\n", i, i)
	}
	return "query ConceptPages($owner: String!, $name: String!" + decl.String() + ") {\n  repository(owner: $owner, name: $name) {\n" + body.String() + "  }\n}"
}

// readConceptPages reads the named concept pages at the commit. It fails unless every page
// arrives whole.
func readConceptPages(ctx context.Context, gh *graphClient, owner, name, commit string, pages []string) (map[string]string, *syncError) {
	out := map[string]string{}
	for start := 0; start < len(pages); start += pageBatch {
		batch := pages[start:min(start+pageBatch, len(pages))]
		vars := map[string]any{"owner": owner, "name": name}
		for i, page := range batch {
			vars["e"+strconv.Itoa(i)] = commit + ":" + conceptsDir + "/" + page
		}
		repo, fail := queryFiles(ctx, gh, conceptPagesQuery(len(batch)), vars)
		if fail != nil {
			return nil, fail
		}
		for i, page := range batch {
			var blob *struct {
				Text        *string `json:"text"`
				IsTruncated bool    `json:"isTruncated"`
			}
			if json.Unmarshal(repo["p"+strconv.Itoa(i)], &blob) != nil || blob == nil || blob.Text == nil || blob.IsTruncated {
				return nil, errGitHub
			}
			out[page] = *blob.Text
		}
	}
	return out, nil
}
