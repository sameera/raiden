---
title: "Close Record: Find any issue by its number from the backlog search box"
epic: "#312"
feature: "Global Search"
date: 2026-12-19
nexus_version: 1.45.0
analyze: ran 2026-12-19 @ a0f5be4be122a8ff759443b90b17ae8d47f2fdd6
record: "#333"
record_hash: c032c468fc3263658714b3e61ea8d684e7c86ffc7a070383940e1b78e75dfd12
range:
  - repo: sameera/raiden
    pr: 342
    base: f1418a674fe0dd5310b0e6345578aed1e28a37be
    head: 9f1aaba45aa5d6613e292ad81c273b5a51252b9b
story_ranges:
  - story: "#315"
    ranges:
      - { repo: sameera/raiden, pr: 342, base: f1418a674fe0dd5310b0e6345578aed1e28a37be, head: 9f1aaba45aa5d6613e292ad81c273b5a51252b9b }
  - story: "#317"
    ranges:
      - { repo: sameera/raiden, pr: 342, base: f1418a674fe0dd5310b0e6345578aed1e28a37be, head: 9f1aaba45aa5d6613e292ad81c273b5a51252b9b }
  - story: "#318"
    ranges:
      - { repo: sameera/raiden, pr: 342, base: f1418a674fe0dd5310b0e6345578aed1e28a37be, head: 9f1aaba45aa5d6613e292ad81c273b5a51252b9b }
landed_check:
  - story: "#315"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 342, result: unchanged }
  - story: "#317"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 342, result: unchanged }
  - story: "#318"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 342, result: unchanged }
---

# Close Record: Find any issue by its number from the backlog search box

## Key Decisions

- **D1 — Look up only an exact number with no on-screen match, after a pause (#333).** A lookup runs only for a number query that has no on-screen match. A parent crumb counts as an on-screen match. The lookup waits for a short pause in typing, and runs only after the backlog load and sync succeeded. **Why:** #315's AC1, AC2 and Notes tie the fetch to the exact number. Without the pause, each keystroke would send its own read. Waiting for the load means placement always has sprints and assignments to use. The lead decided that an issue already shown as a crumb needs no read, because its number and place are already on screen. **Refuted alternative:** run the lookup on Enter. It sends fewer reads and states intent clearly. It lost because #315 AC1 says "when the lead types that number", and the box does not ask for Enter today.
- **D2 — One direct read as the signed-in lead (#333).** The lookup reads GitHub through the host's gateway as the signed-in person, in a single read for the issue's state, type, labels and its iteration on the sync source. It reads no parents and no children, and the found row shows no parent crumb. A pull request counts as not found. **Why:** the gateway already handles tokens and failure kinds, and the backlog reads issues the same way (live-backlog invariant 5). Reading as the lead lets GitHub's access rules decide what the lead may see. The lead chose no crumb, which keeps the lookup to one read. **Refuted alternative:** look the issue up through Raiden's backend with the installation token. It could reach issues the lead cannot. It lost because it sends issue titles to the backend, against live-backlog invariant 6 and grooming-backlog-view invariant 4, and it shows more than the lead can read, against Success Metric 1.
- **D3 — Place a found issue like a loaded one, first in its place (#333).** A found issue is placed by the same sprint rule as a loaded issue: in its sprint's band, or in the side sheet when it has no sprint or an unknown one. Its row sits first there, above the loaded matches. The hide switches are overridden only for that band, and only while the issue is found. **Why:** #315 AC3 and AC4. Reusing the rule means a found issue cannot land somewhere a loaded issue would not. The lead chose first place so the found row is easy to spot. The override changes what shows, not the lead's saved choice. **Refuted alternative:** show every found issue in the side sheet with its sprint named, so no hidden band has to come back. It is simpler, but it lost because #315 AC3 requires the band.
- **D4 — A found row is temporary and read-only (#333).** A found row cannot be dragged or moved by keyboard, gets no item menu and has no place in any saved order. It is left out of counts, empty-band checks, sprint progress and the saved backlog. It disappears when the number leaves the box. **Why:** moving a found issue is out of scope, and the Assumptions say it does not join the backlog or its counts. Keeping it out of the saved backlog and the order means a reload or a save never treats it as loaded. **Refuted alternative:** keep the found issue in the loaded backlog for the rest of the visit, so retyping is instant. It lost because the issue would then join counts and moves, against the Assumptions.
- **D5 — Closed rows keep their type icon and add a closed mark (#333).** A found row uses the same type icon and color as a loaded row of that type. A closed found row keeps its type icon and adds a closed mark and a closed color, through design-system tokens only. Its accessible name says "closed". Open rows get no mark. **Why:** #317 AC1 to AC3. The type must stay readable on closed work, and color alone is not accessible. **Refuted alternative:** replace the type icon with GitHub's closed-issue icon. It is familiar, but it lost because the type would be lost, against #317 AC2.
- **D6 — One lookup message, with Try again only where it helps (#333).** A failed lookup shows one lookup message above the backlog and does not replace the bands. Not found, a pull request, or no access say "not found or you cannot read it", with no Try again. A network failure, rate limit, sign-in loss or other refusal names its cause and offers Try again, which reruns only the lookup. **Why:** GitHub answers the same way for an issue that does not exist and a private issue the lead cannot read, so Raiden cannot honestly tell them apart (#318 AC1). Retrying a not-found answer would fail again. **Refuted alternative:** reuse Grooming's full failure screen and its Try again. It is already built, but it lost because it hides the loaded backlog, against #318 AC3, and reloads everything.
- **D7 — Drop answers for text that has changed (#333).** Each lookup is tagged with the text, repository and person it was for. An answer whose tag no longer matches the box, repository and person is dropped, whether it is a success or a failure. #315 builds the check for its success path, and #318 covers the failure path. **Why:** #318 AC4, and the same rule as live-backlog invariant 4. **Refuted alternative:** none
- **Found row renders beside BandRows, not inside the backlog tree** (a decision stub the verdict on sameera/raiden#342 confirmed). **Why:** Counts, order, drag, progress and the saved copy all read issues, so keeping it out meets D4 with no per-reader exclusion. **Refuted alternative:** add the issue to issues with a found flag and skip it in every reader
- **Collapsed carry-over band shows only the found row's sprint** (a decision stub the verdict on sameera/raiden#342 confirmed). **Why:** The found row must show (G8) without writing the lead's preference. **Refuted alternative:** expand the whole carry-over band while the number is in the box
- **Closed look is a check-circle mark beside the recolored type icon** (a decision stub the verdict on sameera/raiden#342 confirmed). **Why:** The icon's shape keeps the type, and the mark's shape and name keep closed readable without color. **Refuted alternative:** overlay a small badge on the type icon
- **Network failure told apart inside the lookup only** (a decision stub the verdict on sameera/raiden#342 confirmed). **Why:** The backlog's causes fold network into other, and the lookup message must name it. **Refuted alternative:** add network to the backlog's causes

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
- G19 — tested
- G20 — tested
- G21 — tested
- G22 — tested
- G23 — tested

## Waived Stories

none

## Deferred Scope

none
