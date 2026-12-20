---
title: Issue Reference Display
aliases: [issue reference, short reference, foreign issue reference, issue from another repository, repository name after title, cross-repository reference]
touches: [live-backlog-rows, live-backlog-crumbs, issue-sheet-child-issues, grooming-issue-sheet, grooming-github-links, issue-sheet-relations, issue-dependency-tree, issue-sheet-back-trail, grooming-issue-lookup]
last_updated_by: "#312"
status: active
verification: verified
---

# Issue Reference Display

In Raiden's issue lists, a reference to an issue in the current repository shows "#" and its number. A reference to an issue in another repository shows "↗" and its number, and names its repository after the title. Screen readers and tooltips still get the full owner, repository and number.

## How It Works

Every list view shows a reference by one shared rule. The list views are the backlog rows, the side sheet rows, the parent crumbs, and the Issue View sheet's child list, parent reference, dependency tree nodes and their blocker names, and Back trail. For an issue in another repository, the number column shows "↗" and the number, so the column stays short and aligned. The repository name follows the title in muted text. The owner is left out when it matches the current repository's owner. With no current repository, the full owner and name show. When the row is narrow, the title truncates, and the repository name never does.

Hovering the repository name shows the full owner and name. A link to an issue in another repository uses the full reference and the title as its screen-reader name. The screen-reader name of a crumb group also uses the full reference. In a compact crumb trail, earlier steps hide the repository name, as they already hide their titles. The Issue View sheet header shows its issue by the same rule.

## Key Invariants

1. A reference to an issue in the current repository shows "#" and its number, and no repository name.
2. A reference to an issue in another repository shows "↗" and its number, and its repository name after the title.
3. A link to an issue in another repository has the full owner, repository, number and title as its screen-reader name.
4. The repository name never truncates while its title can.
5. ~~The Issue View sheet header shows the full owner, repository and number of an issue in another repository.~~ The Issue View sheet header shows the short reference and the repository name, and its link has the full reference and title as its screen-reader name.

## Integration Points

- [live-backlog-rows](live-backlog-rows.md) — each backlog row and side sheet row shows its issue's reference by this rule.
- [live-backlog-crumbs](live-backlog-crumbs.md) — each crumb entry shows its parent's reference by this rule, and a compact trail hides the repository name on earlier steps.
- [issue-sheet-child-issues](issue-sheet-child-issues.md) — each child row shows its child's reference by this rule.
- [grooming-issue-sheet](grooming-issue-sheet.md) — the sheet header shows its reference by this rule, and its link's screen-reader name keeps the full reference.
- [grooming-github-links](grooming-github-links.md) — the issue link wraps the reference and its repository name, and a link to another repository carries the full reference as its name.
- [issue-sheet-relations](issue-sheet-relations.md) — the shown issue's parent shows its reference by this rule.
- [issue-dependency-tree](issue-dependency-tree.md) — each tree node and each named blocker shows its reference by this rule.
- [issue-sheet-back-trail](issue-sheet-back-trail.md) — the issue beside Back shows its reference by this rule.
- [grooming-issue-lookup](grooming-issue-lookup.md) — a found row shows its reference by this rule, with a closed mark when the issue is closed.

## Decision Log

### 2026-12-07 — #248 — Short references for issues in other repositories
An issue in another repository showed its full owner, repository and number in the number column. That crowded the row, and the column lost its alignment. The number column now shows a marked short number, and the repository name moves after the title, without the owner when the owner matches. The title truncates before the repository name, because the repository name is what tells the reader the issue sits elsewhere. The full reference stays in the screen-reader name, the tooltip, the crumb group name and the sheet header, so the short form changes only what the eye sees. Without the full screen-reader name, a screen reader would read the arrow glyph and lose the owner. A compact crumb trail hides the repository name on earlier steps, because the trail has no room for it there. The sheet header keeps the full reference, because it shows one issue and has nothing to align with. One shared rule decides every list view, so all views show a reference the same way. Refuted alternative: none.

### 2026-12-12 — #296 — The rule covers the parent, the dependency tree and Back
The Issue View sheet now names a parent, dependencies and the issue Back returns to. They use the shared rule, so a lead can see that a blocker lives in another repository. The repository name never truncates, so it takes width from the title in a narrow tree node. Invariant 5 is struck and rewritten. A small change made after #248, outside any epic, gave the sheet header the short reference and made its title a link to GitHub, and this page had not recorded it. Refuted alternative: bare numbers, as the mockup showed. They are shorter, but they hide the repository.

### 2026-12-19 — #312 — Reciprocal link from grooming-issue-lookup
The new grooming-issue-lookup page names this page as a neighbour, so this page names it back.
