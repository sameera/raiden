---
title: "Close Record: Issue View's status badge shows when an open issue is blocked"
epic: "#427"
feature: "Issue View"
date: 2026-12-27
nexus_version: 1.54.0
analyze: ran 2026-12-27 @ 785c773da16fc3dfb65e5f20072a087c1f502e8a
range:
  - repo: sameera/raiden
    pr: 430
    base: 6a7b15900cdd503630c4fbb1046a24d9830770ff
    head: 5babf7a65b1ca13eb3d060108be1e2938f5298cd
story_ranges:
  - story: "#428"
    ranges:
      - { repo: sameera/raiden, pr: 430, base: 6a7b15900cdd503630c4fbb1046a24d9830770ff, head: 5babf7a65b1ca13eb3d060108be1e2938f5298cd }
  - story: "#429"
    ranges:
      - { repo: sameera/raiden, pr: 430, base: 6a7b15900cdd503630c4fbb1046a24d9830770ff, head: 5babf7a65b1ca13eb3d060108be1e2938f5298cd }
landed_check:
  - story: "#428"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 430, result: unchanged }
  - story: "#429"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 430, result: unchanged }
---

# Close Record: Issue View's status badge shows when an open issue is blocked

## Key Decisions

- **A native button.rd-issue-sheet__blocked around the pill span, rendered only for the blocked badge.** (a decision stub the verdict on sameera/raiden#430 confirmed). **Why:** A native button gives focus, Enter and Space without key handlers, and the pill keeps its own markup and style. **Refuted alternative:** Put the rd-pill classes on the button itself.

## Deviation Rationale

- **Departs from the epic's description (#427), issue-sheet-tabs page, invariant 1 — sameera/raiden#430 DV1.** The state chip of an open issue with an open blocker reads "Blocked", which starts with neither word the page allows. **Why:** the lead asked for the badge to read "Blocked" while an open issue has an open blocker (428:AC1), so the badge no longer always starts with "Open" or "Closed"; new invariant wording: the strip of a loaded issue starts with its state chip, whose text is "Blocked" while the issue is open and at least one blocker is known to be open, and otherwise starts with "Open" or "Closed". **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/430#issuecomment-8122424176)

## Waived Stories

none

## Deferred Scope

none
