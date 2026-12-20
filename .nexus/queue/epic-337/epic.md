---
feature: "All Projects"
feature_path: docs/features/all-projects
feature_issue: "#336"
epic: "Groom across every project from one view"
slug: groom-across-all-projects
created: 2026-12-19
type: enhancement
complexity: M
complexity_drivers: ["first view that reads more than one repository", "sprints from different origins share a band", "load time grows with the number of origins"]
concepts: ["raiden-web-view", "raiden-banner", "raiden-app-shell", "raiden-page-host", "github-sign-in", "github-client", "repository-context"]
link: "#337"
record: "#346"
record_state: closed
---

# Epic: Groom across every project from one view

## Description

The web view's repository selector gets an **All Projects** option. Picking it opens Grooming across every repository the person can reach that already has sprint records in Raiden. Today Grooming shows one repository at a time, so a lead with several repositories switches between them and compares sprints from memory.

Issues are grouped by origin. The origin is the GitHub project when a project supplies the repository's backlog, and the repository itself otherwise. Two repositories that share a project form one group. Sprints with the same start and end dates share one band, with a group for each origin inside it. Sprints with different dates get their own bands. The backlog uses the same groups.

The view is for reading. A lead sees, filters and opens issues there, and picks the repository in the selector to change anything. The Chrome extension does not get the option, because its repository comes from the GitHub page it sits on.

## Success Metrics

- A lead sees the current sprint's issues for all their origins without changing the selected repository.
- Each origin's issues in All Projects match the issues and sprints its own Grooming page shows.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Pick All Projects in the repository selector; Cover every repository with sprint records in Raiden; See sprint bands grouped by origin; See the backlog grouped by origin

## User Stories

### Story #338: Pick All Projects in the repository selector

**As an** engineering lead, **I want** an All Projects option in the web view's repository selector, **so that** I can open one view of all my work.

## Acceptance Criteria

- [ ] AC1: **Given** a signed-in person in the web view, **when** they open the repository selector, **then** All Projects is listed above the repositories
- [ ] AC2: **Given** the selector is open, **when** the person picks All Projects, **then** the Grooming page opens for All Projects and the banner reads All Projects
- [ ] AC3: **Given** the Raiden tab on github.com, **when** it opens, **then** it offers no All Projects option and shows only that page's repository
- [ ] AC4: **Given** a person last picked All Projects, **when** they return to the web view, **then** it opens on All Projects, and signing out clears that choice
- [ ] AC5: **Given** All Projects is picked, **when** the person opens a page other than Grooming, **then** the page asks them to pick a repository

### Story #339: Cover every repository with sprint records in Raiden

**As an** engineering lead, **I want** All Projects to find my repositories by itself, **so that** I do not keep a list of them.

## Acceptance Criteria

- [ ] AC1: **Given** a repository the person can reach that has sprint records in Raiden, **when** All Projects loads, **then** that repository's sprints and open issues are included
- [ ] AC2: **Given** a repository the person cannot read on GitHub, **when** All Projects loads, **then** nothing from it is shown, including its name
- [ ] AC3: **Given** two repositories whose backlog comes from the same GitHub project, **when** All Projects loads, **then** the project appears as one origin and each of its issues appears once in it
- [ ] AC4: **Given** none of the person's repositories has sprint records in Raiden, **when** All Projects loads, **then** the page says so and tells them to open a repository that has sprints in Grooming first

## Notes

This story is checked on screen together with the sprint bands or the backlog, which show what it loads.

A repository gets sprint records in Raiden when someone opens it in Grooming and it has sprints. A repository nobody has opened there is not included.

### Story #340: See sprint bands grouped by origin

**As an** engineering lead, **I want** each sprint band to group its issues by origin, **so that** I can compare the work of all my origins over the same dates.

## Acceptance Criteria

- [ ] AC1: **Given** sprints from several origins with the same start and end dates, **when** the bands show, **then** those sprints share one band
- [ ] AC2: **Given** two sprints whose start or end dates differ, **when** the bands show, **then** each has its own band and the bands follow date order
- [ ] AC3: **Given** a band with issues from several origins, **when** the lead reads it, **then** the issues sit in one group per origin, and each group is headed by the origin's name and that origin's sprint name
- [ ] AC4: **Given** an issue in All Projects, **when** the lead opens its origin's own Grooming page, **then** the issue is in the same sprint there
- [ ] AC5: **Given** any sprint band in All Projects, **when** the lead uses it, **then** they can filter and open its issues, and no control moves, reorders or edits anything

### Story #341: See the backlog grouped by origin

**As an** engineering lead, **I want** issues with no sprint grouped by origin, **so that** I can see what is still unplanned in each origin.

## Acceptance Criteria

- [ ] AC1: **Given** open issues with no sprint in several origins, **when** the backlog shows, **then** they sit in one group per origin, headed by the origin's name
- [ ] AC2: **Given** a filter text, **when** the lead types it, **then** matching issues stay under their origin and origins with no match are hidden
- [ ] AC3: **Given** an issue in the backlog, **when** the lead clicks it, **then** it opens in the side sheet as it does in a single repository, and no control moves, reorders or edits it

## Assumptions

- "The sprints the user is working on" means the sprints of every repository the person can reach that has sprint records in Raiden, not only sprints with issues assigned to them.
- An origin is the GitHub project that supplies a repository's backlog, or the repository itself when no project does.
- An issue that two origins list appears once under each, as it does on each origin's own Grooming page.
- Sprints that have ended follow the rules Grooming already uses for hiding them and for issues left in them.

## Out of Scope

- The option in the Chrome extension.
- Moving issues, changing row order, and creating or editing sprints and milestones from All Projects.
- Sprint goals, objectives, progress bars and milestone headers in All Projects.
- Choosing which repositories All Projects includes.
- A Roadmap across all projects.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #338 | none |
| #339 | #338 |
| #340 | #339 |
| #341 | #339 |
