---
feature: "Release Planning"
feature_issue: "#213"
feature_path: docs/features/release-planning
epic: "Assign sprints to milestones by drag and drop"
slug: assign-sprints-to-milestones
created: 2026-12-14
type: enhancement
complexity: M
complexity_drivers: [new saved sprint assignment, shared placement rule changes on two pages, sprint drag beside the existing issue drag]
concepts: ["roadmap-timeline", "grooming-sync", "raiden-app-shell", "raiden-sidebar", "sprint-goals", "sprint-objectives", "milestone-sprint-placement"]
link: "#311"
record: "#320"
record_state: closed
---

# Epic: Assign sprints to milestones by drag and drop

## Description

Today Raiden decides which milestone a sprint belongs to from dates alone. A sprint goes under the open milestone with the earliest due date on or after the sprint's start. A lead who wants a sprint to count toward a later release, or toward no release, cannot say so. The only way to change the grouping is to change a due date in GitHub or a sprint's dates.

This epic lets a lead drag a sprint into a milestone in Grooming, and drag it out again. The lead's choice then wins over the dates for as long as the milestone is open and has a due date. A sprint that nobody has dragged keeps its date placement, so existing plans look the same on the first day.

GitHub has no link between a milestone and a sprint. Raiden keeps the lead's choice in its own records and writes nothing to GitHub. The Timeline groups sprints by the same choice, so the two pages never disagree about which release a sprint serves.

## Success Metrics

- A lead moves a sprint to another milestone, or to no milestone, without changing any date in GitHub or Raiden.
- After a reload, everyone who opens the repository sees every sprint assigned to an open milestone with a due date where the lead put it.
- For the same data and with delivered milestones hidden, Grooming and the Timeline place every sprint the Timeline shows under the same open milestone, or both place it under "No milestone".

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

The lead drags a sprint into a milestone; The lead drags a sprint out of its milestone; The Timeline shows sprints under their assigned milestones

## User Stories

### Story #313: The lead drags a sprint into a milestone

**As an** engineering lead, **I want** to drag a sprint into a milestone in Grooming, **so that** the plan shows which release the sprint serves, whatever its dates say.

## Acceptance Criteria

- [ ] AC1: **Given** a lead who may edit and an open milestone with a due date, **when** they drag a sprint and drop it on that milestone, **then** the sprint and its issues show under that milestone at once, in date order with its other sprints.
- [ ] AC2: **Given** a sprint assigned to a milestone, **when** anyone with access reloads Grooming, or a due date or the sprint's dates change, **then** the sprint still shows under that milestone while the milestone is open and has a due date.
- [ ] AC3: **Given** a sprint that nobody has dragged, **when** Grooming loads, **then** it shows under the same milestone as before this epic.
- [ ] AC4: **Given** a drop whose save fails, **when** the failure arrives, **then** the sprint returns to its last saved place and a notice says why.
- [ ] AC5: **Given** a person without the maintain or admin role, **when** they open Grooming, **then** no sprint can be dragged, and an assignment they send any other way is refused.

## Notes

Dragging a sprint does not change which issues are in it. Dragging an issue row between sprints works as before, and a milestone still takes no dropped issue.

### Story #314: The lead drags a sprint out of its milestone

**As an** engineering lead, **I want** to drag a sprint out of its milestone, **so that** work that serves no release does not count toward one.

## Acceptance Criteria

- [ ] AC1: **Given** a sprint under a milestone, whether the lead or its dates put it there, **when** the lead drops it on "No milestone", **then** it shows under "No milestone" at once.
- [ ] AC2: **Given** a removed sprint, **when** Grooming reloads or a milestone that fits its dates is added, **then** the sprint stays under "No milestone" until the lead drags it into a milestone.
- [ ] AC3: **Given** every sprint is under a milestone, **when** the lead starts to drag a sprint, **then** a "No milestone" place to drop it is available.

## Notes

A failed save and a person without the role are handled as in the story that drags a sprint into a milestone.

### Story #316: The Timeline shows sprints under their assigned milestones

**As an** engineering lead, **I want** the Timeline to group sprints as I assigned them, **so that** the roadmap I show the team matches the plan in Grooming.

## Acceptance Criteria

- [ ] AC1: **Given** a sprint assigned to an open milestone in Grooming, **when** the Timeline opens, **then** the sprint shows under that milestone, and the milestone's status counts it.
- [ ] AC2: **Given** a sprint removed from its milestone in Grooming, **when** the Timeline opens, **then** the sprint shows under "No milestone".
- [ ] AC3: **Given** a milestone whose sprints are not next to each other in date order, **when** the Timeline opens, **then** every sprint is shown under the title of its own milestone and no other.
- [ ] AC4: **Given** a sprint assigned to a milestone that has since closed, **when** delivered milestones are shown, **then** the sprint shows under that milestone if it started by the day the milestone closed.

## Notes

The Timeline stays read-only. The wide axis and the narrow list both follow the assignment. Today the Timeline relies on a milestone's sprints being adjacent columns. An assignment can break that, which is why this story is sized M.

## Assumptions

- A sprint belongs to at most one milestone.
- A lead may assign a sprint to a milestone that is due before the sprint starts.
- When an assigned milestone is deleted, closes or loses its due date, Grooming goes back to date placement for the sprint. The Timeline does the same, except that a sprint which started by the day its milestone closed stays with that milestone and is hidden while delivered milestones are hidden, as today.
- Assignment works the same for sprints synced from a GitHub project and for sprints made in Raiden.

## Out of Scope

- Dragging sprints on the Timeline.
- Writing the assignment to GitHub, including setting the milestone on a sprint's issues.
- Assigning a sprint to a milestone that has no due date.
- An action that clears the lead's choice and returns a sprint to date placement.
- Changing a sprint's or a milestone's dates by dragging.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #313 | none |
| #314 | #313 |
| #316 | #313, #314 |
