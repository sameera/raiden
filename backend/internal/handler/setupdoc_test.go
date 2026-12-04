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
		"**Organization permissions**",
	} {
		if !strings.Contains(doc, want) {
			t.Errorf("setup instructions lack %q", want)
		}
	}
}

// Story #150, D7: the guide names read and write on project items as the only new write
// permission, with the owner-approval and sign-in-again steps for an existing deployment (149:G8).
func TestSetupDocNamesTheProjectWriteOnly(t *testing.T) {
	raw, err := os.ReadFile("../../../docs/setup/github-app.md")
	if err != nil {
		t.Fatal(err)
	}
	doc := string(raw)
	for _, want := range []string{
		"**Projects:** Read and write",
		"no other write permission",
		"approve the new permission",
		"sign in again",
	} {
		if !strings.Contains(doc, want) {
			t.Errorf("setup instructions lack %q (149:G8)", want)
		}
	}
	for _, bad := range []string{"Issues:** Read and write", "Contents:** Read and write", "Metadata:** Read and write",
		"Pull requests:** Read and write", "Raiden never writes to GitHub"} {
		if strings.Contains(doc, bad) {
			t.Errorf("setup instructions must not say %q (149:G8)", bad)
		}
	}
}
