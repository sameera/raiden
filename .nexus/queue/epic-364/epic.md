---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Issue sheet shows an issue's history"
slug: issue-sheet-shows-history
created: 2026-12-25
type: enhancement
complexity: M
complexity_drivers: [the first read of an issue's whole update history, the first page to show next steps and ETAs, a chart calculated from ETAs that move]
concepts: ["grooming-issue-sheet", "roadmap-timeline", "daily-updates", "raiden-app-shell", "grooming-side-sheet", "grooming-sprint-bands", "issue-sheet-child-issues"]
link: "#364"
record: "#399"
record_state: closed
---

# Epic: Issue sheet shows an issue's history

## Description

The issue sheet gets a History tab. It shows how one issue moved, day by day: what each engineer said, the step they named next, and the date they expected to finish it. A chart shows how much of the current step remained on each day of the sprint.

The Active Sprint page (#363) shows only the latest update on each issue. A lead who sees "blocked" or an old update cannot tell whether the issue moved steadily until then or whether its ETA has slipped several times. Raiden already keeps every daily update with its next step and ETA (#362), but no page shows them.

The tab only reads. Engineers still save updates from their stand-up tool. The mockup attached to the initiative shows the tab and the chart: [Active Sprint with daily updates](https://github.com/sameera/raiden/issues/361/artifacts/1). Its people, updates and dates are sample data.

## Success Metrics

- Every update saved on an issue is in its History tab exactly once, except one dated more than two days ahead, and its words match what the engineer saved, character for character.
- Every point on the chart can be worked out by hand from the ETAs listed in the same tab.
- A lead can say when an issue last moved and whether its ETA slipped without leaving the sheet.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

History tab lists updates by day with the next ETA; Days without progress are clear; Chart shows date against % remaining

## User Stories

### Story #395: History tab lists updates by day with the next ETA

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** to read an issue's updates day by day in the issue sheet, **so that** I know how the issue got to where it is.

#### Acceptance Criteria

- [ ] AC1: **Given** an issue with saved updates, **when** the lead opens its History tab, **then** the updates are listed by day, newest day first, each with the engineer's name, their exact words and any Blocked mark
- [ ] AC2: **Given** an update with a next step, **when** it is listed, **then** it shows that step and its ETA, and the earlier ETA when the engineer moved it
- [ ] AC3: **Given** an open issue with an unfinished step, **when** the tab opens, **then** the top of the tab names the step and its latest ETA, says when that ETA is today or has passed, and gives the first ETA if it moved
- [ ] AC4: **Given** the updates could not be read, **when** the tab opens, **then** it says so and offers Try again, the other tabs still work, and "No updates yet" shows only after a successful read found none
- [ ] AC5: **Given** a person who cannot read the repository on GitHub, **when** they ask Raiden for an issue's history, **then** Raiden refuses and returns no update text, next step or ETA

#### Notes

- The tab is in the issue sheet wherever the sheet opens, on Grooming and on Active Sprint.
- When several engineers saved an update on the same day, each one shows. When several have an unfinished step, the top of the tab names each engineer's step.
- Who can read updates follows the Active Sprint page. #393 may narrow that later on public repositories, and the history should follow it.

### Story #396: Days without progress are clear

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** to see the days on which nothing moved, **so that** a gap in the history is not hidden between two updates.

#### Acceptance Criteria

- [ ] AC1: **Given** a weekday in the current sprint, up to today, with no update on the issue, **when** the History tab shows, **then** that day is listed in its place and says "No update"
- [ ] AC2: **Given** a day on which every update was marked as no change, **when** the tab shows, **then** that day says "No change", so it reads differently from a day with no update
- [ ] AC3: **Given** a closed issue, **when** the tab shows, **then** no day after the day it closed says "No update"

#### Notes

- Saturdays and Sundays are listed only when they have something to show, and never say "No update".
- Before the current sprint, and for an issue in no current sprint, only days with something to show are listed, and none says "No update".
- The tab gives no count of days with or without progress, as the initiative decided.

### Story #397: Chart shows date against % remaining

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a chart of how much of the current step remained on each day, **so that** I can see a slipping ETA without reading every update.

#### Acceptance Criteria

- [ ] AC1: **Given** an issue in the current sprint with at least one ETA, **when** the History tab shows, **then** a chart shows the sprint's weekdays against % remaining, and no line is drawn past today as if it had happened
- [ ] AC2: **Given** an update that names a new step, **when** the chart draws that day, **then** the earlier step ends at 0% and the new step starts at 100%
- [ ] AC3: **Given** an update that keeps or moves the ETA of the same step, **when** the chart draws that day, **then** % remaining is the weekdays left until that ETA divided by the weekdays from the step's first day to that ETA, so a step started Monday and moved on Tuesday to Thursday shows 67%
- [ ] AC4: **Given** a day with no update, only a no-change update that names no new step, or an update of the same step with no weekday left until its ETA, **when** the chart draws that day, **then** the line stays level at its last value, so 0% always means the step is finished
- [ ] AC5: **Given** a day on the chart, **when** the lead points at it or reaches it with the keyboard, **then** the chart names the step, its % remaining and its ETA on that day

#### Notes

- An update that names no next step ends the engineer's earlier step at 0% and starts nothing, unless it is marked no change or Blocked. Then the earlier step carries on.
- A dashed line runs from the last point to the current ETA, and a fainter one to each earlier ETA, as in the mockup.
- An issue with no ETA in the sprint shows no chart, and neither does an epic.
- Weekdays are counted without the starting day. A step whose ETA is its own first day shows 100% that day.

## Assumptions

- Two updates by one engineer are about the same step when their next-step text is the same and the step did not end between them. A reworded step reads as the old step finished and a new one started
- When several engineers have ETAs on one issue, the chart draws one line for each of them
- An update dated more than two days ahead does not show yet, as on the Active Sprint page
- Raiden keeps every update, so the mockup's line about keeping updates for 180 days is left out

## Out of Scope

- A chart for an issue that spans sprints, beyond the current sprint's days
- Deleting old updates (#368)
- Asking the engineer whether the last step is done, which belongs to the stand-up tool
- Adding, editing or deleting an update from the History tab

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #395 | none |
| #396 | #395 |
| #397 | #395 |
