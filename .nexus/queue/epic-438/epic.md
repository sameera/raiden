---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Issue sheet shows an issue's comments"
slug: issue-sheet-shows-comments
created: 2027-01-01
type: enhancement
complexity: M
complexity_drivers: [a fifth tab with its own read, comment text from many authors shown formatted, comments kept across issues for the session]
concepts: ["grooming-issue-sheet", "issue-sheet-child-issues", "issue-sheet-relations", "issue-reference-display", "issue-sheet-tabs", "grooming-sprint-bands", "issue-sheet-back-trail"]
link: "#438"
record: "#442"
record_state: closed
---

# Epic: Issue sheet shows an issue's comments

## Description

The Issue View sheet gets a Comments tab. It shows the comments on the issue, so a lead can follow the discussion without opening GitHub.

Today the sheet shows an issue's description, sub-issues, planning facts and history, but not its comments. Decisions, questions and review notes often sit in the comments. A lead who needs them has to leave Raiden.

Raiden reads the comments when the lead opens the tab, not when the sheet opens. It keeps the comments of up to 10 issues for the session, so going back to an issue shows its comments at once. When an eleventh issue's comments are read, the ones read first are dropped. The tab only reads.

## Success Metrics

- Every comment on an issue shows exactly once in its Comments tab.
- Opening the sheet without opening the Comments tab reads no comments.
- Opening the Comments tab again for an issue whose comments are kept sends no request to GitHub.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Comments tab shows the issue's comments; Comments already read show again at once; Lead refreshes the comments

## User Stories

### Story #439: Comments tab shows the issue's comments

**As an** engineering lead, **I want** to read an issue's comments in the issue sheet, **so that** I can follow the discussion without opening GitHub.

## Acceptance Criteria

- [ ] AC1: **Given** an open issue sheet, **when** the lead opens the Comments tab, **then** every comment on the issue shows, oldest first, with its author, its date and its formatted text, except that a comment hidden on GitHub shows as AC6 says
- [ ] AC2: **Given** an issue sheet whose Comments tab has not been opened, **when** the lead uses the other tabs, **then** Raiden does not request the comments
- [ ] AC3: **Given** an issue with no comments, **when** the read succeeds, **then** the tab says "No comments yet"
- [ ] AC4: **Given** some or all of the comments cannot be read, **when** the lead opens the tab, **then** the tab shows any comments it read, says that the rest are missing and why, and offers Try again, and the other tabs still work
- [ ] AC5: **Given** a loaded issue, **when** the sheet shows its tabs, **then** the Comments tab shows the number of comments GitHub gives for the issue, and 0 when there are none
- [ ] AC6: **Given** a comment that is hidden on GitHub, **when** the tab shows it, **then** it shows collapsed in its place with its author, its date and the reason, and the lead can open it to read its text

## Notes

The tab works wherever the sheet opens, including the Active Sprint page and All Projects.

### Story #440: Comments already read show again at once

**As an** engineering lead, **I want** comments I already opened to show at once when I return to an issue, **so that** I can move between issues without waiting.

## Acceptance Criteria

- [ ] AC1: **Given** an issue whose comments are kept, **when** the lead returns to it and opens the Comments tab, **then** its comments show with no new request, even if the sheet was closed in between
- [ ] AC2: **Given** the comments of 10 issues are kept, **when** the comments of another issue are read, **then** the issue whose comments were read first is dropped, even if the lead opened it again since
- [ ] AC3: **Given** a read of comments failed, **when** the lead opens the tab for that issue again, **then** Raiden reads the comments that the tab does not already show
- [ ] AC4: **Given** comments are kept, **when** the person signs out or a different person signs in, **then** none of the kept comments show again

### Story #441: Lead refreshes the comments

**As an** engineering lead, **I want** to refresh the comments in the tab, **so that** I see comments added since Raiden read them.

## Acceptance Criteria

- [ ] AC1: **Given** all of an issue's comments show in the tab, **when** the lead chooses Refresh, **then** Raiden reads them again and shows the new answer
- [ ] AC2: **Given** comments show in the tab, **when** a refresh fails, **then** the earlier comments stay and the tab says the refresh failed
- [ ] AC3: **Given** the comments of 10 issues are kept, **when** the lead refreshes one of them, **then** no issue's comments are dropped and the refreshed issue keeps its place in the order
- [ ] AC4: **Given** an image in a comment cannot be loaded, **when** the tab shows that comment, **then** the image's place says so and that Refresh may bring it back, except that an image from an address Raiden does not allow shows its alternative text

## Assumptions

- A thread is all the comments on one issue, because GitHub issue comments have no reply threads. The limit of 10 therefore counts issues, not comments
- The session lasts until the page is reloaded or closed. Comments are not stored in the browser beyond that
- Kept comments can be out of date. A comment added on GitHub after the read does not show until Raiden reads that issue's comments again, so the tab's count can be higher than the comments listed

## Out of Scope

- Adding, editing, deleting or reacting to a comment from Raiden
- GitHub events such as label changes, closes and mentions beside the comments
- New comments that appear in the tab without the lead doing anything

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #439 | none |
| #440 | #439 |
| #441 | #440 |
