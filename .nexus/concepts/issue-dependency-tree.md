---
title: Issue Dependency Tree
aliases: [dependency tree, blockers, blocked by, blocks, waiting issue, show as a list, dependencies section]
touches: [issue-sheet-relations, issue-reference-display]
last_updated_by: "#477"
status: active
verification: verified
---

# Issue Dependency Tree

The Planning tab of the Issue View sheet draws a tree of what blocks the shown issue and what it blocks. A lead reads the order the work must happen in from top to bottom.

## How It Works

One trunk runs from the blockers, through the shown issue, to the issues that wait on it. Arrows point at the issue that waits. Each row draws its own stretch of line. The shown issue is highlighted without a glow.

A state word sits beside each related issue's link, so screen readers hear it. An issue below the trunk reads "Waiting" only while it and the shown issue are both open. Otherwise it reads its own state.

An open blocker names what blocks it, one step only. A blocker's link and the links of the issues it names sit side by side.

A Dependencies heading and a summary line sit above the tree. A line legend and a closed "Show as a list" disclosure sit below it. While the dependencies load or after they fail, the section says so and draws no tree. When the issue has loaded, a screen reader hears the loading message as a status and the failure as an alert. The copy under "Show as a list" is not announced.

## Key Invariants

1. A line is red and solid for an open blocker, done purple and dashed for a resolved one, and muted and solid for a waiting issue.
2. Only an open blocker names its blockers: at most three open issues other than the shown one, then a count of the rest.
3. An empty side says so only when its total is known to be zero. Issues GitHub counts but does not list show as a number not shown.
4. The list states the same relations as the tree.
5. The tree keeps one layout down to the sheet's 360-pixel minimum. Drawing it measures nothing, and a resize redraws nothing.

## Integration Points

- [issue-sheet-relations](issue-sheet-relations.md) — the tree draws the dependencies and totals that page's query returns.
- [issue-reference-display](issue-reference-display.md) — each related issue and each named blocker shows its reference by that rule.

## Decision Log

### 2026-12-12 — #296 — Dependencies show as a tree drawn row by row
A lead could not see from Raiden what must finish before an issue can start. Rows draw their own lines, so the tree needs no measuring at any width. The shown issue has no glow, because the design system allows one glow per view and the current sprint's band already has it. A waiting issue is muted, because red means blocked. A blocker names only open blockers, because a closed issue no longer blocks, and it leaves out the shown issue so a cycle does not name itself. No tree shows before the dependencies are read, because a trunk with empty sides would read as no blockers. Refuted alternative: name every blocker of a blocker, open or closed. It is complete, but it shows finished work as blocking.

### 2027-01-02 — #477 — The summary line announces loading and failure
The removed Blocked by fact was the only announcement of these two states. The summary line now announces them, and the list copy does not, so a screen reader hears the text once. Refuted alternative: a hidden announcement beside the facts, which would repeat the visible summary.
