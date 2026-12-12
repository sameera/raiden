---
title: Timeline Narrow List
aliases: [narrow-window list, timeline list, narrow timeline, timeline breakpoint, small screen timeline]
touches: [roadmap-timeline, milestone-sprint-placement, timeline-milestone-status]
last_updated_by: "#264"
status: active
verification: verified
---

# Timeline Narrow List

In a window narrower than 760 pixels, the Timeline shows a list in place of the axis. The list is built from the same loaded answer and the same sprint range as the axis. It shows open milestones only and has no "Show delivered milestones" switch.

## How It Works

The breakpoint is the window's width, the same 760 pixels at which the expanded sidebar overlays the page. Crossing it in either direction swaps the list and the axis without a reload and without a new load.

The list shows every open milestone with a due date, in due-date order. Each shows its title, status, description, due date, and its sprints from the axis's sprint range in order. After them come the sprints in that range that sit under no milestone, under "No milestone". Last come the milestones without a due date, with the note to set a due date in GitHub.

Each sprint shows its name, dates, goal and every objective in rank order, or "No objectives set". The current sprint is highlighted, and an overdue milestone is marked as overdue.

## Key Invariants

1. Crossing 760 pixels never starts a load and never changes which milestones' and sprints' data the page holds.
2. The list and the axis use the same sprint range and the same placement.
3. The list shows no closed milestone.
4. A sprint in the list shows every objective, with no "more" count.

## Integration Points

- [roadmap-timeline](roadmap-timeline.md) — the list replaces the Timeline's axis in a narrow window and reads the same loaded answer and sprint range.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the list groups each sprint under the milestone the placement rule gives it, or under "No milestone".
- [timeline-milestone-status](timeline-milestone-status.md) — each milestone in the list shows its status, and an overdue one is marked.

## Decision Log

### 2026-12-11 — #264 — Below 760 pixels of window width a list replaces the axis
The story names the window width, and the sidebar's breakpoint is the same window-based 760 pixels. The list uses the axis's sprint range, so crossing the breakpoint never changes what data is shown. The "No milestone" group is there because the sprints after the last due date would otherwise be missing in a narrow window. Trade-off: a narrow-window reader cannot see delivered milestones. Refuted alternative: a container-width breakpoint, like Grooming's band stacking. It lost because the story names the window, and the sidebar overlays the page below the same window width.
