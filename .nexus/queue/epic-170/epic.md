---
feature: "Project Context"
feature_issue: "#49"
feature_path: docs/features/project-context
epic: "Only the Raiden extension can frame a team's web view"
slug: only-extension-frames-web-view
created: 2026-12-05
type: enhancement
complexity: S
complexity_drivers: [one new deployment setting, one hosting response rule]
concepts: ["raiden-web-view", "web-view-hosting", "backend-settings", "aws-deployment", "raiden-page-host", "github-sign-in", "raiden-app-shell"]
link: "#170"
---

# Epic: Only the Raiden extension can frame a team's web view

## Description

The Raiden tab will show a team's own web view inside a frame. The web view can change sprint assignments, so no other site may be able to frame it. A site that framed it could trick a signed-in person into clicking.

This epic makes the web view's hosting allow framing only by the Raiden extension on github.com. The settings command learns the extension ID, and the web view update command applies the rule that uses it. A team that has not set an ID gets the safe setting, which allows no framing at all.

## Success Metrics

- A web view deployed with an extension ID loads inside the Raiden tab on github.com and is refused in a frame on any other site.
- A web view deployed with no extension ID is refused in every frame.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Store the extension ID with the settings command
Send the framing rule with the web view

## User Stories

### Story #175: Store the extension ID with the settings command

- **story_type:** user
- **size:** S

**As a** team's engineering lead, **I want** the settings command to store my Raiden extension's ID, **so that** the web view can be limited to my own extension.

#### Acceptance Criteria

- [ ] **Given** the lead runs the settings command, **when** they enter an extension ID at its prompt, **then** the command stores that ID for the team's deployment and reports it back
- [ ] **Given** the production env file holds an extension ID, **when** the lead runs the settings command, **then** the command stores that ID without asking for it
- [ ] **Given** the lead leaves the extension ID blank, **when** the command finishes, **then** it says that no site may frame the web view until an ID is stored

#### Notes

A team that builds its own extension has a different ID, so each team enters its own.

### Story #176: Send the framing rule with the web view

- **story_type:** user
- **size:** S

**As a** team's engineering lead, **I want** the web view's hosting to allow framing only by my extension on github.com, **so that** no other site can frame the web view.

#### Acceptance Criteria

- [ ] **Given** an extension ID is stored, **when** the lead runs the web view update command, **then** the deployed web view allows framing only by the extension with that ID on github.com
- [ ] **Given** no extension ID is stored, **when** the lead runs the web view update command, **then** the deployed web view allows no framing at all
- [ ] **Given** a page on any other site, **when** it tries to frame the web view, **then** the browser refuses to show it
- [ ] **Given** the Raiden tab on a github.com repository page, **when** it frames the web view, **then** the web view loads

#### Notes

The rule must name github.com as well as the extension, because the browser checks every page above the frame.

## Assumptions

- Each team deploys its own web view and runs the settings command for it.

## Out of Scope

- Fixing one published extension ID in the repository, for all teams.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #175 | none |
| #176 | #175 |
