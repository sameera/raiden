---
title: "Close Record: Carry-over band for ended sprints and milestones"
epic: "#324"
feature: "Grooming Tab"
date: 2026-12-16
nexus_version: 1.44.0
analyze: ran 2026-12-16 @ a6abeb9c6799b2fbf77ee6f8947b4a7406e96341
record: "#329"
record_hash: 17f4927215a327c222cddc81366d070b752402294a553baa2b7db2194678ca06
range:
  - repo: sameera/raiden
    pr: 330
    base: e417941efe772e4569a702f28a320f4b4ff87d52
    head: e63248e5747295249fac9930ad5a16606b21378d
story_ranges:
  - story: "#325"
    ranges:
      - { repo: sameera/raiden, pr: 330, base: e417941efe772e4569a702f28a320f4b4ff87d52, head: e63248e5747295249fac9930ad5a16606b21378d }
  - story: "#326"
    ranges:
      - { repo: sameera/raiden, pr: 330, base: e417941efe772e4569a702f28a320f4b4ff87d52, head: e63248e5747295249fac9930ad5a16606b21378d }
  - story: "#327"
    ranges:
      - { repo: sameera/raiden, pr: 330, base: e417941efe772e4569a702f28a320f4b4ff87d52, head: e63248e5747295249fac9930ad5a16606b21378d }
  - story: "#328"
    ranges:
      - { repo: sameera/raiden, pr: 330, base: e417941efe772e4569a702f28a320f4b4ff87d52, head: e63248e5747295249fac9930ad5a16606b21378d }
landed_check:
  - story: "#325"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 330, result: unchanged }
  - story: "#326"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 330, result: unchanged }
  - story: "#327"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 330, result: unchanged }
  - story: "#328"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 330, result: unchanged }
---

# Close Record: Carry-over band for ended sprints and milestones

## Key Decisions

- **D1 — Ended sprints with open issues move into the band whatever the switch says (#329).** A sprint moves into the carry-over band only when it has ended and holds an open issue. This happens with "Hide completed iterations" on or off. **Why:** One rule meets all three membership criteria of #325, and each issue appears once. Ended sprints with no open issue keep today's behaviour under the switch. **Refuted alternative:** Keep ended sprints in their own bands when the switch is off, and copy their issues into the band. It lost because each issue would show twice, which breaks #325's second criterion.
- **D2 — The band sits above the first milestone header and has no goal card (#329).** The band is drawn above the first milestone header, not only above the first sprint band. Its goal column shows only a band label. **Why:** "Before every sprint band" is unclear when a milestone header comes first. The carried work belongs to no current milestone, so it goes above all of them. **Refuted alternative:** none
- **D3 — Group by the milestone the Timeline places the sprint under (#329).** Group carried sprints by placing milestone, which counts closed milestones. Grooming's own placement skips them. **Why:** Milestones are often closed once their due date passes. Grooming's rule would place their ended sprints under the next open milestone or under "No milestone", which names the wrong release and defeats #327. The lead confirmed this rule. **Refuted alternative:** Reuse Grooming's open-only rule. It is simpler and keeps one rule on the page. It lost because a closed milestone's sprints would sit under a different milestone.
- **D4 — A not-yet-due milestone keeps its header; the band adds a group under its name (#329).** In #327's second criterion, "unchanged" means the milestone keeps its main header above its sprints that have not ended. The band adds a group under its name and does not move or change the header. **Why:** A sprint can end before its milestone is due. Hiding those issues would break the success metric "every open issue whose sprint has ended". **Refuted alternative:** Restrict the band to milestones whose due date has passed. It lost because ended sprints under a current milestone would vanish from view.
- **D5 — Keep the collapse state per browser in the host's preference store (#329).** Store the collapsed state per browser in the host's preference store, beside the band filters and the sidebar collapse. The default is expanded. **Why:** The same code then works in the extension and the web view. Collapsing is a personal view setting, not team data. **Refuted alternative:** Write straight to the page's local storage. It lost because the shared pages would bypass the host store, and the extension's store is not page local storage.
- **D6 — The header is a toggle button (#329).** The header is a design-system toggle button. Enter and Space activate it, and it reports its expanded state to assistive technology. **Why:** This meets #326's keyboard criterion with the design system's own control. **Refuted alternative:** none
- **D7 — The count follows the text filter, without context parents (#329).** The count is the number of carried issues the band shows under the current text filter: matching issues plus their descendants. Parents shown only as context are not counted. With no filter, it is every carried issue. **Why:** #328 asks for a count that follows the filter. Counting context parents would add rows that do not match. The lead confirmed this rule. **Refuted alternative:** Count every shown row. It is simpler and matches what the eye counts. It lost because it counts parents that do not match the filter.
- **D8 — The band is a drag source, not a drop target (#329).** A carried issue can be dragged or keyboard-moved to a sprint band or the side sheet under today's rules. Rows can be reordered within one ended-sprint sub-section. Drops from outside the band, and drops onto another ended sprint, are refused. The keyboard move to the next band goes from the carry-over band to the first shown sprint band. **Why:** This follows the epic's assumption on moves. Moving work back into an ended sprint is never planning. Refusing those drops also keeps the count from rising when a move is saved. The lead confirmed this rule. **Refuted alternative:** Allow drops into ended sprints, as the switch-off view allows today. It lost because it lets work be carried back into the past.
- **Pin the test clock to Aug 15, 2026 for the app suite; tests that need another day set their own clock** (a decision stub the verdict on sameera/raiden#330 confirmed). **Why:** Many fixtures use sprint dates before the real today, and an ended sprint's issues now show in the carry-over band instead of the sprint's own band **Refuted alternative:** Edit the dates in 19 test files, or make each test helper read rows from both places
- **The count is a span inside the header toggle button, computed by a pure carryCount over the unfiltered tree** (a decision stub the verdict on sameera/raiden#330 confirmed). **Why:** The button's accessible name then carries the count in both collapsed and expanded states **Refuted alternative:** A sibling span beside the button, outside its accessible name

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
- G15 — tested
- G16 — tested
- G17 — tested
- G18 — tested
- G19 — judged
- G20 — tested
- G21 — tested
- G22 — tested

## Waived Stories

none

## Deferred Scope

none
