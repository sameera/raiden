---
title: Issue View Sheet Strip
aliases: [issue strip, state chip, blocked badge, type glyph, nexus pipeline labels, pipeline stage]
touches: [issue-sheet-tabs, issue-sheet-relations, live-backlog-rows]
last_updated_by: "#438"
status: active
verification: verified
---

# Issue View Sheet Strip

The strip at the top of the Issue View sheet shows the issue's state, its Nexus pipeline labels and its parent. The type glyph sits beside the title.

## How It Works

The type glyph is the one backlog rows show. It has no closed variant, so the state chip in the strip carries the closed state, with its reason. Clicking "Blocked" opens Planning. The Nexus pipeline labels follow the chip, in pipeline order: needs-refinement, needs-design, then in-progress. Each one the issue carries shows by name, and no other label shows. The parent follows the labels, as issue-sheet-relations describes. An issue with none of the three labels shows no gap where they would be.

## Key Invariants

1. The strip of a loaded issue starts with its state chip. It reads "Blocked" while the issue is open with a blocker known to be open. Otherwise it starts with "Open" or "Closed".

## Integration Points

- [issue-sheet-tabs](issue-sheet-tabs.md) — the strip sits above the tabs, and the "Blocked" chip opens the Planning tab.
- [issue-sheet-relations](issue-sheet-relations.md) — the strip shows the parent, and the "Blocked" chip comes from the dependencies.
- [live-backlog-rows](live-backlog-rows.md) — the sheet shows the same type glyph as the issue's backlog row.

## Decision Log

### 2027-01-01 — #438 — split from issue-sheet-tabs
The Comments tab and the change of person put issue-sheet-tabs over its word cap. The glyph, the state chip and the pipeline labels moved here unchanged, with invariant 1. A task about the chip or the labels loads this page, and a task about the tabs or the sheet's reads loads issue-sheet-tabs. The reasons for the strip stay in the log of issue-sheet-tabs. Refuted alternative: none.
