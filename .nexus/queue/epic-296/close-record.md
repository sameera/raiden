---
title: "Close Record: Parent and dependency views in the Issue View sheet"
epic: "#296"
feature: "Issue View"
date: 2026-12-12
nexus_version: 1.31.1
analyze: ran 2026-12-12 @ 08a31300fa2f8a4d62e0cb5ff4f70f842f37db1a
record: "#304"
record_hash: e49202845a5855e422118bb69b004808177d60080f7cdb482c6844522b475e88
range:
  - repo: sameera/raiden
    pr: 305
    base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1
    head: 86b2bece3e7b020be805d842b029d31312371245
story_ranges:
  - story: "#297"
    ranges:
      - { repo: sameera/raiden, pr: 305, base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1, head: 86b2bece3e7b020be805d842b029d31312371245 }
  - story: "#298"
    ranges:
      - { repo: sameera/raiden, pr: 305, base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1, head: 86b2bece3e7b020be805d842b029d31312371245 }
  - story: "#299"
    ranges:
      - { repo: sameera/raiden, pr: 305, base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1, head: 86b2bece3e7b020be805d842b029d31312371245 }
  - story: "#300"
    ranges:
      - { repo: sameera/raiden, pr: 305, base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1, head: 86b2bece3e7b020be805d842b029d31312371245 }
  - story: "#301"
    ranges:
      - { repo: sameera/raiden, pr: 305, base: ff3f17b4137ee45c9227d57f059c4963cd2ea3b1, head: 86b2bece3e7b020be805d842b029d31312371245 }
landed_check:
  - story: "#297"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 305, result: unchanged }
  - story: "#298"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 305, result: unchanged }
  - story: "#299"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 305, result: unchanged }
  - story: "#300"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 305, result: unchanged }
  - story: "#301"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 305, result: unchanged }
---

# Close Record: Parent and dependency views in the Issue View sheet

## Key Decisions

