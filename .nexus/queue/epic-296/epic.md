---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Parent and dependency views in the Issue View sheet"
slug: issue-view-dependency-views
created: 2026-12-12
type: enhancement
complexity: L
complexity_drivers: [five stories with four sized M, new reads of type and parent and dependencies, a dependency tree drawn in CSS with no measured edges, the existing sheet rearranged into tabs]
concepts: ["grooming-issue-sheet", "raiden-host-theme", "issue-sheet-child-issues", "grooming-side-sheet", "grooming-sprint-progress", "grooming-sprint-bands", "issue-reference-display"]
link: "#296"
record: "#304"
record_state: closed
---

# Epic: Parent and dependency views in the Issue View sheet

> ⚠️ **Utilization risk:** assessed L (1–2 weeks). Fills the sprint with no slack for overruns. Watch for scope creep.

## Description

The Issue View sheet shows an issue's title, state, body and sub-issues. It does not say what kind of issue it is, which issue is its parent, what blocks it or what waits on it. A lead has to open GitHub to find that out.

This epic adds a type glyph and the parent to the top of the sheet. It arranges the sheet into three tabs: Overview, Sub-issues and Planning. The Planning tab shows the issue's facts and its dependencies as a tree. A lead can move from any related issue to another on the same sheet and come back.

## Success Metrics

- A lead names an issue's parent and its open blockers from the sheet, without opening GitHub.
- A lead reaches any parent, sub-issue or direct dependency in one click and returns in one click.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

See the issue's type, state and parent; Read the sheet in three tabs; Go back after moving to a related issue; See the issue's planning facts; See dependencies as a tree

## User Stories

### Story #297: See the issue's type, state and parent

**As an** engineering lead, **I want** the top of the sheet to show the issue's type, state and parent, **so that** I know where the issue sits without leaving Raiden.

## Acceptance Criteria

- [ ] **Given** an issue with a type, **when** its sheet shows, **then** the glyph Raiden uses elsewhere for that type appears before the number, and a long title wraps in full
- [ ] **Given** any issue, **when** its sheet shows, **then** a strip above the content starts with `● Open` or `● Closed`
- [ ] **Given** an issue with a parent, **when** the lead clicks the parent shown after the state, **then** the sheet shows the parent issue
- [ ] **Given** an issue with no parent, **when** its sheet shows, **then** the strip reads `Top level · no parent` in subtle text
- [ ] **Given** the parent is still loading, could not be read, or is not visible to the lead, **when** the sheet shows, **then** the strip says so and never reads `Top level · no parent`

## Notes

The lead's mockup, [`issue-view-sheet.html`](https://github.com/sameera/raiden/issues/296/artifacts/1) (attached to #296), is the reference for layout and interaction for every story. It shows finished data only. New styles belong in the design system.

### Story #298: Read the sheet in three tabs

**As an** engineering lead, **I want** the sheet split into Overview, Sub-issues and Planning, **so that** I read one kind of information at a time.

## Acceptance Criteria

- [ ] **Given** an open sheet, **when** the lead picks a tab or presses the left or right arrow on the tabs, **then** only that tab's panel shows and focus follows the arrows
- [ ] **Given** the Overview tab, **when** it shows, **then** it holds the description, or `No description provided.`, with `Open on GitHub` at the foot
- [ ] **Given** an issue with sub-issues, **when** the Sub-issues tab shows, **then** the tab carries their count, each row shows glyph, number, title and state, the panel head reads how many are done, and a row opens that sub-issue on the same sheet
- [ ] **Given** an issue with no sub-issues, **when** the Sub-issues tab shows, **then** it reads `This issue has no sub-issues.`
- [ ] **Given** the sub-issues are still loading or could not be read, **when** the lead views the sheet, **then** the rest of the issue still shows and the Sub-issues tab says it is loading, or why it failed

## Notes

The existing button that adds all sub-issues to this issue's sprint moves to the Sub-issues tab with the list.

### Story #299: Go back after moving to a related issue

**As an** engineering lead, **I want** to go back after following a related issue, **so that** I can explore relations without losing my place.

## Acceptance Criteria

- [ ] **Given** a freshly opened sheet, **when** the lead moves to another issue from inside it, **then** `‹ Back` appears with the issue the lead came from
- [ ] **Given** a trail, **when** the lead picks Back, **then** the sheet returns to that issue, and Back disappears once the trail is empty
- [ ] **Given** any move between issues, **when** the new issue shows, **then** the Overview tab is selected, the panel is at the top and focus is on the sheet

### Story #300: See the issue's planning facts

**As an** engineering lead, **I want** the Planning tab to state the parent, sprint, sub-issues and blockers, **so that** I can tell whether the issue is ready to be worked on.

## Acceptance Criteria

- [ ] **Given** any issue, **when** the Planning tab shows, **then** it lists Parent, Sprint, Sub-issues and Blocked by, none of them editable
- [ ] **Given** the facts, **when** the lead reads Sprint and Sub-issues, **then** Sprint shows the sprint's name, `Unplanned` when Grooming places it in no sprint, `Not in this repository's sprints` when it is an issue of another repository that Grooming does not place, or that the sprint is loading or not known, and Sub-issues shows the total and the number done
- [ ] **Given** the facts, **when** the lead reads Blocked by, **then** it shows the number of open blockers in red, `None open` in green when all are closed, or `Nothing` when there are none
- [ ] **Given** an issue with dependencies, **when** the sheet shows, **then** the Planning tab counts the issues that block it and that it blocks, and the count is red while any blocker is open
- [ ] **Given** the dependencies are still loading or could not be read, **when** the Planning tab shows, **then** it says it is loading or why it failed, and never reads as having no blockers

### Story #301: See dependencies as a tree

**As an** engineering lead, **I want** a tree of what blocks the issue and what it blocks, **so that** I see the order the work must happen in.

## Acceptance Criteria

- [ ] **Given** any issue, with or without dependencies, **when** the Planning tab shows, **then** one trunk reads `Blocked by` above the issue, the issue, and `Blocks` below, with this issue highlighted, and an empty side reads `Nothing blocks it` or `Nothing waits on it`
- [ ] **Given** the tree, **when** it shows, **then** a line joins each related issue to the trunk, red and solid for an open blocker, done purple and dashed for a resolved one, muted and solid for a waiting issue, with arrows pointing at the issue that waits
- [ ] **Given** an open blocker that open issues block, **when** the tree shows, **then** its node names up to three of them, other than this issue, and counts the rest, one step only
- [ ] **Given** a node for another issue, **when** the lead clicks it, **then** that issue opens on the same sheet
- [ ] **Given** the sheet at its minimum width, **when** the tree shows, **then** it reads in full, with no other layout taking its place
- [ ] **Given** the Planning tab, **when** it shows, **then** a `Dependencies` heading and a summary of how many issues block this one, how many are open and how many it blocks sit above the tree, and a line legend and a closed `Show as a list` disclosure repeating the relations sit below it

## Notes

Each row draws its own stretch of line, so nothing is measured and nothing is redrawn on resize. Arrows: the trunk ends on the issue from above, and each connector below ends on its waiting issue.

## Assumptions

- Dependencies are GitHub's blocked-by links; issue numbers written in a body are not dependencies.
- The existing button that adds all sub-issues to this issue's sprint stays. It is the sheet's only write.

## Out of Scope

- Adding or removing dependencies, or changing a parent or a type, from the sheet.
- Following a chain of blockers further than one step in the tree.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #297 | #298 |
| #298 | none |
| #299 | #298 |
| #300 | #297, #298 |
| #301 | #300 |
