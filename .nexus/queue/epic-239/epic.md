---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Child issues in the Issue View sheet"
slug: issue-view-child-issues
created: 2026-12-06
type: enhancement
complexity: S
complexity_drivers: [one new read of the issue's sub-issues, reuses the existing sheet and issue references]
concepts: ["grooming-issue-sheet", "grooming-side-sheet", "grooming-sprint-bands", "raiden-app-shell"]
link: "#239"
record: "#242"
record_state: closed
---

# Epic: Child issues in the Issue View sheet

## Description

The Issue View sheet shows an issue's title, state and body. It does not show the issue's child issues. A lead who opens an epic in the sheet cannot see its stories without leaving Raiden for GitHub.

This epic adds a child-issues list to the sheet. Each child shows its reference, title and state. A lead can open a child in the same sheet, so the lead can walk down an epic's stories without leaving Grooming.

## Success Metrics

- An issue with sub-issues shows every sub-issue in the sheet, in GitHub's order.
- A lead reaches a child issue's content in one click from its parent's sheet.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

List the child issues in the sheet; Open a child issue from the list

## User Stories

### Story #240: List the child issues in the sheet

- **story_type:** user
- **size:** S

**As a** lead, **I want** the Issue View sheet to list the issue's child issues, **so that** I can see an issue's breakdown without leaving Raiden.

#### Acceptance Criteria

- [ ] **Given** an issue with sub-issues, **when** the lead opens it in the sheet, **then** the sheet lists every sub-issue with its reference, title and open or closed state, in GitHub's order.
- [ ] **Given** an issue with no sub-issues, **when** the lead opens it in the sheet, **then** the sheet shows no child-issues list.
- [ ] **Given** the child issues cannot be read, **when** the sheet is open, **then** the sheet still shows the issue body and says the child issues could not be loaded.
- [ ] **Given** a sub-issue in another repository, **when** it is listed, **then** its reference carries its repository name.

### Story #241: Open a child issue from the list

- **story_type:** user
- **size:** S

**As a** lead, **I want** to open a listed child issue, **so that** I can read a story while planning its epic.

#### Acceptance Criteria

- [ ] **Given** the child-issues list, **when** the lead plainly clicks a child, **then** the sheet shows that child issue.
- [ ] **Given** the child-issues list, **when** the lead Ctrl+Clicks a child, **then** the child's GitHub page opens in a new tab.
- [ ] **Given** a child is shown after a click, **when** the lead closes the sheet, **then** focus returns to the element that first opened the sheet.

## Assumptions

- Child issues are GitHub sub-issues; task-list items in the body are not child issues.
- Only direct children are listed, not grandchildren.

## Out of Scope

- Adding, removing or reordering sub-issues from Raiden.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #240 | none |
| #241 | #240 |