- **D1 — Type glyph is the backlog's work-item icon (#304).** The header, sub-issue rows, parent reference, tree nodes and Back show the work-item icon that backlog rows draw. **Why:** #297 asks for the glyph Raiden uses elsewhere for that type. The app draws this icon, which covers seven kinds, and the sheet would otherwise disagree with the row the lead just clicked. **Refuted alternative:** The mockup's design-system shapes with an outlined closed state. They show closed state in the shape, but cover three kinds and match no list in the app.
- **D2 — Strip states what it does not know (#304).** The strip shows once the issue read succeeds. It shows the state chip with today's wording (`Open`, `Closed`, `Closed as not planned`, `Closed as duplicate`), closed in the done colour, then the parent. While the parent is loading, failed or not visible, the strip says so. The state chip leaves the header row. **Why:** `Top level` shown while the parent is unknown misreports the hierarchy, which is the epic's first success metric. Dropping today's closed reason would be a regression. **Refuted alternative:** none
- **D3 — One relations read, apart from the issue and child reads (#304).** The parent and dependencies come from one new query to GitHub, started with the issue read and failing on its own. #297 builds it with the parent; #300 adds the dependencies. A relation that GitHub counts but the sheet cannot list shows as `N more not shown`. **Why:** The one-step chain needs each blocker's blockers, which one query returns at once. The child-issues work already refuted one combined query for body and children, because one failure would blank both. **Refuted alternative:** A separate request for the parent, the blockers, the blocked issues and each blocker's blockers. Each fails on its own, but it costs three requests plus one per blocker for every issue shown, Back included.
- **D4 — Tabs with known counts; sub-issues move to their tab (#304).** Overview, Sub-issues and Planning, with Overview selected on open and Left and Right wrapping. A count shows once known, 0 included. The Sub-issues panel holds `N of M done`, the add-all button and the list, and names why the list failed. **Why:** A missing count and a count of 0 must mean different things. #298 asks for the reason on failure and moves the button. **Refuted alternative:** Hide a count of zero. It is quieter, but a hidden count would mean both none and not known yet.
- **D5 — A Back trail that lives with the shown issue (#304).** A move adds the shown issue to the trail. Back returns to the last one. An outside open or a close empties it. Every move and Back selects Overview, scrolls to the top, focuses the sheet and reads the issue again. The trail survives a layout change. **Why:** #299 asks for it. An outside open is its freshly opened sheet, and one sheet must survive a layout change. **Refuted alternative:** Keep the trail inside the sheet's own view. It is simpler, but the trail is lost when the layout changes.
- **D6 — Related issues are the shared issue link (#304).** The parent, sub-issue rows, tree nodes and blocker names use Raiden's shared issue link and reference rule. A node's own link and its blocker names sit side by side, never nested. **Why:** The mockup's buttons and bare numbers would lose the modified click that every other reference has, and would hide that a blocker lives in another repository. **Refuted alternative:** The mockup's buttons that only stay on the sheet. They cannot send a lead to GitHub by mistake, but break modified click and the context menu.
- **D7 — Planning facts never state an unknown absence (#304).** Parent follows the strip's states. Sprint shows the sprint answer: the sprint's name; `Unplanned` when sprint data has loaded and places an issue of this repository in none; `Not in this repository's sprints` for an issue of another repository that no sprint holds; else loading or not known. Sub-issues shows total and done. Blocked by shows the open count in red, `None open` in green only when GitHub's totals show blockers and none open, and `Nothing` only when the total is zero. **Why:** #300 states this rule for dependencies, and Sprint can be wrong the same way. An issue from another repository may be planned there, so `Unplanned` could be false. **Refuted alternative:** `Unplanned` for every issue no sprint holds. It is one rule for all, but it can state something false about another repository's issue.
- **D8 — A tree drawn row by row, without the glow (#304).** Keep the mockup's construction: each row draws its stretch of trunk and a connector, with arrowheads at the issue that waits. Lines and state words follow G17. A waiting issue's word is muted `Waiting` only while it and the shown issue are both open, else its own state. The shown issue's node has the brand border and ground without the glow. An empty side reads its empty line only when the total is known to be zero. **Why:** The design system allows one glow per view, and the current sprint band glows beside a column sheet. Red means blocked, so a red `Waiting` over a muted line contradicts itself. The lead chose no glow. **Refuted alternative:** The mockup's glow on the shown node. It makes the node stand out more, but puts two glows on screen.
- **D9 — A blocker names only open blockers (#304).** Only an open blocker names what blocks it: its open blockers other than the shown issue, up to three, then a count of the rest. **Why:** A closed issue no longer blocks, so listing it as a blocker misleads. Leaving out the shown issue stops a cycle naming itself. The limit keeps a node readable at the minimum width. **Refuted alternative:** Every blocker of the blocker, open or closed, as the mockup does. It is complete, but shows finished work as blocking.
- **D10 — Build the mockup's heading, summary, legend and list (#304).** The Planning tab has the mockup's `Dependencies` heading, summary line, line legend and closed `Show as a list` disclosure. The summary reads `No dependencies recorded.` only when both totals are known to be zero. **Why:** The lead asked for the design to follow the mockup on #296 and chose all four. **Refuted alternative:** The heading only. The summary repeats the facts, the state words cover the legend and the list repeats the tree, so it is less to build.
- **#298 draws the work-item icon on sub-issue rows, read from the type and labels in the sub-issue list.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** #298's criteria ask for a glyph on each row, and #297, which delivers the other glyphs, is built after it. **Refuted alternative:** Leave the glyph to #297 and ship rows without one.
- **`N of M done` counts closed rows of the list and shows only when the list holds everything GitHub counts; otherwise the panel says `N more not shown`.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** An unlisted sub-issue's state is unknown, so a done count over the total could understate. **Refuted alternative:** GitHub's `sub_issues_summary.completed`, not yet checked against real GitHub (R1).
- **With a failed issue read the sheet shows the parent link alone, with no state chip and no tabs; it shows nothing when no parent came back.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** G9 says a failed issue read never blanks the parent, while Mechanism 6 says a failed read has no strip and no tabs; without the issue read "Top level" and "not visible" cannot be told apart. **Refuted alternative:** Show nothing under the failure message, as Mechanism 6 reads on its own.
- **"Not visible" when GitHub refuses the parent (FORBIDDEN or NOT_FOUND at the parent), or answers no parent while the issue read carries `parent_issue_url`.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** GitHub has answered an unreadable parent with null and no error before, so null alone does not mean top level. **Refuted alternative:** none
- **The trail entry takes the title and type from the sheet's issue read; with no successful read, Back shows the link's title and no type glyph.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** The generic glyph would claim a type that may differ from the backlog row's (G1). **Refuted alternative:** Pass the type through every issue link when it opens the sheet.
- **Only the Back button moves; the reference beside it is plain text, as in the mockup.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** D6 lists the related issues that are links, and Back is not among them. **Refuted alternative:** An issue link there, which would add to the trail instead of popping it.
- **When GitHub counts a blocker it does not list and no open one is known, Blocked by reads `N more not shown` instead of `None open`.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** G13 forbids reading as unblocked while a counted blocker cannot be listed, although D7 allows `None open` from the totals alone. **Refuted alternative:** `None open` whenever GitHub's open count is zero.
- **The fact shows the total with `done count not known` when the list is partial or unread.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** It must agree with the panel head, which counts done only over a full list. **Refuted alternative:** GitHub's `sub_issues_summary.completed`, which could disagree with the head.
- **While the dependencies load or after they fail, the section says so in its summary line and inside the list disclosure, and draws no tree.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** A trunk with empty sides would read as having no blockers (G13). **Refuted alternative:** The trunk with only the shown issue on it.
- **With a failed issue read the sheet shows the Dependencies section under the Blocked by fact; the shown node has the link's title and no type or state.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** G9 says a failed issue read never blanks the dependencies, and the fact alone drops the blocked issues. **Refuted alternative:** The Blocked by fact alone, as #300 left it.
- **A node's state word is outside its link, placed at the top right by CSS.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** A link to another repository is named by the full reference and title (G12), which would hide a state word inside it from screen readers. **Refuted alternative:** The state word inside the link, as in the mockup's button.
- **`Show as a list` also states what blocks each open blocker.** (a decision stub the verdict on sameera/raiden#305 confirmed). **Why:** G22 asks for the same relations as the tree. **Refuted alternative:** Direct relations only, as the mockup's list.

## Deviation Rationale

none

## Guarantee Evidence

- G1 — tested
- G2 — tested
- G3 — tested
- G4 — tested
- G5 — tested
- G6 — tested
- G7 — tested
- G8 — tested
- G16 — tested
- G19 — tested
- G10 — tested
- G11 — tested
- G18 — tested
- G9 — tested
- G12 — tested
- G13 — tested
- G14 — tested
- G15 — tested
- G17 — tested
- G23 — tested
- G20 — tested
- G22 — tested
- G21 — tested
- G24 — tested
- G25 — tested
- G26 — tested
- G27 — tested
- G28 — tested
- G29 — tested
- G30 — tested
- G31 — tested
- G32 — tested
- G33 — tested
- G34 — tested
- G35 — tested

## Waived Stories

none

## Deferred Scope

none
