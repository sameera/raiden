---
epic: "Active Sprint opens with a carry-over section"
slug: active-sprint-carry-over-section
created: 2027-01-02
type: enhancement
complexity: S
complexity_drivers: ["the page already reads and marks carried issues, so no new read is needed", "an epic with current and carried issues now shows in two places", "single-repository and All Projects pages must arrange issues the same way"]
concepts: ["active-sprint-page", "all-projects-view", "active-sprint-groups", "active-sprint-carry-over", "grooming-carry-over-band", "all-projects-active-sprint", "active-sprint-updates"]
link: "#472"
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
---

# Epic: Active Sprint opens with a carry-over section

## Description

The Active Sprint page already lists open issues whose sprint has ended. They sit inside the epic groups, after the current sprint's issues, and each one says "Carried over from" and its sprint's name. A lead who wants to see only the late work must look through every group.

This epic puts the carried-over issues in a section of their own at the top of the page, above the current sprint's issues. It applies to the page for one repository and to All Projects. The page lists the same issues as it does today. Only where they show changes.

This reverses a choice made in #414. That epic refused a separate section above the groups, because it splits one epic into two places and repeats its updates. The split is now accepted: an epic with both current and carried issues has a heading in each place. Its updates still show only once.

## Success Metrics

- On every Active Sprint page and in every project's section, all carried-over issues show above the current sprint's issues.
- The page lists the same issues as it did before this change, each exactly once. Only an epic's or initiative's heading can show again.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Carried-over issues show in their own section at the top of Active Sprint; Each project's section under All Projects starts with its carried-over issues

## User Stories

### Story #473: Carried-over issues show in their own section at the top of Active Sprint

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the issues carried over from ended sprints in one section at the top of the page, **so that** I see late work first, without looking through every epic.

#### Acceptance Criteria

- [ ] AC1: **Given** one repository with a current sprint and carried-over issues, **when** the lead opens Active Sprint, **then** a section headed as carried over shows above the current sprint's issues and holds every carried-over issue and no other issue, apart from the headings above them
- [ ] AC2: **Given** carried-over issues from several ended sprints, **when** the lead reads the section, **then** each issue shows once on the page, under its epic's heading, names the sprint it came from, and issues from the latest ended sprint come first under each epic
- [ ] AC3: **Given** an epic with both current and carried-over issues, **when** the lead opens Active Sprint, **then** the epic's heading shows in both places, and its updates and any missing or late message show only above its current issues, while an epic with carried-over issues only shows them in the section
- [ ] AC4: **Given** no carried-over issue, **when** the lead opens Active Sprint, **then** the page shows no carry-over section and no empty heading
- [ ] AC5: **Given** carried-over issues and no current sprint, **when** the lead opens Active Sprint, **then** the page says there is no current sprint and shows the section below that message

#### Notes

An epic whose own sprint has ended counts as a carried-over issue. It shows in the section as a heading, even with no stories below it there. An epic that is itself in the current sprint shows as a heading among the current issues, even when all its stories are carried over.

A heading can show in both places, and that does not count as listing the issue twice. When it does, the epic's updates and any missing or late message show with the heading among the current issues. When the heading shows only in the section, they show there.

### Story #474: Each project's section under All Projects starts with its carried-over issues

- **story_type:** user
- **size:** S

**As an** engineering lead with several projects, **I want** each project's section to start with its carried-over issues, **so that** I see which projects have late work.

#### Acceptance Criteria

- [ ] AC1: **Given** All Projects is chosen and a project has carried-over issues, **when** the lead opens Active Sprint, **then** that project's section shows a carry-over section above its current sprint's issues
- [ ] AC2: **Given** a project with no carried-over issue, **when** the lead reads its section, **then** it shows no carry-over section and no empty heading
- [ ] AC3: **Given** a project, **when** the lead compares its section with the project's own Active Sprint page loaded at the same moment, **then** both show the same carried-over issues, in the same order and under the same epics

## Assumptions

- Carried over keeps its present meaning: an open issue whose sprint ended before today, however long ago
- Status badges, update rules, the issue sheet and the notes about hidden issues work as they do today
- If the carried-over issues cannot be read, the page still shows one cause, Try again and no issues

## Out of Scope

- Moving a carried-over issue to another sprint from this page, which the lead does in Grooming
- Any change to Grooming's own carry-over band
- Collapsing the whole carry-over section; its epic groups still collapse one by one

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #473 | none |
| #474 | #473 |
