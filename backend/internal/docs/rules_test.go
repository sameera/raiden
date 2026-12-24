// Package docs checks the written rules that the code depends on.
package docs

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

func read(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile("../../../" + path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

const (
	standards = "docs/system/standards/standards.md"
	stack     = "docs/system/stack.md"
	context   = "docs/product/context.md"
)

// Story #87 AC1, D12, G35: the standards state the data Raiden owns and that GitHub is a sync source.
func TestStandardsStateTheDataRule(t *testing.T) {
	doc := read(t, standards)
	for _, want := range []string{
		"Raiden owns its milestone, sprint, sprint goal and sprint assignment records",
		"GitHub is a sync source for milestones and sprints",
		"never stores or logs it, and sends it only to GitHub's API",
	} {
		if !strings.Contains(doc, want) {
			t.Errorf("standards lack %q", want)
		}
	}
}

// Story #87 AC2: no sentence forbids Raiden's own milestone and sprint records or calls them a
// cache only.
func TestNoSentenceForbidsRaidenRecords(t *testing.T) {
	forbidding := regexp.MustCompile(`(?i)(only data GitHub|data GitHub (Projects )?cannot (hold|store)|only what GitHub cannot hold|cache|as authoritative|second copy of GitHub data)`)
	for _, path := range []string{standards, stack, context} {
		for _, line := range strings.Split(read(t, path), "\n") {
			if forbidding.MatchString(line) {
				t.Errorf("%s still says: %s", path, strings.TrimSpace(line))
			}
		}
	}
}

// The five writes Raiden makes to GitHub (epic #214, D2, G3), as every document lists them.
var githubWrites = []string{
	"add a moved issue to the linked project",
	"set its iteration",
	"clear its iteration",
	"create a milestone",
	"add an iteration to the linked project",
}

// writeList returns the bullets that follow the line announcing Raiden's writes to GitHub.
func writeList(t *testing.T, path string) []string {
	t.Helper()
	lines := strings.Split(read(t, path), "\n")
	bullet := regexp.MustCompile(`^\s*\d\. (.*?)\.?$`)
	for i, line := range lines {
		if !strings.Contains(line, "exactly five writes to GitHub:") {
			continue
		}
		var out []string
		for _, next := range lines[i+1:] {
			m := bullet.FindStringSubmatch(next)
			if m == nil {
				break
			}
			out = append(out, m[1])
		}
		return out
	}
	t.Errorf("%s does not announce exactly five writes to GitHub", path)
	return nil
}

// Story #215 AC3, D2, G3: the product context and the standards list the same five writes.
func TestFiveWritesAreListed(t *testing.T) {
	for _, path := range []string{context, standards} {
		if got := writeList(t, path); !slices.Equal(got, githubWrites) {
			t.Errorf("%s lists %q, want %q", path, got, githubWrites)
		}
	}
}

// Epic #149 as widened by epic #214 (D1, D2): the ban on writing to GitHub and the "no issue
// editing" anti-goal stay, narrowed to the writes Raiden owns, and the standards name the only two
// write permissions.
func TestWriteBanAllowsOnlyTheOwnedWrites(t *testing.T) {
	std := read(t, standards)
	if !regexp.MustCompile(`\*\*Never\*\* write to GitHub beyond the write-back Raiden owns`).MatchString(std) {
		t.Error("standards lack the write ban narrowed to the write-back Raiden owns")
	}
	for _, want := range []string{
		"exactly two write permissions: read and write on repository Issues, used only to create milestones, and read and write on organization Projects",
		"never with an installation token",
	} {
		if !strings.Contains(std, want) {
			t.Errorf("standards lack %q", want)
		}
	}
	ctx := read(t, context)
	if !regexp.MustCompile(`\*\*No general issue editing in Raiden\.\*\*[^\n]*exactly five writes to GitHub`).MatchString(ctx) {
		t.Error("product context lacks the no-issue-editing anti-goal narrowed to the five writes")
	}
	for _, stale := range []string{"no issue write", "Do not write issues, milestones", "no GitHub App write permission other than project items"} {
		if strings.Contains(ctx, stale) || strings.Contains(std, stale) {
			t.Errorf("a document still says %q", stale)
		}
	}
}

// Story #114 AC6, D10, G14: the design system's rule 4 names sprint assignments, beside sprint
// goals, as Raiden data that gets edit controls, and still keeps an issue's own data read-only.
func TestDesignRuleNamesSprintAssignments(t *testing.T) {
	var rule string
	for _, line := range strings.Split(read(t, "libs/design-system/README.md"), "\n") {
		if strings.HasPrefix(line, "4. ") {
			rule = line
		}
	}
	if rule == "" {
		t.Fatal("the design system has no rule 4")
	}
	for _, want := range []string{
		"**Read-only on GitHub data.**",
		"Nothing that shows an issue, iteration or field looks editable.",
		"sprint goals",
		"sprint assignments",
	} {
		if !strings.Contains(rule, want) {
			t.Errorf("rule 4 lacks %q: %s", want, rule)
		}
	}
	if !regexp.MustCompile(`Raiden data \(sprint goals, sprint assignments and a sprint's milestone choice\) gets edit controls`).MatchString(rule) {
		t.Errorf("rule 4 does not name sprint assignments as Raiden data with edit controls: %s", rule)
	}
}
