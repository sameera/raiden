package featuregraph

import (
	"fmt"
	"math/rand"
	"reflect"
	"slices"
	"strings"
	"testing"
	"testing/quick"
)

// page writes a concept page the way the concept store does.
func page(title string, touches []string, logged ...int) string {
	text := "---\ntitle: \"" + title + "\"\naliases: [\"old " + title + "\"]\ntouches: [" + strings.Join(touches, ", ") +
		"]\n---\n\n# " + title + "\n\nWhat **" + title + "** is, see [the guide](x.md).\n\n## Decision log\n\n"
	for _, n := range logged {
		text += fmt.Sprintf("### 2026-05-01 — #%d — Chose `this`\n\nBecause.\n\n", n)
	}
	return text
}

// world is a random repository and what the rules of story #446 say its graph holds.
type world struct {
	features, epics []Issue
	pages           map[string]string
	links           map[string][]int // "f1 c2" to epic numbers
	touches         []string         // "c1 c2"
	placed          map[int]int      // epic to feature
}

func randomWorld(seed int64) world {
	r := rand.New(rand.NewSource(seed))
	w := world{pages: map[string]string{}, links: map[string][]int{}, placed: map[int]int{}}
	nf, nc, ne := r.Intn(4), r.Intn(5), r.Intn(8)
	var features []int
	for i := range nf {
		features = append(features, i+1)
		w.features = append(w.features, Issue{Number: i + 1, Title: "F", Open: true})
	}
	slug := func(i int) string { return fmt.Sprintf("c%d", i) }
	logged := map[string][]int{}
	var epicNumbers []int
	for i := range ne {
		epicNumbers = append(epicNumbers, 100+i)
	}
	lists := map[string][]string{}
	for i := range nc {
		for range r.Intn(3) {
			lists[slug(i)] = append(lists[slug(i)], slug(r.Intn(nc+1)))
		}
		if ne > 0 {
			for range r.Intn(3) {
				logged[slug(i)] = append(logged[slug(i)], epicNumbers[r.Intn(ne)])
			}
		}
		w.pages[slug(i)+".md"] = page(slug(i), lists[slug(i)], logged[slug(i)]...)
	}
	for a := range nc {
		for b := a + 1; b < nc; b++ {
			if slices.Contains(lists[slug(a)], slug(b)) || slices.Contains(lists[slug(b)], slug(a)) {
				w.touches = append(w.touches, slug(a)+" "+slug(b))
			}
		}
	}
	for _, n := range epicNumbers {
		body := "---\n"
		named := 0
		switch r.Intn(3) {
		case 0:
			if nf > 0 {
				named = features[r.Intn(nf)]
				body += fmt.Sprintf("feature_issue: \"#%d\"\n", named)
			}
		case 1:
			body += "feature_issue: \"#999\"\n" // not a feature
		case 2:
			body += "feature_issue:\n" // empty: the next line is not its value
		}
		var listed []string
		for range r.Intn(3) {
			listed = append(listed, slug(r.Intn(nc+2))) // some have no page
		}
		body += "concepts: [" + strings.Join(listed, ", ") + "]\n---\n"
		refs := map[int]bool{}
		for range r.Intn(3) {
			if nf > 0 {
				f := features[r.Intn(nf)]
				refs[f] = true
				body += fmt.Sprintf("See #%d. ", f)
			}
		}
		w.epics = append(w.epics, Issue{Number: n, Title: "E", Body: body})
		feature := named
		if feature == 0 {
			if named != 0 {
				refs[named] = true
			}
			if len(refs) != 1 {
				continue
			}
			for f := range refs {
				feature = f
			}
		}
		w.placed[n] = feature
		for i := range nc {
			if slices.Contains(listed, slug(i)) || slices.Contains(logged[slug(i)], n) {
				key := fmt.Sprintf("f%d %s", feature, slug(i))
				w.links[key] = append(w.links[key], n)
			}
		}
	}
	return w
}

