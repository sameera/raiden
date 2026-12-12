---
title: Milestone Sprint Placement
aliases: [placement rule, sprint placement, candidate milestone, show delivered milestones, delivered switch, delivered milestones, no milestone block]
touches: [grooming-milestone-headers, roadmap-timeline, grooming-sync, timeline-milestone-status, timeline-narrow-list]
last_updated_by: "#264"
status: active
verification: verified
---

# Milestone Sprint Placement

Grooming and the Timeline put each sprint under a milestone by one shared rule: the milestone with the earliest due date on or after the sprint's start. On the Timeline a closed milestone also takes sprints, but only those that started by the day it closed. The "Show delivered milestones" switch only shows or hides; it never moves a sprint.

## How It Works

Sprints sort by start date. Each sprint goes to the candidate milestone with the earliest due date on or after the sprint's start, and a tie goes to the lower milestone number. A sprint with no such milestone sits under "No milestone".

In Grooming, the candidates are the open milestones with a due date. On the Timeline, a closed milestone with a due date is also a candidate, but only for a sprint that starts on or before the day it closed. The close day is read as a local calendar date and the due date as a UTC calendar date.

The rule runs once per load and does not depend on the switch. With the switch off, the Timeline hides each closed milestone and the sprint blocks placed under it, and every sprint column stays. With the switch on, those milestones and blocks show. The switch is off each time the Timeline opens.

## Key Invariants

1. Both pages use the same rule, so with the switch off every sprint block the Timeline shows sits under the same milestone, or under "No milestone", as in Grooming.
2. A closed milestone takes a sprint only when the sprint starts on or before both its due date and the day it closed. A closed milestone with no due date or no close date takes no sprint and never shows.
3. Each sprint sits under at most one milestone, and each milestone's sprints are adjacent columns.
4. Turning the switch on or off moves no sprint to another milestone.
5. The switch state is not stored.
6. Grooming places sprints only under open milestones.
7. The "No milestone" block covers exactly the columns of the sprints in view that start after every candidate's due date.

## Integration Points

- [grooming-milestone-headers](grooming-milestone-headers.md) — Grooming's headers group sprints by this rule, with open dated milestones as the only candidates.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline's milestone blocks span the columns of the sprints this rule places under them.
- [grooming-sync](grooming-sync.md) — the sync answer supplies each closed milestone's close moment, which the rule reads as the close day.
- [timeline-milestone-status](timeline-milestone-status.md) — In progress is decided by which milestone this rule places the current sprint under.
- [timeline-narrow-list](timeline-narrow-list.md) — the narrow list groups its sprints by the same placement as the axis.

## Decision Log

### 2026-12-11 — #264 — One placement rule for both pages; a closed milestone takes only sprints that started by its close date
The Timeline must place each sprint where Grooming places it, and two copies of the rule could drift apart, so both pages run one rule. The sprint blocks under hidden delivered milestones must hide, so closed milestones take sprints even with the switch off. The close-date cutoff stops a milestone delivered early from taking the current and future sprints, which the default switch state would then hide. That is the fault Grooming removed in #226. Trade-off: with the switch on, a sprint that started before an early close shows under the delivered milestone while Grooming shows it under the next open one. Refuted alternative: placement follows the switch, so off means open milestones only. Parity with Grooming would then be exact with nothing hidden. It lost because toggling the switch would move sprints between milestones.
