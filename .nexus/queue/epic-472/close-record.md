---
title: "Close Record: Active Sprint opens with a carry-over section"
epic: "#472"
feature: "Active Sprint"
date: 2027-01-02
nexus_version: 2.4.0
analyze: ran 2027-01-02 @ 58aa5b9fe622670a2ceac21086290f18da40332e
range:
  - repo: sameera/raiden
    pr: 475
    base: b9ca6cce6d76c25c3757366adafde7782c7f3a94
    head: 7f91e8504e0819ff4410b934faff32cceecd5905
story_ranges:
  - story: "#473"
    ranges:
      - { repo: sameera/raiden, pr: 475, base: b9ca6cce6d76c25c3757366adafde7782c7f3a94, head: 7f91e8504e0819ff4410b934faff32cceecd5905 }
  - story: "#474"
    ranges:
      - { repo: sameera/raiden, pr: 475, base: b9ca6cce6d76c25c3757366adafde7782c7f3a94, head: 7f91e8504e0819ff4410b934faff32cceecd5905 }
landed_check:
  - story: "#473"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 475, result: unchanged }
  - story: "#474"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 475, result: unchanged }
---

# Close Record: Active Sprint opens with a carry-over section

## Key Decisions

- **`CarrySplitList` renders two `ActiveList`s.** (a decision stub the verdict on sameera/raiden#475 confirmed). **Why:** Splitting inside `ActiveList` would have built story #474's part early. **Refuted alternative:** split inside `ActiveList`, which changes both pages at once
- **Under All Projects, "Carried over" is an `h3` and its epics are `h4`.** (a decision stub the verdict on sameera/raiden#475 confirmed). **Why:** The project name is the `h2`, so the heading outline keeps the nesting the page shows. **Refuted alternative:** keep the single-repository levels, which puts "Carried over" level with the project's name

## Deviation Rationale

- **Departs from the epic's description (#472), active-sprint-page page, invariant 2 — sameera/raiden#475 DV1.** An epic's heading shows twice when the epic has both current and carried-over issues: once in the carry-over section and once among the current issues. **Why:** 473:AC3 asks for this, and epic #472 reverses the #414 choice on purpose. Given up: an epic's heading shows once on the page. Each issue is still listed exactly once. New invariant wording: "Only a heading can repeat: an epic's or initiative's, once in the carry-over section and once among the current issues, and an initiative's when other groups stand between its epics." **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/475#issuecomment-8307243962)
- **Departs from the epic's description (#472), active-sprint-groups page, invariant 1 — sameera/raiden#475 DV2.** An epic that is itself listed can show as a heading in both places, so it no longer shows once. **Why:** 473:AC3 asks for this, and epic #472 reverses the #414 choice on purpose. Given up: one place for each epic. An epic is still never a row. New invariant wording: "An epic in the current sprint or carried over shows as a group heading, never as a row, and at most once in the carry-over section and once among the current issues. When it shows in both, its updates show only among the current issues." **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/475#issuecomment-8307243962)
- **Departs from the epic's description (#472), active-sprint-groups page, invariant 7 — sameera/raiden#475 DV3.** An epic's carried rows now show in a separate group above its current rows, so the current sprint's rows no longer come first. **Why:** 473:AC1 asks for a carry-over section above the current sprint's issues. Given up: current and carried rows of one epic in one group, current rows first. New invariant wording: "Carried issues show in their own section above the current sprint's issues. In a group there, rows go by sprint, the latest ended first." **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/475#issuecomment-8307243962)

## Waived Stories

none

## Deferred Scope

none
