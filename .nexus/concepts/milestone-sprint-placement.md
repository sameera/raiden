---
title: Milestone Sprint Placement
aliases: [placement rule, sprint placement, candidate milestone, no milestone block]
touches: [timeline-delivered-milestones, grooming-milestone-headers, roadmap-timeline, grooming-sync, timeline-milestone-status, timeline-narrow-list, sprint-milestone-choice, grooming-carry-over-band]
last_updated_by: "#324"
status: active
verification: verified
---

# Milestone Sprint Placement

Grooming and the Timeline put each sprint under a milestone by one shared rule. The milestone a lead chose by dragging the sprint comes first, and a sprint the lead removed sits under no milestone. Without a choice that applies, the sprint goes to the milestone with the earliest due date on or after its start. On the Timeline a closed milestone can also take sprints, as timeline-delivered-milestones states.

## How It Works

Sprints sort by start date. A sprint the lead removed sits under no milestone. A sprint the lead placed goes to the chosen milestone while that milestone is a candidate for it, even when the milestone is due before the sprint starts. Every other sprint goes to the candidate milestone with the earliest due date on or after the sprint's start, and a tie goes to the lower milestone number. A choice whose milestone is not a candidate stays saved and applies again when it is. A sprint with no milestone by either route sits under "No milestone".

In Grooming, the candidates are the open milestones with a due date. The due date is read as a UTC calendar date. On the Timeline, closed milestones are candidates too, under timeline-delivered-milestones. Grooming's carry-over band groups ended sprints by the Timeline's candidates, closed milestones included.

The rule runs on each load, and in Grooming again after each change on the page. It does not depend on the Timeline's delivered-milestones switch.

## Key Invariants

1. Both pages use the same rule, so with delivered milestones hidden every sprint block the Timeline shows sits under the same milestone, or under "No milestone", as in Grooming.
2. Each sprint sits under at most one milestone. A milestone's sprints need not be adjacent columns.
3. ~~Grooming places sprints only under open milestones.~~ Grooming's milestone headers place sprints only under open milestones. Its carry-over band may group an ended sprint under a closed milestone.
4. The "No milestone" blocks cover exactly the columns of the sprints in view that this rule places under no milestone: the ones the lead removed, and the ones with no choice that applies and no candidate by date.

## Integration Points

- [grooming-milestone-headers](grooming-milestone-headers.md) — Grooming's headers group sprints by this rule, with open dated milestones as the only candidates.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline draws one block for each group of neighbouring columns whose sprints this rule places under one milestone.
- [grooming-sync](grooming-sync.md) — the sync answer supplies each closed milestone's close moment, which the rule reads as the close day, and every sprint's saved choice.
- [sprint-milestone-choice](sprint-milestone-choice.md) — the rule reads the choices that page saves, and a drag in Grooming runs the rule again at once.
- [timeline-milestone-status](timeline-milestone-status.md) — In progress is decided by which milestone this rule places the current sprint under.
- [timeline-narrow-list](timeline-narrow-list.md) — the narrow list groups its sprints by the same placement as the axis.
- [timeline-delivered-milestones](timeline-delivered-milestones.md) — the Timeline adds closed milestones as candidates and a switch that hides them, under the same rule.
- [grooming-carry-over-band](grooming-carry-over-band.md) — the band groups ended sprints by the Timeline's form of this rule, which counts closed milestones.

## Decision Log

### 2026-12-11 — #264 — One placement rule for both pages; a closed milestone takes only sprints that started by its close date
The Timeline must place each sprint where Grooming places it, and two copies of the rule could drift apart, so both pages run one rule. The sprint blocks under hidden delivered milestones must hide, so closed milestones take sprints even with the switch off. The close-date cutoff stops a milestone delivered early from taking the current and future sprints, which the default switch state would then hide. That is the fault Grooming removed in #226. Trade-off: with the switch on, a sprint that started before an early close shows under the delivered milestone while Grooming shows it under the next open one. Refuted alternative: placement follows the switch, so off means open milestones only. Parity with Grooming would then be exact with nothing hidden. It lost because toggling the switch would move sprints between milestones.

### 2026-12-14 — #311 — The rule reads the lead's saved choice before the dates
A lead must be able to say which release a sprint serves, and the Timeline must still agree with Grooming. So the one rule takes the saved choices as a required input, checks the choice first and falls back to the date rule. Both pages keep calling it. For a choice, the close day is the only date test, because a lead may assign a sprint to a milestone due before the sprint starts, and that milestone may later close. Trade-off: dates no longer explain every place, and nothing on the page marks a sprint as placed by choice. This reverses the #264 reasoning that a sprint's milestone follows from its dates. A milestone's sprints may now be apart, so the "adjacent columns" invariant is gone. Refuted alternative: the backend works out each sprint's milestone and returns it. The rule would then have one home. It lost because a drop must show before any answer, and the backend does not know the viewer's time zone for the close day. Split: the closed-milestone candidate rule and the delivered-milestones switch moved to timeline-delivered-milestones, because this page passed the 400-word cap.

### 2026-12-16 — #324 — Grooming's carry-over band uses the Timeline's candidates
Grooming's carry-over band groups each ended sprint under the milestone the Timeline places it under, closed milestones included. Milestones are often closed once their due date passes, and the open-only rule would put their ended sprints under the next open milestone or under "No milestone", which names the wrong release. Invariant 3 is struck and rewritten, because it now holds only for the milestone headers. The new grooming-carry-over-band page names this page as a neighbour, so this page names it back. Trade-off: the band and the milestone headers use different candidates, which shows only for closed milestones. Refuted alternative: reuse Grooming's open-only rule in the band. It is simpler and keeps one rule on the page, but it puts a closed milestone's sprints under another milestone.
