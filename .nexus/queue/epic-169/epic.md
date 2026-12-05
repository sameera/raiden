---
feature: "Project Context"
feature_issue: "#49"
feature_path: docs/features/project-context
epic: "The Raiden tab shows the web view of the repository's owner"
slug: owner-web-view
created: 2026-12-05
type: enhancement
complexity: M
complexity_drivers: [three stories that share one stored map of owners, the Raiden tab and the settings page both change, a github.com page must not be able to change the map]
concepts: ["raiden-page-host", "raiden-web-view", "web-view-sign-out", "repository-context", "github-client", "backend-settings", "raiden-app-shell"]
link: "#169"
record: "#184"
record_state: closed
---

# Epic: The Raiden tab shows the web view of the repository's owner

## Description

The Raiden tab now shows the web view of the team that owns the repository. The extension keeps a local map from repository owner to web view address. It looks up the owner of the open repository and shows that team's web view. The extension no longer signs in to a backend itself.

When an owner has no address, the Raiden tab shows a prompt with one Connect button. The button opens a settings page with the owner filled in. On the settings page the person lists, adds, replaces and removes the addresses.

This is the second goal of the initiative that lets one extension build show each team's own web view. It builds on the framed web view from #168. Each owner has one web view address, and one address may serve several owners.

## Success Metrics

- A person who has saved an address for an owner sees that owner's web view in the Raiden tab on the owner's repositories, without leaving GitHub.
- A person who opens the Raiden tab on a repository whose owner has no address reaches the settings page with the owner filled in using one click.
- A page on github.com cannot change which address the extension shows, in every attempt a test page makes.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Manage connections on the settings page; Show the owner's web view; Connect an owner from the Raiden tab

## User Stories

### Story #177: Manage connections on the settings page

**As a** team lead, **I want** a settings page where I list, add, replace and remove the web view address of each owner, **so that** the Raiden tab shows my team's web view.

## Acceptance Criteria

- [ ] **Given** the settings page is open, **when** it loads, **then** it lists each owner with its address and a Remove button.
- [ ] **Given** an owner and an address that uses https, or an address on localhost, **when** the person presses Save, **then** the owner is saved with that address on this browser only.
- [ ] **Given** an address that does not use https and is not on localhost, **when** the person presses Save, **then** nothing is saved and the page says why.
- [ ] **Given** an owner that already has an address, **when** the person enters another address for that owner, **then** the page names the current address and saving replaces it. Owner names match without regard to letter case.
- [ ] **Given** a listed owner, **when** the person presses Remove, **then** the address is deleted and the person stays signed in to the web view, and the page says so next to the list and tells the person to sign out in the Raiden tab first on a shared computer.

## Notes

One address may serve several owners. The map holds no sign-in record.

### Story #178: Show the owner's web view

**As a** developer, **I want** the Raiden tab to show the web view of the repository's owner, **so that** I use my team's own Raiden without entering anything.

## Acceptance Criteria

- [ ] **Given** the open repository's owner has a saved address, **when** the person opens the Raiden tab, **then** the tab shows the web view at that address, which asks the person to sign in.
- [ ] **Given** an owner saved as `Acme`, **when** the person opens the Raiden tab on a repository of owner `acme`, **then** the tab shows the web view saved for `Acme`.
- [ ] **Given** a test page on github.com, **when** it tries to read or change the saved addresses, **then** every attempt fails and the address the tab shows is unchanged.

## Notes

The web view signs in and keeps its own sign-in. Choosing and showing the web view is all the extension does.

### Story #179: Connect an owner from the Raiden tab

**As a** developer, **I want** a prompt in the Raiden tab with a Connect button when my owner has no address, **so that** I reach the settings page with the owner already filled in.

## Acceptance Criteria

- [ ] **Given** the open repository's owner has no saved address, **when** the person opens the Raiden tab, **then** the tab shows a prompt that names the owner and has one Connect button.
- [ ] **Given** the prompt, **when** the person presses Connect, **then** the settings page opens in a new tab with the owner filled in.
- [ ] **Given** the person saved an address from that settings tab, **when** they return to the open Raiden tab, **then** the tab shows that web view without a reload by hand.
- [ ] **Given** any page, **when** the person clicks the toolbar icon, **then** the settings page opens.

## Assumptions

- The web view from #168 already runs framed, signs in by popup, and follows the repository and the theme the extension gives it.
- Every team has deployed its own web view before it connects an owner.
- Each owner has one backend, so two addresses never serve one owner's repositories.

## Out of Scope

- Limiting which sites may frame a web view. That is stub #170.
- Removing the extension's own sign-in and build values. That is stub #171.
- A backend API that lists a backend's owners and repositories.
- A hosted directory of backends or a multi-tenant service.
- Making the web view run framed and sign in by popup. That is #168.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #177 | none |
| #178 | #177 |
| #179 | #177, #178 |
