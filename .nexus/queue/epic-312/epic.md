---
feature: "Global Search"
feature_issue: "#310"
feature_path: docs/features/global-search
epic: "Find any issue by its number from the backlog search box"
slug: find-issue-by-number
created: 2026-12-14
type: enhancement
complexity: M
complexity_drivers: [a found issue shows as a row although the backlog load did not return it, closed issues and ended sprints show in Grooming for the first time, lookup failures need their own messages]
concepts: ["grooming-side-sheet", "live-backlog", "grooming-sprint-bands", "live-backlog-rows", "grooming-backlog-view", "grooming-sprint-assignments", "grooming-sprint-moves"]
link: "#312"
record: "#333"
record_state: closed
---

# Epic: Find any issue by its number from the backlog search box

## Description

Today the search box in Grooming looks only at the issues Raiden has already loaded, and Raiden loads only open issues. A lead who types the number of a closed issue, or of an issue outside the linked project, sees nothing. The lead has to open GitHub to learn what the issue is and which sprint it was in.

With this epic, typing an issue number finds that issue even when Raiden has not loaded it. Raiden reads the issue from GitHub and shows it where it belongs: in the band of its sprint, or in the Unplanned Items side sheet when it has no sprint or its sprint is one Grooming does not know. The row shows the issue's type and whether it is open or closed.

This changes a rule the backlog follows today. Until now, only issues the backlog load returned could appear as rows. A found issue becomes the one exception, and only while its number is in the search box.

## Success Metrics

- Every issue of the current repository that the lead can read on GitHub shows in Grooming when the lead types its number, whether it is open or closed.
- Every lookup that finds no issue tells the lead why, and the loaded backlog keeps working.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Find an issue in the current repository by its number; Show the type and state of a found issue; Explain a lookup that fails

## User Stories

### Story #315: Find an issue in the current repository by its number

**As an** engineering lead, **I want** to type an issue number and see that issue in Grooming even when it is not loaded, **so that** I can see where it was planned without opening GitHub.

## Acceptance Criteria

- [ ] AC1: **Given** no loaded issue of the current repository has the typed number, **when** the lead types that number in the search box, **then** Raiden fetches the issue from GitHub and shows it as a row, whether it is open or closed.
- [ ] AC2: **Given** a loaded issue of the current repository has exactly the typed number, **when** the lead types it, **then** the loaded row shows and nothing is fetched.
- [ ] AC3: **Given** the found issue is in a sprint that Grooming knows, **when** it shows, **then** its row is in that sprint's band. When it has no sprint, or a sprint Grooming does not know, its row is in the Unplanned Items side sheet.
- [ ] AC4: **Given** the found issue's sprint band is hidden because the sprint has ended or is empty, **when** the issue shows, **then** that band shows too, and it hides again when the search is cleared.
- [ ] AC5: **Given** the typed number is also part of other loaded issues' numbers, **when** the found issue shows, **then** those loaded matches still show beside it.

## Notes

The fetch depends on the exact number. Typing 12 with #112 loaded shows #112 and still fetches #12.

### Story #317: Show the type and state of a found issue

**As an** engineering lead, **I want** a found issue to show its type and whether it is closed, **so that** I do not mistake finished work for open work.

## Acceptance Criteria

- [ ] AC1: **Given** a found issue that is open, **when** its row shows, **then** it has the same type icon and color as a loaded issue of that type.
- [ ] AC2: **Given** a found issue that is closed, **when** its row shows, **then** its icon still tells its type, and its color and icon mark it as closed. An open issue's row does not carry that mark.
- [ ] AC3: **Given** a found issue that is closed, **when** a screen reader reads its row, **then** the row says the issue is closed.

### Story #318: Explain a lookup that fails

**As an** engineering lead, **I want** Raiden to say why it could not show an issue, **so that** I know whether to correct the number or try again.

## Acceptance Criteria

- [ ] AC1: **Given** the typed number belongs to no issue the lead can read, **when** the lookup ends, **then** Grooming says that the issue was not found or that the lead cannot read it.
- [ ] AC2: **Given** GitHub cannot be reached or refuses the request, **when** the lookup ends, **then** Grooming names the cause and offers Try again.
- [ ] AC3: **Given** a lookup has failed, **when** the message shows, **then** the loaded backlog and any loaded matches stay usable.
- [ ] AC4: **Given** a lookup is still running, **when** the lead changes or clears the text, **then** the answer for the earlier text never shows.

## Assumptions

- The search box is the existing "Filter by title or number" box in Grooming. No new box is added.
- A number with a leading "#" means the same as the bare number, as it does in the box today.
- A found issue shows only while its number is in the search box. It does not join the backlog or its counts.

## Out of Scope

- Moving or reordering a found issue that the backlog did not load.
- Searching GitHub by title or any text other than an issue number.
- Showing pull requests. A pull request's number counts as not found.
- Fetching the child issues of a found issue.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #315 | none |
| #317 | #315 |
| #318 | #315 |
