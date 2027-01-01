package docs

import (
	"regexp"
	"slices"
	"strings"
	"testing"
)

const appGuide = "docs/setup/github-app.md"

// section is the text from the start marker to the end marker.
func section(t *testing.T, doc, from, to string) string {
	t.Helper()
	_, rest, found := strings.Cut(doc, from)
	if !found {
		t.Fatalf("no %q", from)
	}
	out, _, _ := strings.Cut(rest, to)
	return out
}

func flat(s string) string { return strings.Join(strings.Fields(s), " ") }

func TestFileAccessIsListed(t *testing.T) {
	t.Run("the guide gives the main App read-only Contents, and the terminal App none (444:G5)", func(t *testing.T) {
		guide := read(t, appGuide)
		if !strings.Contains(section(t, guide, "## Register the App", "## Fix the extension ID"), "**Contents:** Read-only") {
			t.Error("the guide does not list read-only Contents for the main App")
		}
		if strings.Contains(section(t, guide, "## Register a second App for terminals", "## Give the backend"), "Contents") {
			t.Error("the guide gives the App for terminals file access")
		}
	})

	t.Run("the guide names the approval, the new sign-in and the Pull requests check for existing installations (444:G5)", func(t *testing.T) {
		upgrade := flat(section(t, read(t, appGuide), "**Upgrading a deployment set up before the feature graph.**", "\n\n"))
		for _, want := range []string{"**Contents**", "Read-only", "owner must approve", "sign out and sign in again",
			"check that **Pull requests** is Read-only", "no write permission is added"} {
			if !strings.Contains(upgrade, want) {
				t.Errorf("the upgrade steps lack %q", want)
			}
		}
	})

	t.Run("the product context and the standards list read-only file access for the main App only (444:G5)", func(t *testing.T) {
		row := regexp.MustCompile(`(?m)^\| GitHub App permissions .*$`).FindString(read(t, context))
		if !strings.Contains(row, "read-only on repository Contents (main App only)") {
			t.Errorf("product context: %s", row)
		}
		if !strings.Contains(read(t, standards), "Only the main App has read-only access to repository files (Contents)") {
			t.Error("standards do not list the main App's file access")
		}
	})

	t.Run("there are still exactly two write permissions and five writes (444:G43)", func(t *testing.T) {
		var writes []string
		for _, m := range regexp.MustCompile(`\*\*([A-Za-z ]+):\*\* Read and write`).FindAllStringSubmatch(read(t, appGuide), -1) {
			writes = append(writes, m[1])
		}
		if !slices.Equal(writes, []string{"Issues", "Projects"}) {
			t.Errorf("the guide grants write on %q", writes)
		}
		// The guide's next numbered step follows its list, so only the indented items are the writes.
		list := section(t, read(t, appGuide), "exactly five writes to GitHub:\n", "\n4. ")
		var listed []string
		for _, m := range regexp.MustCompile(`(?m)^ +\d\. (.*?)\.?$`).FindAllStringSubmatch(list, -1) {
			listed = append(listed, m[1])
		}
		if !slices.Equal(listed, githubWrites) {
			t.Errorf("the guide lists %q", listed)
		}
		for _, path := range []string{context, standards} {
			if got := writeList(t, path); !slices.Equal(got, githubWrites) {
				t.Errorf("%s lists %q", path, got)
			}
		}
	})
}

func TestGuideSaysWhatAKeptGraphHolds(t *testing.T) {
	kept := flat(section(t, read(t, appGuide), "**What a kept feature graph holds.**", "**The backend's permission on the table.**"))
	for _, want := range []string{"private repositories", "removed from GitHub", "until two newer graphs are built",
		"repository is deleted or the App is removed", "**Delete a kept feature graph by hand.**", "graph#", "aws dynamodb delete-item",
		"builds a new graph the next time"} {
		if !strings.Contains(kept, want) {
			t.Errorf("the guide lacks %q", want)
		}
	}
}
