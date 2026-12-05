---
title: "Close Record: Load the backlog from the repository's linked GitHub project"
epic: "#206"
feature: "Github Projects"
date: 2026-12-05
nexus_version: 1.27.3
analyze: ran 2026-12-05 @ 7e9d8f8fac6abd33584a7cc797bebefa22ec98ea
record: "#210"
record_hash: 10851f9df576a6a009cb20cf671b91f6e6531b1b28062d8e270685eaa2d3673a
range:
  - repo: sameera/raiden
    pr: 211
    base: 75f707e3c5d5b31596092299909aef1edec7bc3c
    head: 3256a6aa212915ad0847ea52c816da8397bb2cef
story_ranges:
  - story: "#207"
    ranges:
      - { repo: sameera/raiden, pr: 211, base: 75f707e3c5d5b31596092299909aef1edec7bc3c, head: 3256a6aa212915ad0847ea52c816da8397bb2cef }
  - story: "#208"
    ranges:
      - { repo: sameera/raiden, pr: 211, base: 75f707e3c5d5b31596092299909aef1edec7bc3c, head: 3256a6aa212915ad0847ea52c816da8397bb2cef }
  - story: "#209"
    ranges:
      - { repo: sameera/raiden, pr: 211, base: 75f707e3c5d5b31596092299909aef1edec7bc3c, head: 3256a6aa212915ad0847ea52c816da8397bb2cef }
landed_check:
  - story: "#207"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 211, result: unchanged }
  - story: "#208"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 211, result: unchanged }
  - story: "#209"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 211, result: unchanged }
---

# Close Record: Load the backlog from the repository's linked GitHub project

## Key Decisions

- **D1 — The backend names the backlog project in the sync answer (#210).** The backend picks the backlog project in the sync pass. It takes the sprint project if one exists, otherwise the earliest-created linked project the lead can read, otherwise none. The page never picks a project itself. **Why:** Only the backend sees the recorded sprint project. A second rule on the page would disagree whenever the recorded project is not the earliest one, and the backlog would then come from a different project than the bands. The earliest-created fallback matches the existing sprint rule, and the lead confirmed it for several projects with none supplying sprints. It also covers a single linked project with no iteration field. **Refuted alternative:** The page reads the linked projects and applies the same rule itself. That keeps the backlog independent of the backend and saves one wait. It lost because the page cannot see the recorded sprint project, and the one rule would live in two languages that could drift apart.
- **D2 — The backlog waits for the sync answer and falls back only on "none" (#210).** The backlog load starts after the sync answer arrives. A successful answer with no backlog project leads to the repository read. A failed sync never leads to the repository read, and the backlog shows the sync's failure instead. **Why:** Falling back on failure would quietly list issues outside the project. That breaks the epic's first success metric, and the lead could not see why. An answer of "none" is the only state where the repository read is right. **Refuted alternative:** Fall back to the repository read whenever the sync fails, so Grooming still shows a backlog while the backend is down. It lost because it shows the wrong set without saying so. The bands need the sync too, so the page is not usable without it anyway.
- **D3 — The project read reads every item and keeps open issues only (#210).** The backlog lists every item of the backlog project whose content is an open issue, from any repository. Draft items, pull requests and closed issues are dropped. Paging runs to the end with no cap. A failed page fails the whole load, the same complete-or-nothing rule the repository read uses. **Why:** This meets #208's first three criteria as written. A partial list would place issues in the wrong band, or leave them out, without telling the lead. **Refuted alternative:** Ask GitHub to filter the project's items, so only open issues come back. That would save the pages spent on closed items. It lost because its support in GitHub's project interface is unverified, and a wrong filter drops items silently, which costs more than the extra pages. It can be adopted later once proven.
- **D4 — Items the lead cannot read are counted, not dropped silently (#210).** A project item with no readable content is an issue in a repository the lead cannot see. The backlog leaves its row out and counts it in the existing "not shown" note. **Why:** The success metric says every open issue in the project appears. A silent drop would make the backlog look complete when it is not. **Refuted alternative:** none
- **D5 — An unreadable sprint project is reported through the existing unreadable-project path (#210).** #207's third criterion uses the sync's existing "cannot read the project" failure and its message, which tells the lead to ask the project's owner for access. Raiden does not name the owner, because it can read nothing about a project the lead cannot see. **Why:** GitHub's list of linked projects leaves out the ones the viewer cannot read. The recorded sprint project is the only case where Raiden knows a hidden project exists. The lead accepted this limit. **Refuted alternative:** Show a hint that a project the lead cannot read may exist whenever no readable linked project is found. It would cover the case before a sprint project is recorded. It lost because the hint would show, wrongly, on every repository that truly has no linked project.
- **D6 — Issue links follow each issue's own repository (#210).** A backlog row from another repository shows its repository-qualified reference. It links to that repository's issue page on the current repository's GitHub server, by the same rule that cross-repository parents use today. The New initiative link is unchanged. **Why:** This covers #208's second criterion. The link rules already allow links outside the current repository, but only for parents. This decision extends the same rule to backlog issues. **Refuted alternative:** none
- **D7 — A move accepts an issue from another repository that has an item in the sprint project (#210).** The move check accepts an issue of the current repository, as today, and also an issue from another repository that has an item in the repository's sprint project. The iteration is written on that item. Saving a band's order needs no change, because it does not check an issue's repository. **Why:** #208 puts issues from other repositories into the backlog. Today's check refuses them with "unknown issue", so the lead would reach a dead end on every such row. The sprint project's item is where the write lands anyway, so the item is the right test of whether the move belongs to this repository. The lead chose this. **Refuted alternative:** Show rows from other repositories but make them not draggable in this epic, with a note saying why. That keeps the move check unchanged. It lost because the lead grooms the same set the project board shows, and half of that set could not be planned.
- **Backlog read starts after the sync answer** (a decision stub the verdict on sameera/raiden#211 confirmed). **Why:** The project read needs the project the sync names. **Refuted alternative:** Keep both loads parallel
- **Foreign move checked after the records are read** (a decision stub the verdict on sameera/raiden#211 confirmed). **Why:** The sprint project lives in Raiden's records, read after the first GitHub check. **Refuted alternative:** Add the item lookup to the MoveCheck query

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
- G10 — judged
- G11 — judged
- G12 — judged
- G13 — judged
- G14 — judged
- G15 — judged
- G16 — judged
- G17 — judged
- G18 — judged
- G19 — judged
- G20 — judged
- G21 — judged
- G22 — judged

## Waived Stories

none

## Deferred Scope

none
