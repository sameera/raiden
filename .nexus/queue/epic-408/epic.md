---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Engineers report progress on the epic, not on each story"
slug: epic-level-updates
created: 2026-12-25
type: enhancement
complexity: S
complexity_drivers: [updates read for epics outside the sprint, changed rules for when an issue is flagged as missing an update]
concepts: ["active-sprint-page", "issue-history-tab", "active-sprint-updates", "daily-update-access", "active-sprint-groups", "daily-update-reading", "grooming-sync"]
link: "#408"
record: "#411"
record_state: closed
---

# Epic: Engineers report progress on the epic, not on each story

## Description

The Active Sprint page expects an update on every story. Each story with none says "No updates yet", and each open story with an old one says "No updates since". An engineer who works through several small stories of one epic must write several updates to clear those messages.

Raiden already accepts an update saved on an epic. The page shows it only when the epic itself is in the sprint. Often only the stories are in the sprint, so an update on their epic does not show at all.

This epic makes the epic the place where progress is reported. Every epic heading on the page shows the epic's latest update and says when one is missing. Stories under an epic no longer ask for one. An engineer can still save an update on a story when the detail helps, and the page still shows it.

## Success Metrics

- One update saved on an epic is enough to leave no missing or late update message anywhere in that epic's group.
- Every update saved on an epic with a story in the current sprint shows on the page, whether or not the epic is in the sprint.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Every epic heading shows the epic's latest update; Stories under an epic no longer ask for an update

## User Stories

### Story #409: Every epic heading shows the epic's latest update

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** every epic heading on the Active Sprint page to show the epic's latest update, **so that** an engineer can report once for the whole epic and I still see it.

## Acceptance Criteria

- [ ] AC1: **Given** an epic that is not in the sprint but has a story that is, **when** an engineer has saved an update on the epic, **then** the epic's heading shows it the same way as for an epic in the sprint
- [ ] AC2: **Given** an open epic whose latest update is more than 26 weekday hours old, **when** its heading shows, **then** it says "No updates since" with the save time, whether or not the epic is in the sprint
- [ ] AC3: **Given** an epic with no saved update, **when** its heading shows, **then** it says "No updates yet", whether or not the epic is in the sprint
- [ ] AC4: **Given** an epic in a repository whose updates the lead may not read, **when** its heading shows, **then** it says "Updates are not shown"

## Notes

Today the heading of an epic outside the sprint shows a badge and no update. That was a recorded choice in #363, made so that the page never reports work outside the sprint. This story reverses it. The epic's stories in the sprint still decide which epics are on the page.

### Story #410: Stories under an epic no longer ask for an update

- **story_type:** user
- **size:** S

**As an** engineer, **I want** the page to stop asking for an update on each story under an epic, **so that** one update on the epic is enough.

## Acceptance Criteria

- [ ] AC1: **Given** a story under an epic with no saved update, in a repository whose updates the lead may read, **when** its row shows, **then** the row says nothing about updates
- [ ] AC2: **Given** an open story under an epic whose latest update is old, **when** its row shows, **then** the row shows that update with its save time and does not say "No updates since"
- [ ] AC3: **Given** an issue with no epic above it, **when** its row shows, **then** it still says "No updates yet" or "No updates since" as it does today
- [ ] AC4: **Given** a collapsed epic group, **when** none of its stories has an update, **then** the group shows the epic's own update and says nothing about its stories' updates
- [ ] AC5: **Given** an engineer who reads the published daily updates page, **when** they look up which issue to name, **then** the page says to name the epic, and that naming a story is optional

## Notes

A collapsed group whose stories do have updates still shows one of them under the epic's own update, as it does today. A story whose updates the lead may not read still says "Updates are not shown".

## Assumptions

- Updates on stories stay possible and visible. They become optional, and saved ones are not moved or removed
- Raiden already accepts an update that names an epic, so saving does not change. The team's stand-up tool is kept outside this repository, and any change to which issues it offers is made there

## Out of Scope

- Writing an update from the Active Sprint page, which still only reads
- Showing story updates inside the epic's History tab, which #398 already holds
- Building an epic's update from the updates on its stories

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #409 | none |
| #410 | #409 |
