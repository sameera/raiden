---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Nexus labels in the Issue View sheet"
slug: nexus-labels-in-issue-view
created: 2026-12-19
type: enhancement
complexity: S
complexity_drivers: [one component, label names already in the issue answer]
concepts: ["grooming-issue-sheet", "grooming-side-sheet", "grooming-sprint-bands", "raiden-app-shell", "issue-sheet-child-issues", "issue-reference-display", "issue-sheet-tabs"]
link: "#334"
---

# Epic: Nexus labels in the Issue View sheet

## Description

Nexus marks where an issue stands in the pipeline with three labels: `needs-refinement`, `needs-design` and `in-progress`. The Issue View sheet shows whether an issue is open or closed, but it does not show these labels. A lead who wants to know whether an epic still needs planning or a decision record has to open the issue on GitHub.

This epic shows those labels in the sheet, directly after the status badge. The lead then reads the open or closed state and the pipeline stage in one place.

## Success Metrics

- For every issue that carries a Nexus pipeline label, the lead can read that label in the sheet without opening GitHub.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

See an issue's Nexus labels beside its status badge

## User Stories

### Story #335: See an issue's Nexus labels beside its status badge

**As an** engineering lead, **I want** an issue's Nexus labels shown after its status badge in the Issue View sheet, **so that** I can see its pipeline stage without opening GitHub.

## Acceptance Criteria

- [ ] AC1: **Given** an issue that carries `needs-refinement`, `needs-design` or `in-progress`, **when** its sheet has loaded, **then** each of those labels it carries appears by name directly after the status badge and before the parent.
- [ ] AC2: **Given** an issue that carries other labels, **when** its sheet has loaded, **then** none of those other labels appears after the status badge.
- [ ] AC3: **Given** an issue with none of the three labels, **when** its sheet has loaded, **then** the parent follows the status badge with no placeholder or empty gap between them.
- [ ] AC4: **Given** a sheet at its narrowest width, **when** the issue carries all three labels, **then** every label is readable in full and nothing overlaps the status badge or the parent.

## Assumptions

- "Nexus labels" means the three pipeline labels: `needs-refinement`, `needs-design` and `in-progress`.
- The repository uses the default Nexus names for these labels.
- A closed issue that still carries a pipeline label shows it, because the sheet reports what GitHub holds.

## Out of Scope

- Classification labels such as `epic`, `story` and `decision-record`. The issue's type icon already shows the type.
- Adding, removing or changing labels from Raiden.
- Labels on backlog rows, on the child issue list and in the dependency tree.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #335 | none |
