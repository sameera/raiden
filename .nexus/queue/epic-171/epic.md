---
feature: "Project Context"
feature_issue: "#49"
feature_path: docs/features/project-context
epic: "One extension build works for every team"
slug: one-extension-build
created: 2026-12-05
type: enhancement
complexity: M
complexity_drivers: [one M story removing sign-in code and build inputs, two S stories, existing build and storage patterns, no new infrastructure]
concepts: ["raiden-web-view", "github-client", "backend-settings", "raiden-page-host", "github-sign-in", "raiden-app-shell", "repository-context"]
link: "#171"
record: "#185"
record_state: closed
---

# Epic: One extension build works for every team

## Description

The extension build carries a backend address and a GitHub client ID, so each team must build its own copy. Once the Raiden tab frames each team's web view, the extension no longer signs in to a backend and these two values have no use.

This epic removes them from the extension build. The web view build keeps both. The fixed extension ID stays, because the team's web view needs it to allow framing. People who already signed in under the old extension lose that stored sign-in on update, see the connect prompt, and sign in once in the web view.

The setup guides then describe one shared extension build and a per-team web view build. The epic builds on the connection map in #169 and the popup sign-in in #168.

## Success Metrics

- One extension build, made with no team-specific values, works for two teams with different web view addresses.
- After an update, no sign-in token from the old extension remains in the extension's storage.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Remove the extension's own sign-in and build values; Clear old sign-in data on update

## User Stories

### Story #181: Remove the extension's own sign-in and build values

**As a** team administrator, **I want** the extension build to need no backend address and no client ID, **so that** one build works for every team.

## Acceptance Criteria

- [ ] **Given** a build made with no team values set, **when** the build finishes, **then** it succeeds and produces a loadable extension
- [ ] **Given** the built extension, **when** its permissions and code are checked, **then** it holds no backend address, no client ID, and no permission that only backend sign-in needed
- [ ] **Given** the extension ID is fixed for the release, **when** the extension is built twice by two teams, **then** both builds have the same extension ID
- [ ] **Given** the web view build, **when** it runs with a backend address and client ID, **then** it still uses both

## Notes

The extension's own sign-in path is already unused once #169 shows the team's web view. This story deletes it and the build inputs that fed it.

### Story #182: Clear old sign-in data on update

**As a** person who signed in under the old extension, **I want** the update to remove my old stored sign-in and preferences, **so that** no unused token stays in my browser.

## Acceptance Criteria

- [ ] **Given** an install that holds an old sign-in record and old preferences, **when** the extension updates to this version, **then** both are deleted
- [ ] **Given** that update has run, **when** the person opens the Raiden tab on a repository, **then** they see the connect prompt and not a signed-in view
- [ ] **Given** a fresh install with no old data, **when** the extension starts, **then** it starts without error and changes nothing else

## Notes

The connection map from #169 is kept. Only the old sign-in record and old preferences are removed.

### Story #183: Update the setup guides

**As a** team administrator, **I want** the setup guides to describe the shared extension build, **so that** I do not set values the extension ignores.

## Acceptance Criteria

- [ ] **Given** the GitHub App and local-development guides, **when** an administrator reads the build settings, **then** the backend address and client ID are listed for the web view only
- [ ] **Given** the AWS deployment guide, **when** an administrator follows the extension build steps, **then** they build the extension with no team values
- [ ] **Given** the guides, **when** an administrator looks for the extension ID, **then** they find that the key still fixes it and why the web view needs it

## Notes

The deployment command that builds the extension against a deployment also stops reading the backend address and client ID.

## Assumptions

- The first two stories assume the Raiden tab already frames the team's web view, delivered by #168 and #169.
- Raiden has no users yet, so one extra sign-in after update is acceptable.

## Out of Scope

- A hosted directory of backends or a shared multi-tenant service.
- Changes to the GitHub App's permissions.
- The rule that only the extension may frame a web view, which #170 covers.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #181 | none |
| #182 | #181 |
| #183 | #181 |
