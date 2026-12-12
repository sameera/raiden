---
title: Timeline Milestone Status
aliases: [milestone status, overdue, in progress, next milestone, planned, delivered, days overdue]
touches: [roadmap-timeline, milestone-sprint-placement, grooming-sprint-progress, timeline-narrow-list]
last_updated_by: "#264"
status: active
verification: verified
---

# Timeline Milestone Status

On the Timeline, each open milestone with a due date shows exactly one status: Overdue, In progress, Next or Planned, checked in that order. A closed milestone that shows reads Delivered, with its close date and how many days before or after its due date that was.

## How It Works

Today is the local calendar date. A due date is read as a UTC calendar date, as Grooming reads it.

The first status that applies wins. A milestone is Overdue, with the number of days, when today is after its due date. Otherwise it is In progress when the current sprint is placed under it. Otherwise it is Next when it is the earliest-due open milestone due on or after today that is not In progress. Every other open milestone is Planned.

A closed milestone shows only while the "Show delivered milestones" switch is on. It reads Delivered with the local day it closed, and says that this was on its due date, or a number of days before or after it.

## Key Invariants

1. Each open dated milestone shows exactly one status.
2. An overdue milestone reads Overdue even when the current sprint is placed under it.
3. At most one milestone reads Next. A milestone with no sprints can be Next, and Next is defined when no sprint is current.
4. A closed milestone never reads Overdue, In progress, Next or Planned.

## Integration Points

- [roadmap-timeline](roadmap-timeline.md) — the Timeline shows this status on each milestone block and on each milestone listed below the axis.
- [milestone-sprint-placement](milestone-sprint-placement.md) — a milestone is In progress when the placement rule puts the current sprint under it.
- [grooming-sprint-progress](grooming-sprint-progress.md) — the current sprint is found by the same rule as in Grooming: the sprint whose dates contain today, the earliest start winning.
- [timeline-narrow-list](timeline-narrow-list.md) — the narrow list shows the same status on each milestone and marks an overdue one.

## Decision Log

### 2026-12-11 — #264 — Milestone status uses a fixed order, and Next is set by due date
The stories list the statuses but not which one wins when two apply, such as an overdue milestone that holds the current sprint, nor what Next means when no sprint is current. A fixed order answers the first question. Defining Next by due date gives exactly one Next in every case, including for a milestone that holds no sprints. Refuted alternative: the design's rule, where Next is the first open milestone whose first sprint comes after the current sprint. It lost because it has no answer when no sprint is current, and it never marks a milestone with no sprints as Next.
