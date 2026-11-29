---
feature: "Grooming Tab"
feature_issue: "#10"
feature_path: docs/features/grooming-tab
epic: "Unplanned Items side sheet"
slug: unplanned-items-side-sheet
created: 2026-11-29
type: enhancement
complexity: M
complexity_drivers: [new page region beside the bands, drop at a position inside a band, independent scrolling of two regions]
concepts: ["grooming-sprint-bands", "live-backlog", "grooming-backlog-view", "grooming-sync", "grooming-github-links", "live-backlog-rows", "sprint-goals"]
link: "#136"
record: "#140"
record_state: closed
---

# Epic: Unplanned Items side sheet

## Description

Today Grooming lists issues with no sprint in a last band, below every sprint band. A lead who wants to plan one of those issues has to scroll to the bottom of the backlog, pick the issue up, and drag it back up to the sprint it belongs in. On a long backlog the source and the target are never on screen together.

This epic moves the issues with no sprint out of the backlog column into a side sheet on the right of the page. The side sheet scrolls on its own, so the lead can keep a sprint band in view while browsing the unplanned issues. The lead drags an issue from the side sheet and drops it at the place in the backlog where it belongs. The drop saves the issue's sprint, as a move between bands does today, and shows the row at the drop point.

The position inside the band is kept in page memory only, like an Alt+Up or Alt+Down reorder, and resets on reload. The sprint is saved.

## Success Metrics

- A lead plans an issue with no sprint into any sprint band with one drag, without scrolling the backlog column to its end.
- Every issue with no sprint appears in the side sheet and in no band.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Show unplanned issues in a right side sheet; Scroll the side sheet independently of the backlog; Drag an unplanned issue into the backlog at a chosen point

## User Stories

### Story #137: Show unplanned issues in a right side sheet

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** the issues with no sprint listed in a side sheet on the right of Grooming, **so that** the backlog column holds only planned work.

#### Acceptance Criteria

- [ ] **Given** a repository with issues that have no sprint, **when** Grooming loads, **then** those issues are listed in a side sheet on the right of the page and no band for issues with no sprint appears below the sprint bands.
- [ ] **Given** an issue whose sprint matches no sprint Raiden knows, **when** Grooming loads, **then** that issue is listed in the side sheet.
- [ ] **Given** a repository where every issue has a sprint, **when** Grooming loads, **then** the side sheet says there are no unplanned issues.
- [ ] **Given** a row in the side sheet, **when** the lead reads it, **then** it shows the same issue title, number, link and parent crumb as a row in a band.
- [ ] **Given** a lead with the maintain or admin role, **when** they drop a band row on the side sheet or press Alt+Shift+Down on a row of the last sprint band, **then** the issue leaves its band, shows in the side sheet and has no sprint after a reload.

### Story #138: Drag an unplanned issue into the backlog at a chosen point

- **story_type:** user
- **size:** M

**As an** engineering lead with the maintain or admin role, **I want** to drag an issue from the side sheet and drop it between two rows of a band, **so that** the issue joins that sprint at the place it belongs.

#### Acceptance Criteria

- [ ] **Given** the lead drags an issue from the side sheet over a band, **when** the pointer is between two rows, **then** the page marks the point where the issue will be inserted.
- [ ] **Given** the lead drops the issue at that point, **when** the drop completes, **then** the issue leaves the side sheet, shows at the marked point in that band, and stays in that band's sprint after a reload.
- [ ] **Given** the drop has been saved, **when** the page is reloaded, **then** the issue's position inside the band resets to the band's default order.
- [ ] **Given** the save of the sprint fails, **when** the failure is reported, **then** the issue returns to the side sheet and the page says the move was not saved.
- [ ] **Given** a person without the maintain or admin role, **when** they view the side sheet, **then** its rows cannot be dragged and a drag moves nothing.
- [ ] **Given** the hide empty iterations filter is on and a sprint that has not ended has no issues, **when** the lead drags an issue from the side sheet, **then** that sprint's band shows and accepts the drop.

### Story #139: Scroll the side sheet independently of the backlog

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the side sheet to scroll on its own, **so that** I can keep a sprint band in view while I browse the unplanned issues.

#### Acceptance Criteria

- [ ] **Given** more unplanned issues than fit in the side sheet, **when** the lead scrolls inside the side sheet, **then** the side sheet scrolls and the backlog column does not move.
- [ ] **Given** a backlog longer than the window, **when** the lead scrolls the backlog column, **then** the side sheet stays in view and keeps its own scroll position.
- [ ] **Given** a drag in progress near the top or bottom edge of the backlog column, **when** the pointer is held there, **then** the backlog column scrolls so the lead can reach a band that is off screen.
- [ ] **Given** a window narrower than 760 pixels, **when** Grooming shows, **then** the side sheet is a drawer along the bottom of the window at 40% of its height, the bands take the full width, and the last band row can be scrolled fully above the drawer.

## Assumptions

- Only a lead with the maintain or admin role can move an issue, as for moves between bands today.
- The drop saves the sprint only; the position inside the band lives in page memory and resets on reload.
- The side sheet lists issues in the same order the no-sprint band used.
- From 760 pixels up, the side sheet is a panel on the right, as tall as the Grooming tab, and the bands stack when the width beside it is under 760 pixels. Below 760 pixels, where the bands already stack, the side sheet is a drawer along the bottom of the window, 40% of the window's height, with its own scroll.

## Out of Scope

- Saving the order of rows inside a band so that it survives a reload.
- Dropping a row dragged between two sprint bands at a chosen point; such a drop still lands at the top of the band.
- Collapsing or resizing the side sheet.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #137 | none |
| #138 | #137 |
| #139 | #137, #138 |
