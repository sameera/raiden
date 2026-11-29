---
feature: "Live Backlog"
feature_issue: "#72"
feature_path: docs/features/live-backlog
epic: "Parent-aware backlog drag and drop"
slug: parent-aware-drag-drop
created: 2026-11-29
type: enhancement
complexity: M
complexity_drivers: [subtree move fans out to one save per issue, partial-failure rollback across several rows, three small stories in one view]
concepts: []
link: "#143"
record: "#147"
record_state: closed
---

# Epic: Parent-aware backlog drag and drop

## Description

On the Grooming page a lead drags a backlog row onto a sprint band to give that issue the sprint. Today only the dragged issue moves. When the lead drops an initiative, its epics and stories stay behind in their old bands, and the lead has to drag each one.

This epic makes a drop follow the hierarchy. Dropping a parent moves the parent and every child under it to the target sprint. Dropping a leaf moves only that leaf. When a child sits in a different band from its parent, the parent path shown above the child is drawn in the muted text color, so the lead sees that the parent lives elsewhere.

## Success Metrics

- Moving an initiative with all its children to a sprint takes one drag.
- Dragging a leaf changes the sprint of exactly one issue.
- A lead can tell, from color alone, which parent paths belong to a parent in another band.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

A dropped parent takes its children along; A dropped leaf moves alone; A detached parent path is muted

## User Stories

### Story #144: A dropped parent takes its children along

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a parent I drop on a sprint to bring its children with it, **so that** I plan a whole initiative or epic in one move.

## Acceptance Criteria

- [ ] **Given** an initiative with children in the backlog, **when** the lead drops the initiative on a sprint band, **then** the initiative and all its children show in that sprint's band.
- [ ] **Given** a parent whose children have children of their own, **when** the lead drops the parent on a sprint band, **then** every issue below it, at every depth, shows in that band.
- [ ] **Given** a parent whose children sit in several different bands, **when** the lead drops the parent on a sprint band, **then** each of those children moves to the target band.
- [ ] **Given** a parent was dropped with its children, **when** the lead reloads the page, **then** the parent and every child still show in the target band.
- [ ] **Given** a parent drop where one child's save fails, **when** the failure returns, **then** that child goes back to its last saved band, the other moved issues stay, and the page names the issue that was not saved.
- [ ] **Given** a parent with children in the backlog, **when** the lead moves it to another band with Alt+Shift+Up or Alt+Shift+Down, **then** the parent and all its children show in that band.

### Story #145: A dropped leaf moves alone

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** a child with no children of its own to move alone when I drop it, **so that** I reschedule one story without disturbing its parent or siblings.

## Acceptance Criteria

- [ ] **Given** a leaf child in a sprint band, **when** the lead drops it on a different band, **then** only that issue moves and is assigned that sprint.
- [ ] **Given** a leaf child was dropped on a different band, **when** the page shows the result, **then** its parent and its siblings stay in the bands they were in.
- [ ] **Given** a leaf child was dropped on a different band, **when** the target band shows it, **then** the row sits under its parent path there.

### Story #146: A detached parent path is muted

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the parent path above a detached child drawn in the muted text color, **so that** I see at a glance that the parent sits in another band.

## Acceptance Criteria

- [ ] **Given** a child whose parent is in a different band, **when** the band shows the child, **then** the parent path line above it is drawn in the muted text color.
- [ ] **Given** a child whose parent is in the same band, **when** the band shows the child, **then** the parent shows as a row above it in the normal text color, and the parent path line names only ancestors in other bands.
- [ ] **Given** a parent the backlog query did not return, **when** its path shows above a child, **then** it keeps its current muted look and its screen-reader label.
- [ ] **Given** a child whose parent is in a different band, **when** a screen reader reads the parent path, **then** it names the band the parent is in.

## Assumptions

- "Children" means the parent's sub-issues, at every depth, that the backlog query returned; an issue the query did not return is not a row and is not moved.
- A moved parent and its children land at the top of the target band, the parent first, each child under its parent in hierarchy order. When the target band already shows an ancestor of the dropped issue, the moved rows land directly under that ancestor instead.
- The "Issues with no sprint" band is a drop target like a sprint band, and a parent dropped there takes its children too.

## Out of Scope

- Writing the sprint to GitHub; Raiden keeps the move in its own store, as it does today.
- Asking the lead to confirm before a parent drop moves its children.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #144 | none |
| #145 | none |
| #146 | none |
