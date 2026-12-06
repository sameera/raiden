package handler

import (
	"os"
	"strings"
	"testing"
)

// Story #85 AC6, D13, D14, G40, stories #103 and #114: the setup instructions name the table, the backend's permission to
// read and write it, the request header the backend must accept, and the App's one new permission.
func TestSetupDocNamesTheDataPath(t *testing.T) {
	raw, err := os.ReadFile("../../../docs/setup/github-app.md")
	if err != nil {
		t.Fatal(err)
	}
	doc := string(raw)
	for _, want := range []string{
		"RAIDEN_TABLE",
		"`pk`", "`sk`",
		"dynamodb:Query", "dynamodb:PutItem", "dynamodb:DeleteItem",
		"`authorization`",
		"POST /grooming/sync",
		"POST /grooming/goal",
		"POST /grooming/move",
		"POST /grooming/order",
		"POST /grooming/milestone",
		"adds an iteration to the linked project",
		"**Organization permissions**",
	} {
		if !strings.Contains(doc, want) {
			t.Errorf("setup instructions lack %q", want)
		}
	}
}

// Story #150, D7 as widened by epic #214 (story #215 AC1 and AC2, D1, G1, G2): the guide names
// read and write on repository issues and on organization projects as the only write permissions,
// says why the issues one is needed, and gives the owner-approval and sign-in-again steps for an
// existing deployment.
func TestSetupDocNamesTheTwoWritesOnly(t *testing.T) {
	raw, err := os.ReadFile("../../../docs/setup/github-app.md")
	if err != nil {
		t.Fatal(err)
	}
	doc := string(raw)
	// Prose wraps across lines, so phrases are matched with single spaces.
	flat := strings.Join(strings.Fields(doc), " ")
	for _, want := range []string{
		"**Issues:** Read and write",
		"**Projects:** Read and write",
		"GitHub offers no narrower permission for milestones",
		"only because GitHub has no milestone-only permission",
		"edit, close, label and comment on issues",
		"no other write permission",
		"approve the new permission",
		"sign in again",
	} {
		if !strings.Contains(flat, want) {
			t.Errorf("setup instructions lack %q", want)
		}
	}
	if n := strings.Count(doc, ":** Read and write"); n != 2 {
		t.Errorf("setup instructions grant %d read and write permissions, want 2", n)
	}
	for _, bad := range []string{"Contents:** Read and write", "Metadata:** Read and write",
		"Pull requests:** Read and write", "Raiden never writes to GitHub", "the only write Raiden asks for"} {
		if strings.Contains(doc, bad) {
			t.Errorf("setup instructions must not say %q", bad)
		}
	}
	_, upgrade, found := strings.Cut(flat, "**Upgrading a deployment set up before Grooming created milestones.**")
	if !found {
		t.Fatal("setup instructions lack the upgrade steps for milestone creation")
	}
	upgrade, _, _ = strings.Cut(upgrade, "## ")
	for _, want := range []string{
		"**Issues** entry from Read-only to **Read and write**",
		"organization's owner must approve the new permission",
		"every lead must sign out and sign in again",
	} {
		if !strings.Contains(upgrade, want) {
			t.Errorf("the upgrade steps lack %q (214:G2)", want)
		}
	}
}
