---
title: Roadmap Timeline
aliases: [timeline, timeline page, roadmap timeline, sprint axis, milestone lane, sprint lane, today line, off-axis list]
touches: [grooming-sync, raiden-app-shell, raiden-sidebar, sprint-goals, sprint-objectives, milestone-sprint-placement, timeline-milestone-status, timeline-cards, timeline-narrow-list]
last_updated_by: "#264"
status: active
verification: verified
---

# Roadmap Timeline

The Timeline page shows a repository's milestones and sprints on one sprint axis: a milestone lane above, a sprint lane with each sprint's goal and objectives below, and a line at today. The page only reads. It shows no issue, and every change still happens in Grooming or in GitHub.

## How It Works

The page loads through the Grooming sync for the current repository. It keeps no copy of the answer and never uses Grooming's copies. A failed load shows the message Grooming shows for that cause.

The axis has one equal-width column per sprint, in start-date order. It shows up to three sprints before the anchor sprint, the anchor sprint, and up to five after it. The anchor is the current sprint, else the first sprint that starts after today, else the last sprint. The today line sits inside the current sprint's column at today's share of its days. With no current sprint, it sits at the left edge of the first column after today, or at the right end.

A sprint block shows the goal, then the objectives in rank order: at most three with a goal and four without, then a count of the rest. An open dated milestone with no sprint column in view is listed below the axis, beside the milestones without a due date. When no open milestone has a due date, or the repository has no sprints, an empty state with an Open Grooming button replaces the axis.

## Key Invariants

1. Opening the page, Try again, or a repository change sends exactly one sync for the current repository. Apart from opening a milestone's GitHub page, the page sends nothing else to the backend or to GitHub.
2. An answer for a repository other than the current one is never shown.
3. The page writes no goal, objective, sprint, milestone, move or band order. It neither reads nor writes Grooming's saved copy or Grooming's last load.
4. The page shows no issue.
5. Every open milestone with a due date appears exactly once: as a block on the lane, or in the list below the axis with its title, status and due date.
6. Exactly the current sprint's column and block are marked as now. Nothing is marked when no sprint contains today.
7. Goals, objectives, milestone titles and milestone descriptions show as plain text.

## Integration Points

- [grooming-sync](grooming-sync.md) — the page's only data source is one sync per open, which returns the milestones, sprints, goals and objectives it shows.
- [raiden-app-shell](raiden-app-shell.md) — the shell shows the Timeline page for a signed-in person, and the page sends its requests only through the gateway the host supplies.
- [raiden-sidebar](raiden-sidebar.md) — the Timeline item selects this page, and Open Grooming selects the Grooming item without changing the address.
- [sprint-goals](sprint-goals.md) — each sprint block shows its sprint goal as plain text and never edits it.
- [sprint-objectives](sprint-objectives.md) — each sprint block shows its objectives in rank order and never edits them.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the placement rule decides which sprint columns each milestone block spans and which columns sit under "No milestone".
- [timeline-milestone-status](timeline-milestone-status.md) — each milestone on the lane and in the list below the axis shows the status that page defines.
- [timeline-cards](timeline-cards.md) — each milestone block and sprint block opens a card with its full detail on hover or focus.
- [timeline-narrow-list](timeline-narrow-list.md) — in a narrow window a list built from the same loaded answer replaces the axis.

## Decision Log

### 2026-12-11 — #264 — A read-only Timeline on a sprint axis, loaded through the Grooming sync
The page answers which objectives the team delivers and when, so it shows milestones and sprints only. Grooming already tracks issue delivery, and a second place to edit goals or objectives would need its own save queue and role checks. Trade-off: no page yet rolls stories up to epics on a timeline.

The page loads through the Grooming sync each time it opens, because both pages must place the same milestones and sprints, and the sync also returns goals and objectives in the same answer. It uses none of Grooming's copies, which carry Grooming's unsaved edits. Trade-off: each open costs a full load, and the failure messages mention the backlog. Refuted alternative: a read-only backend request that returns the stored records without refreshing them. It lost because the page would show stale GitHub data, such as a changed due date, until someone opened Grooming.

The axis has one column per sprint because Raiden sprints may overlap or leave gaps. Trade-off: column width does not show sprint length. Refuted alternative: a calendar-proportional axis. It lost because overlapping sprints would share horizontal space.

An open dated milestone whose sprints are all out of view is listed below the axis, because the lane draws only milestones with a column in view and an overdue milestone would otherwise vanish. Refuted alternative: promise status only for milestones on the axis. It is cheaper, but it hides overdue milestones.
