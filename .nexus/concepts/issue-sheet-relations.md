---
title: Issue View Sheet Parent and Planning Facts
aliases: [issue parent, top level, planning facts, blocked by fact, relations read, issue dependencies, not visible parent, sprint fact, author fact, assignees]
touches: [issue-sheet-tabs, issue-dependency-tree, grooming-sprint-bands, issue-reference-display, grooming-unlisted-children, issue-history-tab, issue-sheet-strip]
last_updated_by: "#477"
status: active
verification: verified
---

# Issue View Sheet Parent and Planning Facts

The Issue View sheet names the shown issue's parent, and its Planning tab states four facts: Parent, Sprint, Author and Assignees. The sheet never states an absence it does not know. Until an answer is known, it says it is loading, why it failed, or what cannot be shown.

## How It Works

One query asks GitHub for the parent and the dependencies, at the same time as the issue read. Dependencies are GitHub's blocked-by links, not issue numbers in a body. The query lists up to 50 issues on each side, and the sheet says how many more GitHub counts.

GitHub can refuse a parent, or answer none while the issue itself names one. Both read as a parent that is not visible. A refused dependency counts as not shown, and the rest stays.

Sprint shows the sprint whose band holds the issue. An issue of another repository that no sprint holds reads "Not in this repository's sprints", because it may be planned there.

Author is the login of the person who opened the issue, or "ghost" for a deleted account. Assignees shows every assignee's login, or "Unassigned". Both are plain text and come from the issue read.

When the issue cannot be loaded, the facts do not show. If the dependencies were read, a Blocked by line then shows the number of open blockers in red, "None open" in green, or "Nothing", and says how many blockers are not shown.

## Key Invariants

1. The sheet says an issue has no parent only after GitHub has answered that it has none.
2. Blocked by reads "Nothing" only when GitHub's total is zero, and "None open" only when every counted blocker is listed and closed.
3. Sprint reads "Unplanned" only when sprint data has loaded and places an issue of this repository in no sprint.
4. ~~The done count shows only when the list holds every sub-issue GitHub counts. A closed sub-issue is done.~~ Moved to issue-sheet-child-issues.
5. No fact can be edited.
6. The query runs as the signed-in lead, needs no added permission, and sends nothing to Raiden's backend.

## Integration Points

- [issue-sheet-tabs](issue-sheet-tabs.md) — the Planning tab shows the facts and the dependency count.
- [issue-dependency-tree](issue-dependency-tree.md) — the tree draws the dependencies this query returns.
- [grooming-sprint-bands](grooming-sprint-bands.md) — the Sprint fact names the sprint whose band holds the issue.
- [issue-reference-display](issue-reference-display.md) — the parent shows its reference by that rule.
- [grooming-unlisted-children](grooming-unlisted-children.md) — the Sprint fact shows a confirmed move of an issue the backlog did not load at once, before a reload.
- [issue-history-tab](issue-history-tab.md) — the History tab uses the sprint behind the Sprint fact to choose its "No update" days and its chart.
- [issue-sheet-strip](issue-sheet-strip.md) — the strip shows the parent, and its "Blocked" chip comes from the dependencies.

## Decision Log

### 2026-12-12 — #296 — Parent and dependencies come from one query and never claim an unknown absence
Saying an issue is top level or unblocked while the answer is unknown would mislead a lead about its place and readiness. One query returns the parent, the dependencies and each blocker's own blockers, so a failure hides all of them together. An unlisted sub-issue's state is unknown, so a done count over the total could be too low. What GitHub answers for a relation the lead cannot read was not checked with a real account that lacks access. Refuted alternative: a separate request for the parent, each side and each blocker's blockers. Each would fail on its own, but every issue shown would cost three requests plus one per blocker.

### 2026-12-24 — #373 — Reciprocal link from grooming-unlisted-children
The sheet read an unlisted issue's saved sprint from the last sync, so after a parent move it would have shown the old sprint. It now uses the page's confirmed move first. The new grooming-unlisted-children page names this page as a neighbour, so this page names it back.

### 2026-12-25 — #364 — Reciprocal link from issue-history-tab
The History tab takes the issue's sprint from the placement behind the Sprint fact, so the tab and the fact always agree. The new issue-history-tab page names this page as a neighbour, so this page names it back.

### 2027-01-01 — #438 — Reciprocal link from issue-sheet-strip
The strip moved from issue-sheet-tabs to its own page, issue-sheet-strip, which names this page as a neighbour. The strip's half of the issue-sheet-tabs bullet moved to the new one.

### 2027-01-02 — #477 — Author and assignees replace the Sub-issues and Blocked by facts
A lead had to open GitHub to learn who opened an issue or who is assigned to it. The two removed facts repeated the Sub-issues tab and the Dependencies section. The Blocked by line stays only where the issue cannot be loaded. The done count rule moved to issue-sheet-child-issues, and the link to that page is removed. Refuted alternative: none.
