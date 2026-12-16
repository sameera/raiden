---
feature: "Grooming Tab"
feature_issue: "#10"
feature_path: docs/features/grooming-tab
epic: "Carry-over band for ended sprints and milestones"
slug: carry-over-band
created: 2026-12-15
type: enhancement
complexity: M
complexity_drivers: [four small stories on the existing band view, interacts with the "Hide completed iterations" switch, groups by the existing milestone placement rule]
concepts: []
link: "#324"
record: "#329"
record_state: closed
---

# Epic: Carry-over band for ended sprints and milestones

## Description

Grooming hides completed sprints by default, and a completed sprint hides even when it still holds open issues. An issue the team did not finish in its sprint then drops out of view. The lead plans the next sprint without seeing it.

This epic adds one collapsible band to Grooming for the sprints that have ended while they still hold open issues, grouped by the milestone each sprint belonged to, whether or not that milestone is due or closed. The band shows those open issues whatever the "Hide completed iterations" switch says. The lead can collapse the band when it is in the way and expand it to triage the carried-over work.

## Success Metrics

- Every open issue whose sprint has ended appears in the carry-over band, with "Hide completed iterations" on or off.
- A lead can find a carried-over issue without changing any toolbar switch.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Carry-over band lists open issues from ended sprints; Lead collapses and expands the carry-over band; Carry-over band groups ended sprints under ended milestones; Collapsed band shows how many issues it holds

## User Stories

### Story #325: Carry-over band lists open issues from ended sprints

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** Grooming to show the open issues of every ended sprint in one band, **so that** carried-over work is not missed when I plan.

#### Acceptance Criteria

- [ ] **Given** a sprint that ended before today holds open issues, **when** Grooming loads with "Hide completed iterations" on, **then** a carry-over band shows those issues, under the name of the sprint they came from.
- [ ] **Given** the same sprint, **when** Grooming loads with "Hide completed iterations" off, **then** the carry-over band shows the issues and the sprint has no band of its own, so each issue appears once.
- [ ] **Given** no ended sprint holds an open issue, **when** Grooming loads, **then** no carry-over band shows.
- [ ] **Given** the carry-over band shows, **when** the lead looks at the band view, **then** the band sits before every sprint band.

### Story #326: Lead collapses and expands the carry-over band

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** to collapse the carry-over band, **so that** it does not push the current sprint down while I plan.

#### Acceptance Criteria

- [ ] **Given** the carry-over band is expanded, **when** the lead activates its header, **then** the band collapses to its header and hides its rows.
- [ ] **Given** the carry-over band is collapsed, **when** the lead activates its header, **then** the band expands and shows its rows.
- [ ] **Given** the lead collapsed the band, **when** Grooming loads again in the same browser, **then** the band starts collapsed.
- [ ] **Given** keyboard focus is on the band header, **when** the lead presses Enter or Space, **then** the band toggles and its header reports whether it is expanded.

### Story #327: Carry-over band groups ended sprints under ended milestones

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the carried-over issues grouped by the milestone their sprint belonged to, **so that** I see which release the unfinished work was meant for.

#### Acceptance Criteria

- [ ] **Given** an ended sprint with open issues sits under a milestone whose due date has passed, **when** the carry-over band shows, **then** the sprint's issues appear under that milestone's name inside the band.
- [ ] **Given** an ended sprint sits under a milestone that is not yet due, **when** the carry-over band shows, **then** the sprint's issues appear under that milestone's name inside the band, and the milestone's own header still shows above its sprints that have not ended.
- [ ] **Given** an ended milestone whose sprints hold no open issue, **when** Grooming loads, **then** the band shows no group for it.

### Story #328: Collapsed band shows how many issues it holds

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the collapsed band to show how many open issues it holds, **so that** I know there is carried-over work without expanding it.

#### Acceptance Criteria

- [ ] **Given** the carry-over band is collapsed, **when** the lead looks at its header, **then** the header shows the number of open issues in the band.
- [ ] **Given** the lead moves an issue out of the band to a sprint, **when** the move is saved, **then** the count drops by one.
- [ ] **Given** a text filter is applied, **when** the band is collapsed, **then** the count shows the issues that match the filter.

## Assumptions

- An issue in the carry-over band can be dragged to a sprint band or the side sheet under the existing move rules.
- A sprint has ended when its end date is before today, as "Hide completed iterations" already decides.

## Out of Scope

- Closing or editing a carried-over issue from the band; issue fields are edited in GitHub.
- Moving every carried-over issue to a sprint in one action.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #325 | none |
| #326 | #325 |
| #327 | #325 |
| #328 | #326 |
