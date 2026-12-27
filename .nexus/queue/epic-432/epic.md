---
feature: "All Projects"
feature_path: docs/features/all-projects
feature_issue: "#336"
epic: "Plan sprints and order issues from All Projects"
slug: all-projects-view-enhancements
created: 2026-12-27
type: enhancement
complexity: M
complexity_drivers: ["sprint moves must work across several projects on one page", "parent and child moves must match the single-repository Grooming page", "two of the three stories have already landed"]
concepts: ["all-projects-view", "grooming-sprint-assignments", "grooming-sprint-bands", "grooming-issue-lookup", "all-projects-load", "repository-context", "raiden-app-shell"]
link: "#432"
---

# Epic: Plan sprints and order issues from All Projects

## Description

All Projects shows Grooming for every repository a lead can reach that has sprint records in Raiden. It shipped as a view for reading only. To change an issue's order or sprint, the lead had to pick that repository, make the change, and come back.

This epic lets a lead do that planning in All Projects. An editor drags an issue to a new place in its section, or to another sprint of the same project. Anyone can collapse a project's section to get it out of the way.

Reordering and collapsible sections are already on `main`. Reordering landed in c726b2b59a94924616458482498dc0314467ab00, and collapsible sections landed in 34d3755717c7b0ac0852a057efc627e792ca46fb. They are stories here so that the epic's close and distillation record them. Sprint assignment by drag and drop is the work still to build.

## Success Metrics

- A lead assigns sprints and orders issues for every project they can edit without leaving All Projects.
- After a reload, each issue's sprint and place in All Projects match its project's own Grooming page.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Reorder a project's issues by dragging; Collapse a project's section; Assign an issue to a sprint by dragging

## User Stories

### Story #433: Reorder a project's issues by dragging

**As an** engineering lead, **I want** to drag an issue to a new place in its project's section, **so that** I can set priorities without leaving All Projects.

## Acceptance Criteria

- [ ] AC1: **Given** an editor of a project, **when** they drag an issue to another place in the same section, **then** the issue shows there at once and is still there after a reload
- [ ] AC2: **Given** an issue being dragged to reorder it, **when** it is dropped on another project's section, **then** neither project's order changes
- [ ] AC3: **Given** a person who cannot edit a project, **when** they view its sections, **then** they cannot drag its issues
- [ ] AC4: **Given** a reorder that could not be saved, **when** the save fails, **then** the new order stays on screen and a notice says it was not saved and why

## Notes

Already implemented in c726b2b59a94924616458482498dc0314467ab00, committed to `main` with no pull request. Check the criteria against that code. Do not build it again. The pull request for the sprint assignment story should also claim this story, so that the epic can close.

### Story #434: Collapse a project's section

**As an** engineering lead, **I want** to collapse a project's section from its header, **so that** I can focus on the projects I am planning.

## Acceptance Criteria

- [ ] AC1: **Given** an expanded project section in a sprint or in the Backlog, **when** the lead clicks its header, **then** its issues are hidden and the header stays, and a second click shows them again
- [ ] AC2: **Given** a project with several sections, **when** the lead collapses one, **then** every other section stays as it was
- [ ] AC3: **Given** a lead using a keyboard or a screen reader, **when** they reach a section header, **then** they can toggle it and are told whether it is expanded

## Notes

Already implemented in 34d3755717c7b0ac0852a057efc627e792ca46fb, committed to `main` with no pull request. Check the criteria against that code. Do not build it again. The pull request for the sprint assignment story should also claim this story, so that the epic can close.

### Story #435: Assign an issue to a sprint by dragging

**As an** engineering lead, **I want** to drag an issue to another sprint of its project, **so that** I can plan sprints for all my projects in one place.

## Acceptance Criteria

- [ ] AC1: **Given** an editor of a project, **when** they drag an issue to another of that project's sprints, or to the Backlog to take it out of its sprint, **then** the issue shows there at once and is still there after a reload
- [ ] AC2: **Given** an issue being dragged, **when** it is dropped on another project's section, **then** no issue changes sprint
- [ ] AC3: **Given** an issue with or without child issues, **when** it is dropped on another sprint, **then** the same issues move, and land in the same place, as on that project's own Grooming page
- [ ] AC4: **Given** a move that could not be saved, **when** the save fails, **then** the issue returns to the last sprint it was saved in and a notice names the issue and the reason
- [ ] AC5: **Given** a sprint that has ended, or a project the person cannot edit, **when** they try to move an issue into that sprint or within that project, **then** no issue changes sprint

## Notes

This is the only story still to build. The single-repository Grooming page already has these move rules. This story brings them to All Projects.

## Assumptions

- An issue can move only between sprints of its own project, because each project has its own sprints.
- A collapsed section takes a drop on its header and stays collapsed.
- Sections start expanded on every visit, as the landed code does. Raiden does not remember which ones were collapsed.

## Out of Scope

- Moving an issue from one project to another.
- Changing an issue's sprint in All Projects from the keyboard or from the issue sheet.
- Creating or editing sprints, milestones and sprint goals from All Projects.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #433 | none |
| #434 | none |
| #435 | #433 |
