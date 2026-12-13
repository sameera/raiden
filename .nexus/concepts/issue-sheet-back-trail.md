---
title: Issue View Sheet Back Trail
aliases: [back trail, back button, back control, return to issue, issue trail, move between issues]
touches: [grooming-issue-sheet, issue-sheet-tabs, issue-sheet-child-issues, issue-reference-display]
last_updated_by: "#296"
status: active
verification: verified
---

# Issue View Sheet Back Trail

A lead can follow a parent, sub-issue or dependency on the Issue View sheet and come back. The sheet keeps a trail of the issues the lead came from, and Back returns to the last one.

## How It Works

Every related issue on the sheet is an ordinary issue link. A plain click moves the sheet to that issue and adds the issue left behind to the trail. A modified click goes to GitHub and adds nothing.

Back shows under the header, with the issue it returns to beside it. Only the button moves. The reference beside it is plain text, because a link there would add to the trail. Back reads the issue from GitHub again.

The issue beside Back shows the title and type the sheet read. When the sheet could not read that issue, Back shows the title from the link and no type glyph.

An open from outside the sheet, or closing it, empties the trail.

## Key Invariants

1. Back shows exactly while the trail holds an issue, also when the issue moved to could not be read.
2. After a move or Back, Overview is selected, the panel is at the top and focus is on the sheet.
3. A layout change keeps the trail.
4. Back keeps the page element that first opened the sheet, so closing returns focus there.

## Integration Points

- [grooming-issue-sheet](grooming-issue-sheet.md) — the trail lives with the open sheet, so a change between column and overlay keeps it.
- [issue-sheet-tabs](issue-sheet-tabs.md) — a move or Back selects the Overview tab.
- [issue-sheet-child-issues](issue-sheet-child-issues.md) — a plain click on a child adds its parent to the trail, and Back returns to the parent.
- [issue-reference-display](issue-reference-display.md) — the issue beside Back shows its reference by that rule.

## Decision Log

### 2026-12-12 — #296 — The sheet keeps a Back trail
A lead who followed a related issue had no way back except to find the first issue again. This reverses #239, which left out a back stack because no story asked for one. Story #299 now asks for it. An open from outside starts a new trail, because it is a freshly opened sheet. The trail is held where the open sheet is held, because a layout change rebuilds the sheet's contents. Refuted alternative: keep the trail inside the sheet's own view. It is simpler, but a layout change would lose it.
