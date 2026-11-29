---
title: "Close Record: Parent-aware backlog drag and drop"
epic: "#143"
feature: "Live Backlog"
date: 2026-11-29
nexus_version: 1.24.1
analyze: ran 2026-11-29 @ e52eccb8cce5246bd5ccce5daf16095b4e6b0e57
record: "#147"
record_hash: bb93a4f72c138052326b73568f894052756653f09e7d4e12dd7b7d0ae1e38e6a
range:
  - repo: sameera/raiden
    pr: 155
    base: 43972e3a2785ae177a12e5b79a229a5c7b826831
    head: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6
story_ranges:
  - story: "#144"
    ranges:
      - { repo: sameera/raiden, pr: 155, base: 43972e3a2785ae177a12e5b79a229a5c7b826831, head: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6 }
  - story: "#145"
    ranges:
      - { repo: sameera/raiden, pr: 155, base: 43972e3a2785ae177a12e5b79a229a5c7b826831, head: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6 }
  - story: "#146"
    ranges:
      - { repo: sameera/raiden, pr: 155, base: 43972e3a2785ae177a12e5b79a229a5c7b826831, head: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6 }
landed_check:
  - story: "#144"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 155, result: unchanged }
  - story: "#145"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 155, result: unchanged }
  - story: "#146"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 155, result: unchanged }
---

# Close Record: Parent-aware backlog drag and drop

## Key Decisions

