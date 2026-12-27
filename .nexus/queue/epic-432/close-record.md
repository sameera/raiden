---
title: "Close Record: Plan sprints and order issues from All Projects"
epic: "#432"
feature: "All Projects"
date: 2026-12-27
nexus_version: 1.54.0
analyze: ran 2026-12-27 @ 56ee0cf4b85f70bc234c6a58114377cd430f995f
range:
  - repo: sameera/raiden
    base: 4ffe99edc0c02a411eec059abfc3477b9bccbaf9
    head: c726b2b59a94924616458482498dc0314467ab00
  - repo: sameera/raiden
    pr: 436
    base: c726b2b59a94924616458482498dc0314467ab00
    head: 342a298330b3fa0464d8130d4d2dc1454f437cef
  - repo: sameera/raiden
    base: 342a298330b3fa0464d8130d4d2dc1454f437cef
    head: 03a747bb0094de89fdd46bfbf316a26284867881
story_ranges:
  - story: "#435"
    ranges:
      - { repo: sameera/raiden, pr: 436, base: c726b2b59a94924616458482498dc0314467ab00, head: 342a298330b3fa0464d8130d4d2dc1454f437cef }
landed_check:
  - story: "#435"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 436, result: unchanged }
---

# Close Record: Plan sprints and order issues from All Projects

## Key Decisions

none

## Deviation Rationale

- **Departs from the epic's description (#432), all-projects-view page, invariant 2 — sameera/raiden#436 DV1.** An editor's drop in All Projects moves issues to another sprint or to the Backlog and saves the target section's order. **Why:** This epic changes the All Projects view from a read-only dashboard to a centralized operational plane. **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/436#issuecomment-8124490874)

## Waived Stories

- #433 — waived 2026-12-27
- #434 — waived 2026-12-27

## Deferred Scope

none
