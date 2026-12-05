---
feature: "Project Context"
feature_issue: "#49"
feature_path: docs/features/project-context
epic: "A team's web view works inside the Raiden tab"
slug: framed-web-view
created: 2026-12-05
type: enhancement
complexity: M
complexity_drivers: [popup sign-in across a frame is unproven, three stories that share one framed mode, web view host and shared pages both change]
concepts: ["raiden-web-view", "raiden-page-host", "web-view-sign-out", "raiden-sidebar", "raiden-banner", "repository-menu", "raiden-app-shell"]
link: "#168"
record: "#180"
record_state: closed
---

# Epic: A team's web view works inside the Raiden tab

## Description

A team's web view gains a framed mode. It uses this mode when it runs inside the Raiden tab on github.com. Outside a frame, the web view works as it does today.

In framed mode the person signs in through a popup and stays signed in after a reload. The web view shows the repository and the theme of the GitHub page around it, and follows them when they change. GitHub's header already shows the repository, so the web view hides its own banner and repository menu, and puts the username and Sign out in its sidebar.

This is the first goal of the initiative that lets one extension build show each team's own web view. The popup sign-in is the one piece not yet proven, so it is built first.

## Success Metrics

- A person signs in to a framed web view and reaches a Raiden page without leaving the GitHub tab.
- The web view opened outside a frame behaves exactly as before.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Sign in through a popup; Follow the GitHub page's repository and theme; Show the framed layout with Sign out in the sidebar

## User Stories

### Story #172: Sign in through a popup

- **story_type:** user
- **size:** M

**As a** team member, **I want** to sign in to my team's web view while it runs inside the Raiden tab, **so that** I can use Raiden on github.com without leaving the page.

#### Acceptance Criteria

- [ ] **Given** a framed web view and a person who is not signed in, **when** they choose Sign in, **then** GitHub's sign-in opens in a popup and the Raiden tab stays where it was.
- [ ] **Given** the person approves the sign-in in the popup, **when** the popup finishes, **then** the popup closes and the framed web view shows them signed in.
- [ ] **Given** a person signed in through the popup, **when** the Raiden tab is reloaded, **then** the framed web view still shows them signed in.
- [ ] **Given** a sign-in result that comes from any site other than the web view itself, or that does not match a sign-in the frame started, **when** the frame receives it, **then** the frame ignores it and the person stays signed out.
- [ ] **Given** the team's GitHub App as it is configured today, **when** a person signs in through the popup, **then** sign-in succeeds with no new return address registered.

#### Notes

This is the one unproven piece of the initiative. Build it first.

### Story #173: Follow the GitHub page's repository and theme

- **story_type:** user
- **size:** S

**As a** team member, **I want** the framed web view to show the repository and theme of the GitHub page I am on, **so that** Raiden never disagrees with the page around it.

#### Acceptance Criteria

- [ ] **Given** the web view is opened framed with a repository and a theme in its address, **when** it loads, **then** it shows that repository's Raiden page in that theme.
- [ ] **Given** a framed web view showing one repository, **when** the repository or the theme in its address changes, **then** the page shows the new repository or theme without a reload.
- [ ] **Given** the web view is opened outside a frame with a repository in its address, **when** it loads, **then** it behaves as it does today and ignores that repository.

### Story #174: Show the framed layout with Sign out in the sidebar

- **story_type:** user
- **size:** S

**As a** team member, **I want** the framed web view to drop the parts GitHub already shows and keep Sign out in reach, **so that** the Raiden tab looks like part of the GitHub page.

#### Acceptance Criteria

- [ ] **Given** a framed web view, **when** it renders, **then** the banner and the repository menu are not shown.
- [ ] **Given** a signed-in person in a framed web view, **when** it renders, **then** the sidebar shows their username and a Sign out control.
- [ ] **Given** a signed-in person in a framed web view, **when** they choose Sign out, **then** the frame reloads signed out and still shows the same repository and theme.
- [ ] **Given** the web view opened outside a frame, **when** it renders, **then** the banner and the repository menu show as they do today.

## Assumptions

- The extension already opens the web view framed and passes it the repository and the theme; choosing which web view to open belongs to #169.

## Out of Scope

- Choosing the web view by repository owner, and connecting owners on the settings page. That is stub #169.
- Limiting which sites may frame the web view. That is stub #170.
- Removing the extension's own sign-in and build values. That is stub #171.
- A sidebar sign-in control that covers several backends.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #172 | none |
| #173 | none |
| #174 | #172 |
