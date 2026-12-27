---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Issue View's status badge shows when an open issue is blocked"
slug: issue-view-blocked-badge
created: 2026-12-27
type: enhancement
complexity: S
complexity_drivers: [two small stories on one badge, blocker data already loaded by the sheet, no new GitHub read or permission]
concepts: ["issue-dependency-tree", "grooming-issue-sheet", "active-sprint-groups", "issue-sheet-tabs", "issue-sheet-relations", "issue-reference-display", "issue-sheet-child-issues"]
link: "#427"
---

# Epic: Issue View's status badge shows when an open issue is blocked

## Description

The Issue View sheet shows an issue's status in a badge in the strip under its title. An open issue reads "Open" in green there, even when another open issue blocks it. A lead sees the blocker only from the red count on the Planning tab, or by opening that tab.

With this epic, the badge reads "Blocked" in red while the shown issue is open and at least one issue blocking it is open. Clicking the "Blocked" badge opens the sheet's Planning tab, which already lists the blockers and says how many more it cannot list.

This changes a documented rule of the sheet. Today the badge's text always starts with "Open" or "Closed". After this epic it can also read "Blocked".

## Success Metrics

- Every open issue with at least one blocker known to be open shows "Blocked" in red in the Issue View sheet, and no other issue does.
- A lead gets from the "Blocked" badge to the Planning tab, where the blockers show, in one click.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

The status badge reads "Blocked" in red; Clicking the "Blocked" badge opens the Planning tab

## User Stories

### Story #428: The status badge reads "Blocked" in red

**As an** engineering lead, **I want** the status badge to say when an open issue is blocked, **so that** I see it cannot proceed as soon as I open it.

## Acceptance Criteria

- [ ] AC1: **Given** the shown issue is open and at least one issue blocking it is open, **when** the sheet has loaded the issue and its blockers, **then** the status badge reads "Blocked" on a red background, in place of "Open" on green.
- [ ] AC2: **Given** the shown issue is open and it has no blockers, or all its blockers are closed, **when** the sheet has loaded the issue and its blockers, **then** the status badge reads "Open" on a green background, as today.
- [ ] AC3: **Given** the shown issue is closed and an issue blocking it is open, **when** the sheet shows the issue, **then** the status badge shows the closed text and colour it shows today.
- [ ] AC4: **Given** the shown issue is open and its blockers are still loading or could not be loaded, **when** the sheet shows the issue, **then** the status badge reads "Open" on a green background.

## Notes

Exact text change: "Open" becomes "Blocked" in the blocked case. "Open", "Closed", "Closed as not planned" and "Closed as duplicate" keep their wording in every other case.

### Story #429: Clicking the "Blocked" badge opens the Planning tab

**As an** engineering lead, **I want** to click the "Blocked" badge and land on the Planning tab, **so that** I see what blocks the issue without looking for it.

## Acceptance Criteria

- [ ] AC1: **Given** the status badge reads "Blocked" and any tab is selected, **when** the lead clicks the badge, **then** the sheet shows the Planning tab of the same issue.
- [ ] AC2: **Given** the status badge reads "Blocked", **when** the lead moves to it with the keyboard and presses Enter or Space, **then** the sheet shows the Planning tab of the same issue.
- [ ] AC3: **Given** the status badge reads "Open" or a closed text, **when** the lead clicks it, **then** nothing happens, as today.

## Assumptions

- "Red background" means the red badge style Raiden already uses, matching the green "Open" badge in weight.
- An open blocker counts even when the sheet cannot list it, so the badge agrees with the red count on the Planning tab.

## Out of Scope

- The "Open" and "Closed" badges in the sheet's Sub-issues list and in the Planning tab's dependency tree keep their text and colour.
- Backlog rows, Active Sprint cards and Roadmap cards get no blocked badge.
- The badge does not say how many issues block this one, or which.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #428 | none |
| #429 | #428 |
