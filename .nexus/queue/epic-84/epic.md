---
feature: "Grooming Tab"
feature_issue: "#10"
feature_path: docs/features/grooming-tab
epic: "The lead creates and edits sprints in Grooming when GitHub has none"
slug: raiden-made-sprints
created: 2026-11-28
type: enhancement
complexity: M
complexity_drivers: [first Raiden write of its own sprint records, create and edit on one record kind, the Create a sprint story is M]
concepts: []
link: "#84"
record: "#125"
record_state: closed
---

# Epic: The lead creates and edits sprints in Grooming when GitHub has none

## Description

Grooming shows the backlog as sprint bands under milestone headers. Today every sprint comes from GitHub. A repository with no linked project that supplies sprints has no sprints, so Grooming shows no bands at all.

This epic lets the lead fill that gap from Grooming. In a repository with no linked project that supplies sprints, the lead creates sprints and edits them. Raiden keeps these sprints as its own records. Nothing is written to GitHub.

Milestones made in Raiden, and the rule that synced sprints and milestones stay read-only in Raiden, are deferred to a separate stub.

## Success Metrics

- In a repository with no linked project, a lead goes from an empty Grooming page to one sprint band without leaving Grooming.
- A sprint the lead creates is still shown after a reload and to every other lead of the same repository.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Create a sprint when the repository has no linked project; Edit a sprint made in Raiden

## User Stories

### Story #122: Create a sprint when the repository has no linked project

- **story_type:** user
- **size:** M

**As a** lead, **I want** to create a sprint in Grooming when my repository has no linked project, **so that** I can plan the backlog into sprints that GitHub does not give me.

#### Acceptance Criteria

- [ ] **Given** the repository has no linked project that supplies sprints and the lead has the maintain or admin role, **when** the lead opens Grooming, **then** Grooming offers a New sprint control.
- [ ] **Given** the lead enters a name, a start date and an end date, **when** they save, **then** a band for the new sprint appears in date order, under the milestone that places it.
- [ ] **Given** the lead created a sprint, **when** they reload Grooming or another lead opens Grooming for the same repository, **then** the sprint is shown.
- [ ] **Given** the name is empty or the end date is before the start date, **when** the lead saves, **then** no sprint is created and the form names the field to fix.
- [ ] **Given** the repository has a linked project that supplies sprints, **when** the lead opens Grooming, **then** Grooming offers no New sprint control.

### Story #123: Edit a sprint made in Raiden

- **story_type:** user
- **size:** S

**As a** lead, **I want** to change the name and dates of a sprint I made in Raiden, **so that** I can fix a mistake or follow a change of plan.

#### Acceptance Criteria

- [ ] **Given** a sprint made in Raiden, **when** the lead changes its name or dates and saves, **then** its band shows the new values and moves to its new place in date order.
- [ ] **Given** the lead saved an edit, **when** they reload Grooming, **then** the sprint shows the edited values.
- [ ] **Given** the sprint has a goal and issues, **when** the lead edits its name or dates, **then** the goal and the issues stay with the sprint.
- [ ] **Given** the edit leaves the name empty or puts the end date before the start date, **when** the lead saves, **then** the sprint keeps its previous values and the form names the field to fix.

## Assumptions

- A repository counts as having no linked project when the sync finds no linked project that supplies sprints, the same rule that leaves Grooming with no bands today.
- Once GitHub gains a linked project or a milestone, the sprints and milestones made in Raiden stay and stay editable, and Grooming stops offering the New control for that kind.
- A signed-in lead whose GitHub role on the repository is maintain or admin may create and edit its sprints in Raiden, the same rule as sprint goals and sprint moves.
- A new sprint starts with no issues, and issues join it through the moves of epic #83.

## Out of Scope

- Writing any sprint or milestone to GitHub.
- Deleting a sprint or a milestone made in Raiden.
- Moving issues into a sprint, which epic #83 delivered.
- Turning a sprint made in Raiden into a GitHub iteration when a project is linked later.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #122 | none |
| #123 | #122 |
