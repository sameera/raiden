---
title: Timeline Sprint Axis
aliases: [sprint axis, sprint column, anchor sprint, today line, milestone block run, sprint window]
touches: [roadmap-timeline, milestone-sprint-placement]
last_updated_by: "#311"
status: active
verification: verified
---

# Timeline Sprint Axis

The Timeline's axis has one equal-width column per sprint, in start-date order, with a line at today. A milestone's block spans a run of neighbouring columns whose sprints sit under it.

## How It Works

The axis shows up to three sprints before the anchor sprint, the anchor sprint, and up to five after it. The anchor is the current sprint, else the first sprint that starts after today, else the last sprint.

The today line sits inside the current sprint's column at today's share of its days. With no current sprint, it sits at the left edge of the first column after today, or at the right end.

When a milestone's sprints are apart, it has one block for each run of neighbouring columns, and each block shows the same title, status, due date and total sprint count. A run ends at a column whose sprint belongs elsewhere, and at a column whose sprint is hidden under a delivered milestone. "No milestone" is drawn the same way. The milestone has one due-date flag, and shading for elapsed and overdue time stays inside each block.

## Key Invariants

1. Exactly the current sprint's column and block are marked as now. Nothing is marked when no sprint contains today.
2. Every sprint block sits directly under the title of its own milestone, or under "No milestone".
3. Shading never leaves its block.

## Integration Points

- [roadmap-timeline](roadmap-timeline.md) — the page draws this axis from its one sync and adds the goals, objectives and the list below the axis.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the placement rule decides which milestone, or "No milestone", each column's sprint sits under.

## Decision Log

### 2026-12-14 — #311 — split from roadmap-timeline
The Timeline page passed the 400-word cap once a milestone's sprints could be apart. The axis can be read alone, so its columns, window, block runs and today line moved here unchanged except for the block runs. Today a block spans a milestone's first column to its last. With sprints apart, that would cover another milestone's sprints and put them under the wrong title, so the axis draws one block per run. Refuted alternative: one row per milestone, with marks in its columns. Each milestone would show once. It lost because the lane grows with every milestone, and a reader must trace a column up through several rows to find a sprint's milestone.
