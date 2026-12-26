---
feature: "Active Sprint"
feature_path: docs/features/active-sprint
feature_issue: "#355"
epic: "Active Sprint page lists the work carried over from earlier sprints"
slug: active-sprint-carry-over
created: 2026-12-26
type: enhancement
complexity: M
complexity_drivers: [a second read for ended sprints from both the linked project and Raiden's own sprints, carried and current issues share one set of epic groups, the page gains content when no sprint is current]
concepts: ["active-sprint-page", "grooming-carry-over-band", "grooming-sync", "grooming-sprint-assignments", "grooming-issue-sheet", "active-sprint-groups", "active-sprint-updates"]
link: "#414"
record: "#418"
record_state: closed
---

# Epic: Active Sprint page lists the work carried over from earlier sprints

## Description

The Active Sprint page lists only the issues in the current sprint. An issue that was not finished when its sprint ended drops off the page as soon as the next sprint starts, unless someone moves it. The team may still be working on it, but a lead who reads the page cannot see it.

Grooming already shows this work in its carry-over band: every open issue whose sprint ended before today. This epic brings the same issues to the Active Sprint page. They appear under their epics beside the current sprint's issues, with the same status badges and updates, and each one names the sprint it came from.

The lead then sees all open sprint work on one page, including in the days between two sprints, when the page lists nothing today.

## Success Metrics

- Every issue in Grooming's carry-over band is on the Active Sprint page loaded at the same moment, for the same repository and a person who may see the page.
- A lead can tell every carried issue from a current one, and name its sprint, without leaving the page.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Active Sprint lists open issues from ended sprints; Each carried issue names the sprint it came from; Carried issues show when no sprint is current

## User Stories

### Story #415: Active Sprint lists open issues from ended sprints

**As an** engineering lead, **I want** the Active Sprint page to list open issues whose sprint has ended, **so that** unfinished work stays in view after a new sprint starts.

## Acceptance Criteria

- [ ] AC1: **Given** a current sprint and an open issue that Grooming shows in its carry-over band, **when** the lead opens Active Sprint, **then** the issue is listed exactly once, under its epic, with its status badge, its latest updates and any message that an update is missing or late, as a current issue is
- [ ] AC2: **Given** a closed issue whose sprint ended before today, **when** the lead opens Active Sprint, **then** the issue is not listed
- [ ] AC3: **Given** an epic with issues in both the current sprint and an ended sprint, **when** the lead opens Active Sprint, **then** the epic shows as one group that holds both, with the current sprint's issues first
- [ ] AC4: **Given** sprints from a linked project, sprints made in Raiden, or both, **when** the lead opens Active Sprint, **then** the carried issues are the same ones Grooming shows as carried over
- [ ] AC5: **Given** the carried issues cannot be read, **when** the lead opens Active Sprint, **then** the page shows the cause and Try again, and no partial list

## Notes

A sprint that ends today or later is not carried over. This is Grooming's rule.

### Story #416: Each carried issue names the sprint it came from

**As an** engineering lead, **I want** each carried issue to name its sprint, **so that** I can tell late work from this sprint's work.

## Acceptance Criteria

- [ ] AC1: **Given** a carried issue on the page, **when** the lead reads its row, **then** the row says the issue is carried over and names the sprint it came from
- [ ] AC2: **Given** an epic that is itself carried over, **when** the lead reads its heading, **then** the heading says so and names the sprint
- [ ] AC3: **Given** an issue in the current sprint, **when** the lead reads its row, **then** it has no carried-over mark
- [ ] AC4: **Given** a carried issue, **when** the lead opens it from the page, **then** the issue sheet names the ended sprint, not the current one

### Story #417: Carried issues show when no sprint is current

**As an** engineering lead, **I want** to see carried issues between sprints, **so that** open work does not vanish on days with no current sprint.

## Acceptance Criteria

- [ ] AC1: **Given** no current sprint and at least one carried issue, **when** the lead opens Active Sprint, **then** the page says there is no current sprint, names the next one or says none is planned, and lists the carried issues
- [ ] AC2: **Given** no current sprint and no carried issue, **when** the lead opens Active Sprint, **then** the page shows the message it shows today and no empty list
- [ ] AC3: **Given** a current sprint with no issues and at least one carried issue, **when** the lead opens Active Sprint, **then** the carried issues are listed

## Assumptions

- Carried over means what it means in Grooming: an open issue whose sprint ended before today, however long ago
- A carried issue is asked for updates by the same rules as a current one, so an engineer who is still working on it keeps reporting

## Out of Scope

- Moving a carried issue to another sprint from this page, which still only reads; the lead does that in Grooming
- Open issues that are in no sprint, or in a sprint that has not started
- Closed issues from ended sprints
- Any change to Grooming's own carry-over band

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #415 | none |
| #416 | #415 |
| #417 | #415 |
