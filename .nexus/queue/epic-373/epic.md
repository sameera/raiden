---
feature: "Sync"
feature_path: docs/features/sync
feature_issue: "#148"
epic: "Children in step with their parent follow it to another sprint"
slug: child-sprint-follows-parent
created: 2026-12-24
type: enhancement
complexity: M
complexity_drivers: [a changed rule for which children a parent move takes, finding children the backlog did not load at every depth, project adds for children not yet in the project, partial failure across loaded and unloaded children]
concepts: ["grooming-parent-drops", "raiden-project", "grooming-sprint-assignments", "live-backlog-rows", "grooming-sprint-bands", "live-backlog-crumbs", "grooming-side-sheet"]
link: "#373"
record: "#377"
record_state: closed
---

# Epic: Children in step with their parent follow it to another sprint

## Description

When a lead moves a parent issue to another sprint in Grooming, two things go wrong with its children today. This epic fixes both.

First, the move takes too much. Epic #143 shipped the parent drop, which moves every child row in the backlog, including a story the lead had already put in a different sprint. After this epic, a child follows its parent only when it was in step with the parent before the move: it was in the same sprint, or it had no sprint. A story picked into Sprint 4 on its own stays in Sprint 4 when its epic moves to Sprint 5 and later to Sprint 6.

Second, the move misses children that the backlog did not load, and the page does not say so. In a repository with a linked GitHub project, the backlog lists only the project's issues, so an open story that nobody added to the project is missed. In a repository whose backlog comes from its own open issues, which includes every Raiden Project, the backlog stops at 1,000 issues, so an open child past that limit is missed. After this epic, those children follow the same rule as the rest. The one exception is a child in another repository that is not in the linked project. The page names that child as not moved.

## Success Metrics

- After a parent move with no reported failure, every open child in the repository open in Grooming that was in step with its parent has the parent's new sprint.
- Moving a parent to another sprint never changes the sprint of a child that was in a different sprint from its parent.
- Every open child that should have followed and did not is reported to the lead.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

A child in a different sprint stays when its parent moves; Open children missing from the GitHub project follow their parent; Open children past the backlog limit follow their parent

## User Stories

### Story #374: A child in a different sprint stays when its parent moves

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** a parent move to leave alone the children I put in a different sprint, **so that** moving an epic does not undo sprint choices I made story by story.

## Acceptance Criteria

- [ ] AC1: **Given** a parent and an open child in the same sprint, **when** the lead moves the parent to another sprint, **then** the child shows in the new sprint with its parent.
- [ ] AC2: **Given** an epic with no sprint and one story in Sprint 4, **when** the lead moves the epic to Sprint 5 and then to Sprint 6, **then** that story is still in Sprint 4 after each move, and the epic's other stories with no sprint move with the epic both times.
- [ ] AC3: **Given** a parent in a sprint and an open child with no sprint, **when** the lead moves the parent to another sprint, **then** the child takes the new sprint.
- [ ] AC4: **Given** a parent in a sprint, one child in the same sprint and one child in a different sprint, **when** the lead moves the parent to no sprint, **then** the first child has no sprint and the second keeps its own.
- [ ] AC5: **Given** an initiative and one of its epics in different sprints, **when** the lead moves the initiative to another sprint, **then** that epic and every issue below it keep their sprints, including a story with no sprint.

## Notes

This changes what epic #143 shipped, in both GitHub projects and Raiden Projects. A parent drop on another band and a sprint move by keyboard follow the same rule.

### Story #375: Open children missing from the GitHub project follow their parent

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a parent I move to a sprint to bring its open children that are not in the GitHub project yet, **so that** no open story is left out of the sprint I moved its epic to.

## Acceptance Criteria

- [ ] AC1: **Given** a parent with open children in the repository open in Grooming, at any depth and also below a closed issue, that have no sprint, are not in the linked GitHub project, and have no open issue above them that stays behind, **when** the lead moves the parent to a project sprint in Grooming, **then** each of those children is in the project with the parent's sprint, and shows in that sprint's band after a reload.
- [ ] AC2: **Given** a parent with a closed child, **when** the lead moves the parent, **then** the closed child's sprint and project membership do not change.
- [ ] AC3: **Given** a parent with an open child that is not in the project, **when** the lead moves the parent to no sprint, **then** the child is not added to the project.
- [ ] AC4: **Given** a parent move where Raiden cannot set or clear the sprint of one open child that should follow, or a move to a sprint where that child is in another repository and not in the project, **when** the move ends, **then** the page names that child and the reason, and every other moved issue keeps the new sprint.
- [ ] AC5: **Given** Raiden cannot read which children a parent has, **when** the lead moves the parent, **then** the parent and its in-step children in the backlog still move, and the page says that other children may have been left behind.

### Story #376: Open children past the backlog limit follow their parent

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the same rule in a Raiden Project and in any repository with no linked GitHub project, **so that** a large backlog does not leave open children behind.

## Acceptance Criteria

- [ ] AC1: **Given** a Raiden Project, or a repository with no linked GitHub project, with more than 1,000 open issues, and a parent whose open child is past the backlog limit and in step with it, **when** the lead moves the parent to a sprint, **then** the child shows the parent's sprint when the lead opens it in Raiden, also after a reload.
- [ ] AC2: **Given** the same repository and a child past the limit in a different sprint from its parent, **when** the lead moves the parent, **then** the child keeps its own sprint.
- [ ] AC3: **Given** a Raiden Project, **when** a parent move sets the sprint of a child past the limit, **then** nothing is written to GitHub.

## Notes

The second story's rules for depth, closed children, a child that could not be moved and an unreadable child list apply here too. With no linked project, every open child in another repository that should have followed is named as not moved when the parent moves to a sprint.

## Assumptions

- A child with no sprint counts as in step with its parent, whatever sprint the parent is in.
- Below the moved issue, each child is compared with its own nearest open parent, and a child whose parent stayed also stays. For example, a story in Sprint 5 stays when its initiative leaves Sprint 5, if the epic between them has no sprint. An issue that should have moved but could not does not hold back the issues below it.
- Adding a child to the linked project counts as the existing "add a moved issue to the linked project" write, so Raiden gains no new kind of GitHub write.

## Out of Scope

- Sprint changes made in GitHub directly; Raiden does not react to them.
- Changing the sprint of closed children.
- Setting the sprint of a child in another repository that is not in a linked project; the page still names it as not moved.
- Giving a child its parent's sprint when the child is created or linked after the parent was moved.
- Changing the two ways a lead gathers children on purpose: dropping a parent on its own band, and adding all sub-issues from the issue sheet. Both still take children from other sprints.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #374 | none |
| #375 | #374 |
| #376 | #375 |
