---
title: "Close Record: Child issues in the Issue View sheet"
epic: "#239"
feature: "Issue View"
date: 2026-12-06
nexus_version: 1.27.3
analyze: ran 2026-12-06 @ ec060234946f3f6709116b5bf8a51746125b0c94
record: "#242"
record_hash: fccb995f3593ed4c7d912f7a8bde2402ce70cc251888dc6bf33051c2bf76845d
range:
  - repo: sameera/raiden
    pr: 243
    base: a74f8de994beb5f972f7620cc3b3da8b30324c21
    head: 7950ec0922b2166893242a071f3da7d8dc13806e
story_ranges:
  - story: "#240"
    ranges:
      - { repo: sameera/raiden, pr: 243, base: a74f8de994beb5f972f7620cc3b3da8b30324c21, head: 7950ec0922b2166893242a071f3da7d8dc13806e }
  - story: "#241"
    ranges:
      - { repo: sameera/raiden, pr: 243, base: a74f8de994beb5f972f7620cc3b3da8b30324c21, head: 7950ec0922b2166893242a071f3da7d8dc13806e }
landed_check:
  - story: "#240"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 243, result: unchanged }
  - story: "#241"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 243, result: unchanged }
---

# Close Record: Child issues in the Issue View sheet

## Key Decisions

- **D1 — A separate child read after the issue read (#242).** List children with GitHub's sub-issues listing, as a separate request after the issue read, and skip it when the sub-issue count is zero. **Why:** The listing returns direct children only, in GitHub's order, through the same gateway and permission the app already uses. Checking the count first means an issue with no sub-issues costs no extra request and never shows a child-list error. **Refuted alternative:** One GraphQL query returning the body and the sub-issues together. It saves a round trip, but it replaces the proven rendered-body read and ties the body to the children, so one failure blanks both, which breaks #240's rule that the body survives a failed child read.
- **D2 — Child rows reuse the shared issue link (#242).** Build each child row from the existing shared issue link and issue-reference format. **Why:** Ctrl+Click, Cmd+Click, middle click and the context menu then behave exactly as on every other issue reference, and the reference format, including the repository name, matches the sheet header. **Refuted alternative:** none
- **D3 — Replace the shown issue, no back stack (#242).** A plain click on a child replaces the shown issue in the same sheet. There is no back control. **Why:** The epic asks to open a child in the same sheet, and the parent stays one click away from its own reference. A back stack adds state and keyboard design no story asks for. **Refuted alternative:** A back control that returns to the parent. It makes walking up cheaper, but it is new scope with its own focus and history rules.
- **D4 — Clicks inside the sheet keep the first opener (#242).** An open request from inside the sheet keeps the first opener. An open request from outside the sheet sets a new one. **Why:** The clicked child link leaves the page when the sheet swaps issues, so without this rule closing the sheet would leave focus nowhere. #241 says focus returns to the element that first opened the sheet. **Refuted alternative:** Always keep the first opener while the sheet stays open. It is simpler, but clicking a different issue on the page would then send focus back to an element the lead has since left.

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
- G9 — tested
- G10 — tested
- G11 — tested
- G12 — tested
- G13 — tested
- G14 — tested

## Waived Stories

none

## Deferred Scope

none
