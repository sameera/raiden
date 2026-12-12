---
feature: "Roadmap"
feature_issue: "#261"
feature_path: docs/features/roadmap
epic: "Roadmap timeline"
slug: roadmap-timeline
created: 2026-12-11
type: enhancement
complexity: M
complexity_drivers: [new read-only page with a sprint axis, milestone placement shared with Grooming, closed-milestone dates not read today, narrow-window layout]
concepts: ["raiden-sidebar", "sprint-goals", "raiden-app-shell", "grooming-sprint-bands", "grooming-sync", "grooming-sprint-assignments", "raiden-sprints"]
link: "#264"
record: "#278"
record_state: closed
---

# Epic: Roadmap timeline

## Description

The Timeline page in the Roadmap group of the sidebar is a placeholder today. Leads record sprint goals and ranked objectives in Grooming, and they set milestone due dates in GitHub, but nothing shows the two together over time.

This epic builds the Timeline page. It shows milestones and sprint objectives on one sprint axis: a milestone lane above, a sprint lane below, and a line at today. A lead sees which objectives the team delivers in each sprint and which milestone each sprint leads to, and whether each milestone is on time.

The page only reads. It shows milestones and sprints, never issues. Every change still happens in Grooming or in GitHub.

## Success Metrics

- A lead who opens the Timeline page sees the status and due date of every dated open milestone, and the goal and objectives of every sprint in view that is not under a hidden delivered milestone, without opening another page.
- While the "Show delivered milestones" switch is off, the Timeline page places each sprint under the same milestone that Grooming places it under, for every sprint both pages show.
- The Timeline page writes nothing to GitHub and changes none of Raiden's own records; its load runs the same sync as Grooming, which only refreshes Raiden's synced copies of GitHub's milestones and sprints.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Milestone lane with status and due dates; Sprint lane with goals and objectives

## User Stories

### Story #273: Milestone lane with status and due dates

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** the Timeline page to show each milestone on a sprint axis with its status and due date, **so that** I see when each milestone is due and whether it is on time.

#### Acceptance Criteria

- [ ] **Given** a repository with sprints, **when** the lead opens the Timeline page, **then** the page shows one column per sprint with the sprint's name and dates: the three sprints before the current sprint, the current sprint and the five sprints after it, with a line at today's position and a Today button that scrolls the axis to that line.
- [ ] **Given** an open milestone with a due date, **when** the page shows it, **then** it spans the columns of the sprints placed under it, where a sprint goes under the milestone with the earliest due date on or after the sprint's start, as in Grooming, and shows its title, its description and its due date.
- [ ] **Given** an open milestone on the lane, **when** the page shows its status, **then** the status is Overdue with the number of days overdue when today is after its due date, In progress when the current sprint is under it, Next when it is the first milestone after the current sprint, and Planned otherwise.
- [ ] **Given** open milestones without a due date, **when** the page loads, **then** they are listed below the axis with a note to set a due date in GitHub; an open milestone with a due date but no sprint column in view is listed below the axis with its title, status and due date; and when no open milestone has a due date, or the repository has no sprints, the page shows an empty state with an Open Grooming button instead of the axis.
- [ ] **Given** the repository cannot be read (signed out, no access, rate limit, backend unavailable), **when** the page loads, **then** it shows the same message Grooming shows for that cause.

### Story #274: Sprint lane with goals and objectives

- **story_type:** user
- **size:** M

**As a** scrum master, **I want** each sprint on the Timeline to show its sprint goal and its ranked objectives, **so that** the team sees what each sprint delivers toward the next milestone.

#### Acceptance Criteria

- [ ] **Given** a sprint in view, **when** the page shows the sprint lane, **then** the sprint's column shows its name, its sprint goal and its objectives in rank order.
- [ ] **Given** a sprint with more objectives than fit, **when** the page shows it, **then** the block shows at most three objectives when the sprint has a goal and four when it has none, followed by "N more".
- [ ] **Given** a sprint with no goal and no objectives, **when** the page shows it, **then** the block reads "No objectives set".
- [ ] **Given** the current sprint, **when** the page shows it, **then** its block and its column are marked as now.
- [ ] **Given** sprints that start after the last milestone due date, **when** the page shows them, **then** the milestone lane shows a "No milestone" block over their columns.

### Story #275: Milestone and sprint cards

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a card with the full detail of a milestone or a sprint when I point at it or focus it, **so that** I read every objective and the milestone it leads to without leaving the Timeline.

#### Acceptance Criteria

- [ ] **Given** a sprint block, **when** the lead hovers over it or focuses it, **then** a card shows the sprint's name, dates, sprint goal, every objective in rank order, and the milestone it leads to with its due date, or "no milestone".
- [ ] **Given** a milestone block, **when** the lead hovers over it or focuses it, **then** a card shows its description, due date, status, sprint count, and each of its sprints with that sprint's goal or first objective.
- [ ] **Given** an open card, **when** the lead presses Escape, moves the pointer away, moves focus away or scrolls the axis, **then** the card closes.
- [ ] **Given** a milestone block, **when** the lead clicks it, **then** the milestone opens on GitHub.
- [ ] **Given** the Timeline page, **when** the lead presses Tab, **then** focus reaches every milestone block and every sprint block in axis order.

### Story #276: Delivered milestones switch

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** a switch that shows the milestones the team already delivered, **so that** I can review recent deliveries next to what comes next.

#### Acceptance Criteria

- [ ] **Given** closed milestones within the axis, **when** the "Show delivered milestones" switch is off, **then** the closed milestones and the sprint blocks placed under them are hidden, and the sprint columns stay.
- [ ] **Given** the switch is on, **when** the page shows a closed milestone, **then** its status reads Delivered and it shows the date it was closed and how many days before or after its due date that was.
- [ ] **Given** the switch is on, **when** the page places sprints, **then** a closed milestone takes its sprints by the same due-date rule as an open milestone, except a sprint that starts after the day the milestone closed, which goes to the next milestone as in Grooming.

### Story #277: Narrow-window list

- **story_type:** user
- **size:** S

**As a** developer, **I want** the Timeline to become a list when the window is narrow, **so that** I can read the roadmap on a small screen without scrolling sideways.

#### Acceptance Criteria

- [ ] **Given** a window narrower than 760 pixels, **when** the developer opens the Timeline page, **then** the page shows the open dated milestones as a list in due-date order instead of the axis, each with its title, status, description, due date and its sprints from the axis's sprint range in order, followed by the sprints in that range that sit under no milestone, under "No milestone", and the milestones without a due date.
- [ ] **Given** a sprint in the list, **when** the page shows it, **then** it shows the sprint goal and every objective in rank order, or "No objectives set".
- [ ] **Given** the list, **when** it includes the current sprint or an overdue milestone, **then** the current sprint is highlighted and the overdue milestone is marked as overdue.
- [ ] **Given** the list, **when** the window widens past 760 pixels, **then** the axis replaces the list without a reload.

## Assumptions

- The "Show delivered milestones" switch is off each time the page opens.
- The Timeline uses the sprints, milestones, sprint goals and objectives that Grooming already reads for the same repository.

## Out of Scope

- Objective owners; this is stub #265.
- Issues on the Timeline.
- Whether a past objective shows Met or Missed.
- Editing a milestone, a sprint, a goal or an objective from the Timeline.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #273 | none |
| #274 | #273 |
| #275 | #273, #274 |
| #276 | #273, #274 |
| #277 | #273, #274 |
