---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Active Sprint page shows what moved"
slug: active-sprint-shows-what-moved
created: 2026-12-24
type: enhancement
complexity: M
complexity_drivers: [a new page in both hosts, the first read of closed sprint issues, the first page that reads saved updates, status worked out from labels and pull requests]
concepts: ["grooming-sprint-progress", "grooming-issue-sheet", "grooming-sprint-bands", "timeline-milestone-status", "raiden-project", "grooming-side-sheet", "raiden-app-shell"]
link: "#363"
record: "#389"
record_state: closed
---

# Epic: Active Sprint page shows what moved

## Description

Raiden gets an Active Sprint page beside Grooming. It lists every issue in the current sprint, open and closed, under the epic each belongs to. Each issue shows the latest update its engineer saved, in the engineer's own words, and a status badge.

Engineers can already save daily updates to Raiden (#362), but no page shows them. A lead who wants to know what moved still asks each person or reads a chat. This page answers that question in one place, for the whole sprint.

The page only reads. Status still changes in GitHub, and updates still come from the engineer's stand-up tool. The day-by-day history of one issue comes later, in the issue sheet (#364). A mockup of the page is attached to the initiative: [Active Sprint with daily updates](https://github.com/sameera/raiden/issues/361/artifacts/1). Its people, updates and dates are sample data.

## Success Metrics

- Every issue in the current sprint, open or closed, is on the page exactly once.
- The words shown for an issue match the latest saved update, character for character.
- A lead can say which sprint issues moved today and which are blocked without leaving the page.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Page lists the current sprint's issues, closed ones included; Rows sit under their epic with the latest update; Status shows as a badge

## User Stories

### Story #384: Page lists the current sprint's issues, closed ones included

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a page that lists every issue in the current sprint, **so that** I can follow the running sprint without leaving Raiden.

#### Acceptance Criteria

- [ ] AC1: **Given** a signed-in lead on any Raiden page, **when** they select Active Sprint, which sits under Grooming in the sidebar, **then** the Active Sprint page opens
- [ ] AC2: **Given** a sprint whose dates include today, **when** the page opens, **then** its title names the sprint and its dates, and the page lists each open and closed issue in that sprint exactly once
- [ ] AC3: **Given** no sprint whose dates include today, **when** the page opens, **then** it says there is no current sprint and names the next sprint and its start date, or says that none is planned
- [ ] AC4: **Given** the sprint's issues could not all be read, **when** the load ends, **then** the page names the cause, offers Try again and shows no partial list
- [ ] AC5: **Given** an issue on the page, **when** the lead clicks it, **then** it opens in the issue sheet, and Ctrl+Click opens its GitHub page

#### Notes

An issue's sprint is the one Grooming shows, so a move made in Grooming changes this page on its next load. Grooming loads only open issues, so reading the closed ones is new. A person who is not signed in sees the same sign-in note as on Grooming. An issue the lead cannot read on GitHub is not a failed read: the page leaves it out and says how many issues GitHub did not show.

### Story #385: Rows sit under their epic with the latest update

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** each issue under its epic with the latest update the engineer saved, **so that** I see what moved without asking anyone.

#### Acceptance Criteria

**Reason for six:** the sixth criterion limits who can read the updates, which is separate from how they are shown.

- [ ] AC1: **Given** a sprint issue with an epic above it, **when** the page lists it, **then** it sits under its nearest epic, even when that epic is not in the sprint, and issues with no epic sit in one last group named "Issues with no epic"
- [ ] AC2: **Given** an issue with saved updates, **when** its row shows, **then** it shows the words of its latest day exactly as saved, with the date and time Raiden saved them (or the saved date when no time was recorded), the engineer's name and a Blocked mark if the engineer reported a block, and one entry for each engineer who saved that day
- [ ] AC3: **Given** an issue whose latest update is marked as no change, **when** its row shows, **then** it says "No change" and also shows the last update that was a change, with the date and time Raiden saved it (or its saved date when no time was recorded), or says that no change has been reported when there is none
- [ ] AC4: **Given** an issue with no saved update, **when** its row shows, **then** it says "No updates yet"; if the updates could not be read, the issues still show and the page says the updates are missing and offers Try again
- [ ] AC5: **Given** an epic group, **when** the lead collapses it, **then** its rows hide and the group shows one update from the latest day among them, a change before a no change, with the issue number, the engineer and the date and time Raiden saved it, or its saved date when no time was recorded
- [ ] AC6: **Given** a person who cannot read the repository on GitHub, **when** they ask Raiden for its updates, **then** Raiden refuses and returns no update text

#### Notes

An epic that is itself in the sprint shows once, as the heading of its own group and never as a row, with its own latest update. An epic that is not in the sprint shows as a heading with no update. When one engineer marks no change and another reports a change on the same day, each entry shows as saved. An epic's children that are not in the sprint are not listed. Inside a group, issues follow the sprint's saved order, then the GitHub project's order or the issue number. Raiden can save updates today but cannot give them back to a page, so this story adds that read.

### Story #386: Status shows as a badge

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** a status badge on every issue and epic, **so that** I can see what is waiting, being built, in review or done.

#### Acceptance Criteria

- [ ] AC1: **Given** the Active Sprint page, **when** it lists an issue or an epic, **then** that issue or epic carries exactly one badge: To do, Needs design, In progress, In review or Done
- [ ] AC2: **Given** a closed issue, **when** its badge shows, **then** the badge says Done
- [ ] AC3: **Given** an open issue that a ready-for-review pull request will close, **when** its badge shows, **then** the badge says In review
- [ ] AC4: **Given** any other open issue, **when** its badge shows, **then** it says In progress if the issue has the in-progress label or a draft pull request will close it, otherwise Needs design if it has the needs-design label, otherwise To do; if pull requests could not be read, each open issue's badge comes from its labels alone, and the page says that In review may be missing and offers Try again

#### Notes

This story is built after #385, which adds the epic headings. Blocked is not a status. It comes from the engineer's update and shows beside the words. Reading pull requests needs one new read-only permission on the team's main GitHub App, so this story also updates the setup guide with the permission and the upgrade steps. Epic groups go in badge order: To do, Needs design, In progress, In review, Done, then by issue number, with the issues that have no epic last.

### Story #392: Active Sprint shows when each update was saved and flags stale issues

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** to see when each update was saved and which issues have gone without one, **so that** I know who to follow up with.

#### Acceptance Criteria

- [ ] AC1: **Given** a saved update, including one marked as no change, **when** its row shows, **then** it shows the date and time Raiden saved it, in the lead's time zone
- [ ] AC2: **Given** an update saved before save times were recorded, **when** its row shows, **then** it shows its saved date and no time
- [ ] AC3: **Given** an open issue whose latest update was saved more than 26 weekday hours ago, **when** its row shows, **then** it says "No updates since" with that save time and shows the update under "Last update"
- [ ] AC4: **Given** a closed issue, **when** its row shows, **then** it never says "No updates since"
- [ ] AC5: **Given** the updates could not be read, **when** the page shows, **then** no row says "No updates since"

#### Notes

- Raiden's server records the time when it receives an update, so the stand-up tool does not change.
- Weekday hours leave out Saturday and Sunday in the lead's time zone. Holidays are not considered.
- The limit is fixed at 26 hours, not a setting. It allows a daily update to arrive up to 2 hours late.
- Any engineer's update counts for the issue. Checking each assignee is out of scope. The heading of an epic in the sprint follows the same rules for the epic's own updates.
- A "No change" update counts as an update. The last change still shows under it, as in #385.
- An issue with no update at all still says "No updates yet".
- For an update with no save time, count from the end of its saved date and show the date only.
- The decision record (#389) needs revising: D10 rejected storing a save time.

## Assumptions

- The current sprint is found as Grooming finds it: its dates include today, and when two sprints overlap, the one that started first is current
- Today is the date on the lead's computer. An update dated one or two days later, from an engineer in a time zone ahead, counts as today's. An update dated further ahead is taken as a wrong date and does not show until its day is within two days
- The page reads its data when it opens and does not update live
- An issue closed as not planned shows Done, like any other closed issue

## Out of Scope

- An issue's day-by-day history, its next step and ETA, and the chart, which belong to the issue sheet (#364)
- Changing an issue's status, sprint or update from this page
- Showing a past or a future sprint
- Active Sprint for All Projects, which shows the prompt to pick one repository, as the other pages do

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #384 | none |
| #385 | #384 |
| #386 | #384, #385 |
| #392 | none |
