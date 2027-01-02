---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Issue View's Planning tab shows the issue's author and assignees"
slug: issue-view-planning-people
created: 2027-01-02
type: enhancement
complexity: S
complexity_drivers: [one story, two facts taken from the issue read the sheet already makes, two existing facts removed]
concepts: ["grooming-issue-sheet", "issue-sheet-child-issues", "issue-sheet-tabs", "issue-dependency-tree", "issue-reference-display", "issue-sheet-back-trail", "issue-sheet-relations"]
link: "#477"
---

# Epic: Issue View's Planning tab shows the issue's author and assignees

## Description

The Planning tab of the Issue View sheet does not say who opened an issue or who is assigned to it. A lead has to open GitHub to find that out.

The tab also repeats two things. The Sub-issues line repeats what the Sub-issues tab shows, and the Blocked by line repeats what the Dependencies section below it shows. This epic replaces those two lines with the issue's author and assignees.

## Success Metrics

- A lead names an issue's author and assignees from the sheet, without opening GitHub.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

See the author and assignees on the Planning tab

## User Stories

### Story #478: See the author and assignees on the Planning tab

**As a** lead, **I want** the Planning tab to show who opened an issue and who is assigned to it, **so that** I know who to ask about it without opening GitHub.

## Acceptance Criteria

- [ ] AC1: **Given** an issue in the Issue View sheet, **when** the lead opens the Planning tab, **then** it shows the login of the issue's author under Author
- [ ] AC2: **Given** an issue with one or more assignees, **when** the lead opens the Planning tab, **then** it shows the login of every assignee under Assignees
- [ ] AC3: **Given** an issue with no assignee, **when** the lead opens the Planning tab, **then** Assignees reads "Unassigned"
- [ ] AC4: **Given** any issue, **when** the lead opens the Planning tab, **then** its lines are Parent, Sprint, Author and Assignees, with no Sub-issues line and no Blocked by line
- [ ] AC5: **Given** the dependencies are loading or could not be loaded, **when** the Planning tab is shown, **then** a screen reader is still told so, as the Blocked by line told it before

## Assumptions

- Author and assignees show as plain GitHub logins, with no avatar and no link
- An author whose account was deleted reads "ghost", as a comment's author does

## Out of Scope

- Changing the author or assignees from the sheet
- The Blocked by line the sheet shows when the issue itself cannot be loaded stays
- Showing the author or assignees anywhere other than the Planning tab

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #478 | none |
