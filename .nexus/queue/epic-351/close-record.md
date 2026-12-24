---
title: "Close Record: Choose which projects the project picker shows"
epic: "#351"
feature: "All Projects"
date: 2026-12-24
nexus_version: 1.53.0
analyze: ran 2026-12-24 @ 46c9d33f8aa27c03282dddc2dd7a54f617e2a187
range:
  - repo: sameera/raiden
    pr: 371
    base: 4aaa3bf60ee14fe2ad9b9d0623c1dd3fdbda6bda
    head: b6fb7238ea3e28202408a32311e840f8f73c983f
story_ranges:
  - story: "#352"
    ranges:
      - { repo: sameera/raiden, pr: 371, base: 4aaa3bf60ee14fe2ad9b9d0623c1dd3fdbda6bda, head: b6fb7238ea3e28202408a32311e840f8f73c983f }
  - story: "#353"
    ranges:
      - { repo: sameera/raiden, pr: 371, base: 4aaa3bf60ee14fe2ad9b9d0623c1dd3fdbda6bda, head: b6fb7238ea3e28202408a32311e840f8f73c983f }
landed_check:
  - story: "#352"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 371, result: unchanged }
  - story: "#353"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 371, result: unchanged }
---

# Close Record: Choose which projects the project picker shows

## Key Decisions

- **The preference excludedProjects holds {login, excluded: [owner/name]}; the web sign-out removes it.** (a decision stub the verdict on sameera/raiden#371 confirmed). **Why:** A project the person gains later shows in the picker without any write. **Refuted alternative:** Store the ticked projects.

## Deviation Rationale

- **Departs from the epic's description (#351), web-repository-picker page, invariant 1 — sameera/raiden#371 DV1.** The repository menu no longer lists every reachable repository: it leaves out the ones the person unticked in Settings. The epic asks for this. **Why:** Changing this invariant is the stated goal of epic #351. The person controls which repositories the picker lists, and all are listed unless they filter. New wording for web-repository-picker invariant 1: the picker lists every reachable repository except those the person unticked in Settings; with nothing unticked, it lists all of them. **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/371#issuecomment-8037132195)
- **Departs from the epic's description (#351), repository-context page, invariant 3 — sameera/raiden#371 DV2.** While the repository is none, Settings in the web view now renders its project list above the pick prompt; the invariant allows only All Projects on Grooming. Story 352 AC4 asks for this. **Why:** Settings in the web view always lists every reachable project, whether or not a repository is current, so the person can always choose what the picker shows. The picker shows the filtered list; with nothing filtered, it shows All Projects and every repository, as before. New wording for repository-context invariant 3: while the repository is "none", no page renders except All Projects on Grooming and the project list in the web view's Settings. **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/371#issuecomment-8037132195)

## Waived Stories

none

## Deferred Scope

none