// matches says the graph holds exactly what the rules give for the world.
func matches(w world, g Graph) bool {
	links, touches, placed := map[string][]int{}, []string{}, map[int]int{}
	for _, e := range g.Edges {
		if e.Epics == nil {
			touches = append(touches, e.S+" "+e.T)
		} else {
			links[e.S+" "+e.T] = e.Epics
		}
	}
	for n, e := range g.Epics {
		placed[n] = e.Feature
	}
	features, concepts := 0, 0
	for _, n := range g.Nodes {
		switch n.Type {
		case "feature":
			features++
		case "concept":
			concepts++
		}
	}
	slices.Sort(touches)
	want := slices.Clone(w.touches)
	slices.Sort(want)
	return features == len(w.features) && concepts == len(w.pages) && reflect.DeepEqual(links, w.links) &&
		slices.Equal(touches, want) && reflect.DeepEqual(placed, w.placed)
}

func TestGraphRules(t *testing.T) {
	t.Run("features, concepts, links and their epics equal the rules (444:G7)", func(t *testing.T) {
		check := func(seed int64) bool {
			w := randomWorld(seed)
			return matches(w, Build(w.features, w.epics, w.pages))
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 2000}); err != nil {
			t.Error(err)
		}
	})

	t.Run("a wrong feature number places an epic as no number does (444:G8)", func(t *testing.T) {
		check := func(wrong uint16, refs []bool) bool {
			features := []Issue{{Number: 1}, {Number: 2}, {Number: 3}}
			text := ""
			for i, r := range refs {
				if r {
					text += fmt.Sprintf(" #%d", i%3+1)
				}
			}
			pages := map[string]string{"a.md": page("a", nil)}
			build := func(field string) Graph {
				return Build(features, []Issue{{Number: 10, Body: field + "concepts: [a]\n" + text}}, pages)
			}
			return reflect.DeepEqual(build(fmt.Sprintf("feature_issue: \"#%d\"\n", int(wrong)+100)), build(""))
		}
		if err := quick.Check(check, &quick.Config{MaxCount: 500}); err != nil {
			t.Error(err)
		}
	})

	t.Run("nodes carry the page and issue text as plain text (444:G7)", func(t *testing.T) {
		features := []Issue{{Number: 7, Title: "Graph", Body: "<!-- hidden\n -->A `feature` with [a link](u).\r\n"}}
		g := Build(features, []Issue{{Number: 9, Title: "E", Open: true, Body: "feature_issue: #7\r\n"}},
			map[string]string{"a.md": strings.ReplaceAll(page("Alpha", []string{"b", "a"}, 9), "\n", "\r\n"), "b.md": "no front matter"})
		want := []Node{
			{ID: "f7", Type: "feature", Number: 7, Title: "Graph", Aliases: []string{}, Summary: "A feature with a link."},
			{ID: "a", Type: "concept", Title: "Alpha", Aliases: []string{"old Alpha"}, Summary: "What Alpha is, see the guide.",
				Touches: []string{"b"}, Log: []LogEntry{{Date: "2026-05-01", Issues: []int{9}, Title: "Chose this", Text: "Because."}}},
			{ID: "b", Type: "concept", Title: "b", Aliases: []string{}},
		}
		if !reflect.DeepEqual(g.Nodes, want) {
			t.Errorf("%+v", g.Nodes)
		}
		if !reflect.DeepEqual(g.Epics, map[int]Epic{9: {Title: "E", Open: true, Feature: 7}}) {
			t.Errorf("%+v", g.Epics)
		}
	})

	t.Run("a page without a title shows its file name and has no other names (444:G10)", func(t *testing.T) {
		check := func(alias string) bool {
			g := Build(nil, nil, map[string]string{"plain.md": "---\naliases: [" + alias + "]\n---\n\nText.\n"})
			return len(g.Nodes) == 1 && g.Nodes[0].Title == "plain" && len(g.Nodes[0].Aliases) == 0
		}
		if err := quick.Check(check, nil); err != nil {
			t.Error(err)
		}
	})
}
