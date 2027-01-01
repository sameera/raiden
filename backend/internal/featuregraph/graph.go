// Package featuregraph turns a repository's feature issues, epic issues and concept pages into the
// graph of the Features page (epic #444, story #446; D9, D10). It reads nothing itself.
package featuregraph

import (
	"cmp"
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Issue is a GitHub issue as the graph needs it.
type Issue struct {
	Number int
	Title  string
	Body   string
	Open   bool
}

// Node is a feature or a concept.
type Node struct {
	ID      string   `json:"id"`
	Type    string   `json:"type"`
	Number  int      `json:"number,omitempty"`
	Title   string   `json:"title"`
	Aliases []string `json:"aliases"`
	Summary string   `json:"summary"`
	// A concept's decision log, and the other concepts its page lists.
	Log     []LogEntry `json:"log,omitempty"`
	Touches []string   `json:"touches,omitempty"`
}

// LogEntry is one decision of a concept page's log.
type LogEntry struct {
	Date   string `json:"date"`
	Issues []int  `json:"issues"`
	Title  string `json:"title"`
	Text   string `json:"text"`
}

// Edge links a feature to a concept, with the epics behind the link, or two concepts, without.
type Edge struct {
	S     string `json:"s"`
	T     string `json:"t"`
	Epics []int  `json:"epics,omitempty"`
}

// Epic is an epic that belongs to a feature.
type Epic struct {
	Title   string `json:"title"`
	Open    bool   `json:"open"`
	Feature int    `json:"feature"`
}

// Graph is the whole picture of one repository.
type Graph struct {
	Nodes []Node       `json:"nodes"`
	Edges []Edge       `json:"edges"`
	Epics map[int]Epic `json:"epics"`
}

var (
	frontMatter = regexp.MustCompile(`(?s)\A---\n(.*?)\n---\n(.*)`)
	pageTitle   = regexp.MustCompile(`(?m)^title:[ \t]*["']?(.*?)["']?[ \t]*$`)
	pageIntro   = regexp.MustCompile(`(?ms)^# .*?\n+(.*?)\n\s*\n`)
	logHeading  = regexp.MustCompile(`^(\d{4}-\d\d-\d\d) — (.*?) — (.*)`)
	issueRef    = regexp.MustCompile(`#(\d+)`)
	// The number is read from the field's own line only (D9).
	featureIssue = regexp.MustCompile(`(?m)^feature_issue:[^0-9\n]*([0-9]+)`)
	aliasList    = listField("aliases")
	touchesList  = listField("touches")
	conceptList  = listField("concepts")
	markdownLink = regexp.MustCompile(`\[([^\]]+)\]\([^)]*\)`)
	markdownMark = regexp.MustCompile("[*`]")
	htmlComment  = regexp.MustCompile(`(?s)<!--.*?-->`)
)

func listField(key string) *regexp.Regexp {
	return regexp.MustCompile(`(?ms)^` + key + `:\s*\[(.*?)\]`)
}

func field(list *regexp.Regexp, text string) []string {
	var out []string
	if m := list.FindStringSubmatch(text); m != nil {
		for _, name := range strings.Split(m[1], ",") {
			if name = strings.TrimSpace(name); name != "" {
				out = append(out, strings.Trim(name, `"'`))
			}
		}
	}
	return out
}

// plain removes the markdown marks of a text.
func plain(text string) string {
	return strings.TrimSpace(markdownMark.ReplaceAllString(markdownLink.ReplaceAllString(text, "$1"), ""))
}

func unix(text string) string { return strings.ReplaceAll(text, "\r\n", "\n") }

// concept reads one page. A page without a title shows its file name and has no other names.
func concept(slug, text string) (Node, []string) {
	text = unix(text)
	front, body := "", text
	if m := frontMatter.FindStringSubmatch(text); m != nil {
		front, body = m[1], m[2]
	}
	n := Node{ID: slug, Type: "concept", Title: slug, Aliases: []string{}}
	if m := pageTitle.FindStringSubmatch(front); m != nil && m[1] != "" {
		n.Title = m[1]
		n.Aliases = append(n.Aliases, field(aliasList, front)...)
	}
	if m := pageIntro.FindStringSubmatch(body); m != nil {
		n.Summary = plain(m[1])
	}
	n.Log = decisionLog(body)
	return n, field(touchesList, front)
}

// decisionLog reads the "### date — issues — title" headings and the text under each.
func decisionLog(body string) []LogEntry {
	var out []LogEntry
	var entry *LogEntry
	var text []string
	end := func() {
		if entry != nil {
			entry.Text = plain(strings.Join(text, "\n"))
			out = append(out, *entry)
		}
		entry, text = nil, nil
	}
	for _, line := range strings.Split(body, "\n") {
		heading, third := strings.CutPrefix(line, "### ")
		if !third && !strings.HasPrefix(line, "## ") {
			text = append(text, line)
			continue
		}
		end()
		if m := logHeading.FindStringSubmatch(heading); third && m != nil {
			entry = &LogEntry{Date: m[1], Issues: numbers(m[2]), Title: plain(m[3])}
		}
	}
	end()
	return out
}

func numbers(text string) []int {
	out := []int{}
	for _, m := range issueRef.FindAllStringSubmatch(text, -1) {
		if n, err := strconv.Atoi(m[1]); err == nil {
			out = append(out, n)
		}
	}
	return out
}

// featureOf gives the feature an epic belongs to: the one its feature_issue names, and otherwise
// the only feature its body refers to.
func featureOf(body string, features map[int]bool) (int, bool) {
	if m := featureIssue.FindStringSubmatch(body); m != nil {
		if n, err := strconv.Atoi(m[1]); err == nil && features[n] {
			return n, true
		}
	}
	found := map[int]bool{}
	for _, n := range numbers(body) {
		if features[n] {
			found[n] = true
		}
	}
	for n := range found {
		return n, len(found) == 1
	}
	return 0, false
}

// Build applies the rules of story #446. pages holds each concept page's text by its file name.
func Build(features, epics []Issue, pages map[string]string) Graph {
	g := Graph{Nodes: []Node{}, Edges: []Edge{}, Epics: map[int]Epic{}}
	isFeature := map[int]bool{}
	features = slices.SortedFunc(slices.Values(features), byNumber)
	for _, f := range features {
		isFeature[f.Number] = true
		g.Nodes = append(g.Nodes, Node{ID: "f" + strconv.Itoa(f.Number), Type: "feature", Number: f.Number, Title: f.Title,
			Aliases: []string{}, Summary: plain(htmlComment.ReplaceAllString(unix(f.Body), ""))})
	}

	var concepts []Node
	listed := map[string][]string{}
	hasPage := map[string]bool{}
	logged := map[int][]string{}
	for _, file := range slices.Sorted(maps.Keys(pages)) {
		slug := strings.TrimSuffix(file, ".md")
		node, touches := concept(slug, pages[file])
		concepts = append(concepts, node)
		listed[slug], hasPage[slug] = touches, true
		for _, entry := range node.Log {
			for _, n := range entry.Issues {
				logged[n] = append(logged[n], slug)
			}
		}
	}
	touching := map[[2]string]bool{}
	for i, c := range concepts {
		var others []string
		for _, other := range listed[c.ID] {
			if other != c.ID && hasPage[other] {
				others = append(others, other)
				touching[[2]string{min(c.ID, other), max(c.ID, other)}] = true
			}
		}
		slices.Sort(others)
		concepts[i].Touches = slices.Compact(others)
	}
	g.Nodes = append(g.Nodes, concepts...)

	type link struct {
		feature int
		concept string
	}
	links := map[link][]int{}
	for _, e := range slices.SortedFunc(slices.Values(epics), byNumber) {
		body := unix(e.Body)
		feature, ok := featureOf(body, isFeature)
		if !ok {
			continue
		}
		g.Epics[e.Number] = Epic{Title: e.Title, Open: e.Open, Feature: feature}
		slugs := slices.Clone(logged[e.Number])
		for _, slug := range field(conceptList, body) {
			if hasPage[slug] {
				slugs = append(slugs, slug)
			}
		}
		slices.Sort(slugs)
		for _, slug := range slices.Compact(slugs) {
			links[link{feature, slug}] = append(links[link{feature, slug}], e.Number)
		}
	}
	for _, l := range slices.SortedFunc(maps.Keys(links), func(a, b link) int {
		return cmp.Or(cmp.Compare(a.feature, b.feature), cmp.Compare(a.concept, b.concept))
	}) {
		g.Edges = append(g.Edges, Edge{S: "f" + strconv.Itoa(l.feature), T: l.concept, Epics: links[l]})
	}
	for _, pair := range slices.SortedFunc(maps.Keys(touching), func(a, b [2]string) int { return slices.Compare(a[:], b[:]) }) {
		g.Edges = append(g.Edges, Edge{S: pair[0], T: pair[1]})
	}
	return g
}

func byNumber(a, b Issue) int { return cmp.Compare(a.Number, b.Number) }
