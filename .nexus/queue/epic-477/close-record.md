---
title: "Close Record: Issue View's Planning tab shows the issue's author and assignees"
epic: "#477"
feature: "Issue View"
date: 2027-01-02
nexus_version: 1.54.1
analyze: ran 2027-01-02 @ 231dcad34bd19998cb922404c7f61332c373e0ba
range:
  - repo: sameera/raiden
    pr: 480
    base: cb4c4c5af37925c31aa8550e4b9110fd47288601
    head: 57650d13512f8ae6afa3e8c9acb73db542538510
story_ranges:
  - story: "#478"
    ranges:
      - { repo: sameera/raiden, pr: 480, base: cb4c4c5af37925c31aa8550e4b9110fd47288601, head: 57650d13512f8ae6afa3e8c9acb73db542538510 }
landed_check:
  - story: "#478"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 480, result: unchanged }
---

# Close Record: Issue View's Planning tab shows the issue's author and assignees

## Key Decisions

- **The Dependencies summary carries role="status" while loading and role="alert" after a failure; the "Show as a list" copy of the same text carries no role.** (a decision stub the verdict on sameera/raiden#480 confirmed). **Why:** The removed Blocked by line was the only announcement, and one live region avoids hearing it twice. **Refuted alternative:** A visually hidden live region beside the facts, which would repeat the visible summary.

## Deviation Rationale

none

## Waived Stories

none

## Deferred Scope

none