- **D1 — A parent drop is decided by the dropped issue's subtree (#147).** A drop is a parent drop when at least one returned issue sits below the dropped issue at any depth. Otherwise it is a leaf drop. The subtree is followed through parents the query did not return, so a returned grandchild under a closed epic moves with its initiative. A child with children of its own, whose parent is in another band, makes a parent drop of its own subtree, and its parent and siblings stay where they are. Neither the filter box nor the band filters limit the subtree. Each issue is moved at most once per drop, because the page uses the hierarchy it already draws, with parent loops cut. **Why:** This matches the epic's assumption that children are sub-issues at every depth the query returned. It also matches what the lead sees, because the page already draws those issues indented under the dropped issue. A filter changes what is shown, not which issues belong to a parent. **Refuted alternative:** Stop at a parent the query did not return. That is simpler to explain, but it leaves behind issues the page draws under the dropped issue, which breaks #144's "every issue below it, at every depth".
- **D2 — A subtree move sends one save per issue, through the existing one-issue save (#147).** The backend does not change. The page sends one save per issue whose band changed. **Why:** Every per-issue behaviour already exists and is tested: the role check, the check that the issue belongs to this repository, the check that the target sprint exists, rollback, and the newest target waiting behind a save in flight. #144's failure case asks for per-child failure, which one save per issue gives directly. An M epic does not need a new backend endpoint. **Refuted alternative:** One batched save for the whole subtree. It would read GitHub and the repository's records once instead of N times. It lost because it needs a new endpoint with its own per-issue failure reporting, and the store write would still not be one transaction across issues. The gain is a few seconds of background saving on large initiatives.
- **D3 — Saves run at most four at a time, in drop order, and every save of a drop is sent (#147).** The page sends at most four saves at once. The dropped issue goes first, and the rest follow in block order. Each save is fixed to the repository and target of the drop. A save is sent even if the lead switches repository or the backlog reloads before its turn. As today, a result that comes back after such a change is not shown. **Why:** A 100-issue drop sent all at once risks GitHub's limit on concurrent requests from one user, and some children would fail for no real reason. Sending every waiting save carries out what the lead asked for. Dropping the waiting saves after a page change would leave a parent half moved, with no message about it. **Refuted alternative:** Send every save at once with no limit. Small drops would save faster, but large drops would fail more often.
- **D4 — When a save fails, only that issue is rolled back (#147).** An issue whose save fails goes back to its last saved band. Every other issue of the drop keeps its move. This holds for the dropped parent too: if its save fails and its children's saves succeed, the parent goes back and the children stay. **Why:** #144's failure case asks for exactly this, and per-issue rollback already exists. **Refuted alternative:** All or nothing, where one failed save rolls the whole subtree back. That keeps a hierarchy together. It lost because undoing the saves that worked takes more saves, which can fail too, so it cannot be made reliable without a transaction. It also contradicts #144's failure case.
- **D5 — One drop notice names every unsaved issue of that drop (#147).** Failures from the same drop add up in one status message. The message names each issue that was not saved, grouped by cause, for example "The moves of #12 and #15 were not saved. That sprint no longer exists." A later move that fails replaces the notice, as today. **Why:** Today the notice holds only the last failure. With several failures in one drop, the later ones would replace the earlier ones, and #144's failure case would hold only for the last child. **Refuted alternative:** none
- **D6 — The block lands at the top of the target band, or directly under its anchor (#147).** The dropped issue comes first. Every other issue of the block follows in hierarchy order, so each child sits directly under its parent, indented. With no anchor, the block goes at the top of the target band. With an anchor, the block goes directly under the anchor row: as its first rows for a drop or Alt+Shift+Down, and as its last rows for Alt+Shift+Up. A leaf drop is a one-issue block under the same rule. The lead's sibling order within the block, which lives in page memory only, is reset to hierarchy order. **Why:** Placing every block at the top, as today, draws a child indented at the top of the band, away from a parent that shows further down. That breaks #145's "the row sits under its parent path there" and misleads the lead. Hierarchy order is the only order that keeps every child under its parent when its issues came from several bands. **Refuted alternative:** Always place at the top, as the epic assumes. That is simpler, but it breaks #145's third criterion whenever the parent already shows in the target band.
- **D7 — Issues already in the target band join the block without a save (#147).** A subtree issue already in the target band is not saved, but it takes its place in the block. A drop changes nothing only when every subtree issue is already in the target band. So dropping a parent on its own band pulls in its children from other bands. **Why:** Today a drop on the issue's own band does nothing. For a parent, that rule would break #144's third criterion whenever the parent already sits in the target band. **Refuted alternative:** none
- **D8 — The "Issues with no sprint" band takes drops under the same rules (#147).** A parent dropped on the "Issues with no sprint" band takes its subtree there. Each changed issue saves the existing no-sprint mark, which overrides a GitHub sprint, as it does today for one issue. **Why:** This is the epic's assumption, and the no-sprint save already exists. **Refuted alternative:** none
- **D9 — The keyboard band move follows the same parent rule (#147).** Alt+Shift+Up and Alt+Shift+Down on a parent move its subtree under D1 and D3 to D7. On a leaf they move the leaf alone. **Why:** Alt+Shift is the keyboard alternative to dragging. If only dragging carried children, keyboard users would get a weaker feature, and the same move could split a hierarchy that a drag keeps together. The lead confirmed this scope at the clarification gate. **Refuted alternative:** Keep the keyboard move to one row, since the epic says "drop". That keeps the epic smaller, but it gives keyboard users a different result from dragging, and matching dragging is the reason the keyboard move exists.
- **D10 — Every path entry that names an issue in another band is muted (#147).** Each detached entry is drawn in the muted text color, at its normal weight, without the "Not in the backlog query" label. Outside entries keep their current muted look, lighter weight and label, so the two kinds stay apart. Because the path line lists only ancestors outside the band, this mutes every entry that names a returned issue. A parent in the same band shows as a row in the normal text color, above its indented child. **Why:** Every ancestor on the path line sits somewhere other than this band. Muting only the immediate parent would make a grandparent in another band look as if it were here, and a grandparent on the line is never here. **Refuted alternative:** Mute only the immediate parent's entry. That matches a literal reading of #146, but it gives the grandparent and higher entries the wrong signal.
- **D11 — A detached entry names, for screen readers, the band its issue sits in (#147).** Each detached entry carries hidden text such as "In Sprint 12" or "In Issues with no sprint". The same text shows as a hover tip, the way outside entries do today. **Why:** The page's existing rule for outside entries is that color is never the only signal. A detached entry marked by color alone would break that rule. Naming the band also tells the lead where the parent is, not only that it is elsewhere. The lead chose the band's name over generic text at the clarification gate. **Refuted alternative:** Color only, as #146 is written. It is simpler, but it breaks the page's "color is not the only signal" rule for screen-reader users.
- **D12 — The status line shows how many moves of a drop are still saving (#147).** While any save of a drop is pending, the status line shows "Saving N moves…", with N the number still pending. The line clears when every save of the drop has returned, or gives way to the drop notice when a save failed. **Why:** A large drop keeps saving for a few seconds after it shows, and a reload in that time loses the saves not yet sent with no message. The lead chose this status line at the clarification gate as the way to cover that. **Refuted alternative:** none
- **One save limiter per page component, outliving the move book** (a decision stub the verdict on sameera/raiden#155 confirmed). **Why:** G8 caps four in flight even when an old drop's saves still send after a repo switch (G9) **Refuted alternative:** A limiter per book, which could run eight at once across a switch
- **A side-sheet drop lands at the top of the band or under its anchor; the insertion mark no longer picks the position** (a decision stub the verdict on sameera/raiden#155 confirmed). **Why:** G13 allows only those two placements **Refuted alternative:** Keeping story #138's marked insertion when no anchor shows
- **libs/app/vitest.config.ts sets testTimeout: 15000** (a decision stub the verdict on sameera/raiden#155 confirmed). **Why:** A pre-existing 1,000-issue test exceeds 5s when Nx runs the Go suite in parallel **Refuted alternative:** Running Nx tasks serially

## Deviation Rationale

none

## Guarantee Evidence

- G1 — judged
- G2 — judged
- G3 — judged
- G4 — judged
- G5 — judged
- G6 — judged
- G7 — judged
- G8 — judged
- G9 — judged
- G22 — judged
- G10 — judged
- G11 — judged
- G12 — judged
- G13 — judged
- G14 — judged
- G15 — judged
- G16 — judged
- G17 — judged
- G21 — judged
- G18 — judged
- G19 — judged
- G20 — judged
- G23 — judged
- G24 — judged
- G25 — judged
- G26 — judged
- G27 — judged
- G28 — judged
- G29 — judged
- G30 — judged
- G31 — judged

## Waived Stories

none

## Deferred Scope

none
