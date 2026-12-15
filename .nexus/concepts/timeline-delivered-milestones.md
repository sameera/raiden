---
title: Timeline Delivered Milestones
aliases: [show delivered milestones, delivered switch, delivered milestones, closed milestone candidate, close day]
touches: [milestone-sprint-placement, roadmap-timeline]
last_updated_by: "#311"
status: active
verification: verified
---

# Timeline Delivered Milestones

On the Timeline, a closed milestone also takes sprints, but only those that started by the day it closed. The "Show delivered milestones" switch shows or hides those milestones and their sprint blocks. It never moves a sprint.

## How It Works

On the Timeline, a closed milestone with a due date and a close date is a candidate under the shared placement rule. It takes a sprint that starts on or before the day it closed. A sprint the lead did not place there must also start on or before the due date. A sprint the lead placed there needs only the close-day test. The close day is read as a local calendar date and the due date as a UTC calendar date.

With the switch off, the Timeline hides each closed milestone and the sprint blocks placed under it, and every sprint column stays. With the switch on, those milestones and blocks show. The switch is off each time the Timeline opens.

## Key Invariants

1. A closed milestone takes a sprint only when the sprint starts on or before the day it closed.
2. A closed milestone with no due date or no close date takes no sprint and never shows.
3. Turning the switch on or off moves no sprint to another milestone.
4. The switch state is not stored.

## Integration Points

- [milestone-sprint-placement](milestone-sprint-placement.md) — the closed-milestone candidates and the close-day test belong to the one rule both pages run.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline page holds the switch and hides the blocks of closed milestones.

## Decision Log

### 2026-12-14 — #311 — split from milestone-sprint-placement
The placement page passed the 400-word cap once the lead's saved choice joined the rule. The closed-milestone candidates and the switch can be read alone, so they moved here unchanged except for the one #311 change: a sprint the lead placed under a closed milestone needs only the close-day test. Refuted alternative: none.
