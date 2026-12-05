---
title: "Close Record: Only the Raiden extension can frame a team's web view"
epic: "#170"
feature: "Project Context"
date: 2026-12-05
nexus_version: 1.26.3
analyze: ran 2026-12-05 @ 136ddd263b2343fffcbcf745bb06465c6cc21606
range:
  - repo: sameera/raiden
    pr: 187
    base: d0e199307e819d53d8cca80d962673eff25b97c9
    head: 5d6943a87dd0ef846c13c55c9afce97f75f2f0d9
  - repo: sameera/raiden
    pr: 190
    base: 5d6943a87dd0ef846c13c55c9afce97f75f2f0d9
    head: c372b94dca5f8d08ee6215b0e95a3165d877137d
story_ranges:
  - story: "#175"
    ranges:
      - { repo: sameera/raiden, pr: 187, base: d0e199307e819d53d8cca80d962673eff25b97c9, head: 5d6943a87dd0ef846c13c55c9afce97f75f2f0d9 }
  - story: "#176"
    ranges:
      - { repo: sameera/raiden, pr: 190, base: 5d6943a87dd0ef846c13c55c9afce97f75f2f0d9, head: c372b94dca5f8d08ee6215b0e95a3165d877137d }
landed_check:
  - story: "#175"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 187, result: unchanged }
  - story: "#176"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 190, result: unchanged }
---

# Close Record: Only the Raiden extension can frame a team's web view

## Key Decisions

- **Add extensionId to the sign-in settings JSON; env key RAIDEN_EXTENSION_ID; refuse a malformed ID** (a decision stub the verdict on sameera/raiden#187 confirmed). **Why:** The web view update already reads that store without the client secret; the ID goes into a header, so it is validated **Refuted alternative:** A third store or a CDK context value kept on disk
- **CloudFront response headers policy sends only the frame-ancestors header; the ID reaches the stack through RAIDEN_EXTENSION_ID, always set by runCdk** (a decision stub the verdict on sameera/raiden#190 confirmed). **Why:** The header is sent on every response without changing stored files or their cache headers, and a shell value cannot reach the stack **Refuted alternative:** Set the header as S3 object metadata at upload

## Deviation Rationale

none

## Waived Stories

none

## Deferred Scope

none
