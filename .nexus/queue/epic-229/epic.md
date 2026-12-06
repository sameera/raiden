---
feature: "Issue View"
feature_issue: "#218"
feature_path: docs/features/issue-view
epic: "Issue View sheet as a fourth column and resizable"
slug: issue-sheet-column-resize
created: 2026-12-06
type: enhancement
complexity: M
complexity_drivers: [two layout modes chosen by window width, a drag-resized width that must hold in every layout mode]
concepts: ["grooming-side-sheet", "grooming-sprint-bands", "live-backlog-rows", "grooming-sprint-assignments", "grooming-backlog-view", "grooming-sprint-moves", "grooming-parent-drops"]
link: "#229"
record: "#232"
record_state: closed
---

# Epic: Issue View sheet as a fourth column and resizable

## Description

On Grooming, the Issue View sheet opens over the Unplanned side sheet. On a narrow or normal window that is the right trade, because there is no room for both. On an ultrawide window there is room for the bands, the Unplanned side sheet and the Issue View sheet side by side, but the Issue View sheet still hides the Unplanned side sheet. The lead then has to close the Issue View sheet to see unplanned work again.

This epic makes the Issue View sheet a fourth column on ultrawide windows, so the Unplanned side sheet stays visible beside it. On every window size, the lead can also drag the Issue View sheet's edge to set its width, so a long issue body can get more room and a short one less.

## Success Metrics

- On an ultrawide window, opening an issue leaves the Unplanned side sheet fully visible.
- On every window size, the lead can change the Issue View sheet's width by dragging its edge.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Issue View sheet as a fourth column on ultrawide windows; Drag to resize the Issue View sheet

## User Stories

### Story #230: Issue View sheet as a fourth column on ultrawide windows

- **story_type:** user
- **size:** M

**As a** lead grooming on an ultrawide screen, **I want** the Issue View sheet to open as its own column, **so that** I can read an issue and still see the Unplanned side sheet.

#### Acceptance Criteria

- [ ] **Given** an ultrawide window, **when** the lead opens an issue, **then** the Issue View sheet appears as a fourth column to the right of the Unplanned side sheet, and the bands, the backlog and the Unplanned side sheet all stay visible.
- [ ] **Given** a window narrower than ultrawide, **when** the lead opens an issue, **then** the Issue View sheet covers the Unplanned side sheet as it does today.
- [ ] **Given** an open Issue View column, **when** the lead closes it, **then** the other columns take back the freed width.
- [ ] **Given** an open Issue View sheet, **when** the lead resizes the window across the ultrawide width, **then** the sheet switches between column and overlay without closing or losing its issue.

### Story #231: Drag to resize the Issue View sheet

- **story_type:** user
- **size:** S

**As a** lead, **I want** to drag the Issue View sheet's edge to set its width, **so that** I can give an issue the room it needs.

#### Acceptance Criteria

- [ ] **Given** an open Issue View sheet at any window size, **when** the lead drags its left edge, **then** the sheet's width follows the drag.
- [ ] **Given** a drag, **when** the lead drags past a minimum width or past the room the window has, **then** the width stops at that limit and the sheet stays usable.
- [ ] **Given** the lead set a width, **when** the lead closes and reopens the Issue View sheet, **then** it opens at the width the lead set.
- [ ] **Given** keyboard focus on the sheet's edge handle, **when** the lead presses the arrow keys, **then** the width changes in steps.

## Assumptions

- Ultrawide means a window at or above one width threshold, set in the decision record; a value near 2200 CSS pixels is the expected default.
- On windows below 760 pixels, where the sheet covers the whole window, resizing still applies but is bounded by the window width.

## Out of Scope

- Resizing the Unplanned side sheet or the band columns, which already have their own divider.
- Making the Issue View sheet editable.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #230 | none |
| #231 | none |
