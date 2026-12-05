---
feature: "Github Projects"
feature_issue: "#205"
feature_path: docs/features/github-projects
epic: "Load the backlog from the repository's linked GitHub project"
slug: backlog-from-linked-project
created: 2026-12-05
type: enhancement
complexity: M
complexity_drivers: [backlog read changes source from repository search to project items, project issues may come from other repositories, fallback path keeps today's read]
concepts: ["repository-context", "raiden-app-shell", "raiden-page-host", "raiden-web-view", "grooming-github-links", "web-repository-picker", "repository-menu"]
link: "#206"
record: "#210"
record_state: closed
---

# Epic: Load the backlog from the repository's linked GitHub project

## Description

Today the Grooming backlog lists the open issues found by a search over one repository. A team that plans in a GitHub project sees a different set: the project holds the issues the team chose to track, and it can hold issues from several repositories.

This epic makes Raiden find the GitHub project linked to the current repository and list the project's open issues as the backlog. The lead then grooms the same set of issues that the team's project board shows.

## Success Metrics

- For a repository with a linked project, every open issue in that project appears in the backlog, and no issue outside the project appears as a backlog item.
- For a repository with no linked project, the backlog shows the same issues it shows today.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Find the project linked to the repository; List the linked project's open issues as the backlog

## User Stories

### Story #207: Find the project linked to the repository

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** Raiden to find the GitHub project linked to the repository I am grooming, **so that** the backlog can come from the project my team plans in.

## Acceptance Criteria

- [ ] **Given** a repository with one linked project the lead can read, **when** the Grooming page loads, **then** Raiden uses that project as the backlog's source.
- [ ] **Given** a repository with several linked projects, **when** the Grooming page loads, **then** Raiden uses the same project that supplies the repository's sprints.
- [ ] **Given** a repository whose recorded sprint project the lead cannot read, **when** the Grooming page loads, **then** the backlog says the lead cannot read the project and tells the lead to ask the project's owner for access.

### Story #208: List the linked project's open issues as the backlog

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** the backlog to list the open issues in the linked project, **so that** I groom the same issues my team's project board shows.

## Acceptance Criteria

- [ ] **Given** a linked project, **when** the backlog loads, **then** it lists every open issue in the project and no issue that is not in the project.
- [ ] **Given** a project that holds an issue from another repository, **when** the backlog loads, **then** that issue appears with its repository-qualified reference.
- [ ] **Given** a project that holds draft items or pull requests, **when** the backlog loads, **then** they do not appear in the backlog.
- [ ] **Given** a project issue with parent issues outside the project, **when** the backlog loads, **then** the issue still shows under its full chain of parent issues.
- [ ] **Given** a project item whose issue the lead cannot read, **when** the backlog loads, **then** it is not listed and the backlog says how many items it could not show.

### Story #209: Keep the repository backlog when no project is linked

- **story_type:** user
- **size:** S

**As an** engineering lead on a repository with no linked project, **I want** the backlog to keep listing the repository's open issues, **so that** Grooming still works before my team links a project.

## Acceptance Criteria

- [ ] **Given** a repository with no linked project, **when** the backlog loads, **then** it lists the repository's open issues as it does today.
- [ ] **Given** a repository whose only linked project is removed, **when** the lead reloads Grooming, **then** the backlog lists the repository's open issues.

## Assumptions

- The project that supplies the repository's sprints is the right project for the backlog when several are linked.
- Sprint moves keep writing the issue's iteration in that same project. A move also accepts an issue from another repository when that issue has an item in that project.

## Out of Scope

- Letting the lead choose which linked project feeds the backlog.
- Filtering the project's issues by a project view or a saved query.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #207 | none |
| #208 | #207 |
| #209 | #207 |
