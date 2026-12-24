---
feature: "All Projects"
feature_issue: "#336"
feature_path: docs/features/all-projects
epic: "Choose which projects the project picker shows"
slug: project-picker-filter
created: 2026-12-20
type: enhancement
complexity: S
complexity_drivers: ["one new Settings section", "one change to the existing picker", "the choice is kept between visits"]
concepts: ["web-view-connections", "repository-menu", "raiden-web-view", "raiden-banner", "web-repository-picker", "repository-context", "raiden-app-shell"]
link: "#351"
---

# Epic: Choose which projects the project picker shows

## Description

The project picker is the repository menu in the web view's banner. It lists every repository the person can reach through Raiden's GitHub App. A person with many repositories works on a few of them, but has to search or scroll past the rest on every switch.

Settings gets a list of the same projects. The person excludes the ones they do not want in the picker, and the picker stops listing them. Nothing is excluded until the person does so. While any project is excluded, the picker says that more projects are available and can be enabled in Settings, so a missing project is not mistaken for lost access.

## Success Metrics

- A person who excludes projects sees only the remaining ones in the picker, on this visit and the next.
- A person who looks for an excluded project learns from the picker itself where to enable it.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Exclude projects from the picker in Settings; The picker says when projects are excluded

## User Stories

### Story #352: Exclude projects from the picker in Settings

**As an** engineering lead, **I want** to choose in Settings which projects the picker leaves out, **so that** I pick from only the projects I work on.

## Acceptance Criteria

- [ ] AC1: **Given** a person who has excluded nothing, **when** they open the picker, **then** it lists every project they can reach
- [ ] AC2: **Given** the Settings page in the web view, **when** the person opens it, **then** it lists every project they can reach, each with a tick box that says whether the picker shows it
- [ ] AC3: **Given** a person excludes a project in Settings, **when** they open the picker on this visit or a later one, **then** that project is not listed and typing its name does not find it, and enabling it again brings it back
- [ ] AC4: **Given** All Projects is picked or nothing is picked yet, **when** the person opens Settings, **then** they can still choose which projects the picker shows
- [ ] AC5: **Given** the person excludes the project they have open, **when** the choice takes effect, **then** that project stays open until they pick another

## Notes

Today the web view's Settings page asks the person to pick a repository when none is open. The project list must not depend on that.

### Story #353: The picker says when projects are excluded

**As an** engineering lead, **I want** the picker to tell me that some projects are left out, **so that** I know where to find one that is missing.

## Acceptance Criteria

- [ ] AC1: **Given** at least one reachable project is excluded, **when** the person opens the picker, **then** a message says that more projects are available and can be enabled in Settings
- [ ] AC2: **Given** no reachable project is excluded, **when** the person opens the picker, **then** the message does not show
- [ ] AC3: **Given** at least one reachable project is excluded, **when** the picker has no project to list, because the typed text matches none or every project is excluded, **then** the message still shows

## Assumptions

- "Project" means an entry in the web view's repository menu, which is a repository, not a GitHub Projects board.
- A ticked box means the picker shows the project, so every box starts ticked and the person unticks one to exclude it.
- The choice belongs to one person in one browser, and signing out clears it, as it clears the last picked repository.
- A project the person gains access to later shows in the picker until they exclude it.

## Out of Scope

- Changing what the All Projects view covers: it still includes excluded projects, and All Projects stays in the picker.
- The Raiden tab on github.com, which has no picker.
- Sharing the choice between browsers or with the team.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #352 | none |
| #353 | #352 |
