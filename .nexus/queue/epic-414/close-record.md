---
title: "Close Record: Active Sprint page lists the work carried over from earlier sprints"
epic: "#414"
feature: "Active Sprint"
date: 2026-12-26
nexus_version: 1.47.0
analyze: ran 2026-12-26 @ 1678800bcb3537561519d7b438c0cec25cd03d1d
record: "#418"
record_hash: 35622824dafb15426e6a964bf85cbd721a8f360a1916663f86bd36d0d656f491
range:
  - repo: sameera/raiden
    pr: 419
    base: 117a7fde7a4869e9a255466c18d7b5508cc5cee2
    head: 969fdacff267474cdc87ba1c4f59f053636dda53
story_ranges:
  - story: "#415"
    ranges:
      - { repo: sameera/raiden, pr: 419, base: 117a7fde7a4869e9a255466c18d7b5508cc5cee2, head: 969fdacff267474cdc87ba1c4f59f053636dda53 }
  - story: "#416"
    ranges:
      - { repo: sameera/raiden, pr: 419, base: 117a7fde7a4869e9a255466c18d7b5508cc5cee2, head: 969fdacff267474cdc87ba1c4f59f053636dda53 }
  - story: "#417"
    ranges:
      - { repo: sameera/raiden, pr: 419, base: 117a7fde7a4869e9a255466c18d7b5508cc5cee2, head: 969fdacff267474cdc87ba1c4f59f053636dda53 }
landed_check:
  - story: "#415"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 419, result: unchanged }
  - story: "#416"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 419, result: unchanged }
  - story: "#417"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 419, result: unchanged }
---

# Close Record: Active Sprint page lists the work carried over from earlier sprints

## Key Decisions

- **D1 — Carried issues come from one read of the project's open issues, or from saved assignments (#418).** When a linked project supplies sprints, the page reads all of that project's open issues once and keeps the carried ones. Otherwise it reads the issues whose saved assignment names the current sprint or an ended one. It skips the extra read when no sprint has ended. It sets no limit on the number of issues. **Why:** A project's ended sprints and their closed issues grow without limit, while its open issues do not grow with age. Grooming builds its carry-over band from the same open issues, so the two pages agree. GitHub's open-issues filter is already in use and was checked on a real project. Without a linked project, reading by identity has no 1,000-result limit, and it sends no project request on a Raiden Project. **Refuted alternative:** One read for each ended sprint, filtered by its name, as the current sprint is read. It reuses the existing read exactly. It lost because every past sprint adds a request and brings back all its closed issues, and a sprint name that cannot be written safely in the filter forces a read of the whole project. Adding the open filter to the sprint filter would cut the closed issues, but that combination has never been checked, and a silent mismatch would drop issues.
- **D2 — The reads are joined by issue, then placed once (#418).** The page joins the two answers by issue identity and keeps the current-sprint read's whole copy when both have an issue. It then applies the placement rule once to the joined set. An issue that only the open-items read shows in the current sprint is listed as current. **Why:** GitHub gives no single snapshot across two reads, so an issue can move between them. Taking only ended-sprint issues from the second read would lose an issue that moved into the current sprint in between. Keeping one whole copy means a state from one moment is never mixed with a sprint from another. **Refuted alternative:** List the two answers separately and remove duplicates when drawing. It is less code, but an issue that moves from an ended sprint to the current one between the reads can vanish.
- **D3 — Hidden issues from ended sprints are counted apart, without saying they are open (#418).** The current sprint's note keeps its words and its count. A second note counts hidden issues known to belong to an ended sprint: "N issues from ended sprints are not shown, because GitHub did not show them to you. They may be closed." A hidden project item counts only when its readable iteration names an ended sprint. **Why:** For an ended sprint the page cannot tell whether a hidden issue is still open, so it must not call one carried over. One combined number would make a false claim about the current sprint. **Refuted alternative:** Say nothing about hidden issues from ended sprints. The page would be quieter, but a list with a known gap would look complete.
- **D4 — Carried issues are part of the list, so their failure fails the list (#418).** The list shows only when every read it needs has succeeded. If any fails, the page shows one cause, one Try again and no issues. The current sprint's cause wins when both reads fail. **Why:** A page showing only the current sprint looks complete, and the missing work is what this epic adds. **Refuted alternative:** Show the current sprint first and load carried issues afterwards with their own Try again, as updates do. The page would open sooner, but it would show a partial list, which 415:AC5 rules out.
- **D5 — A carried issue follows every rule a current issue follows (#418).** Carried issues join the same epic groups and get the same badges, updates and messages. A carried epic heads its own group, even with no rows. A carried initiative follows the rules for an initiative in the sprint. An issue under an epic is never asked for an update. A carried epic, a carried initiative and a carried issue with no epic are asked. **Why:** The lead wants one view of open work, and engineers report on the epic whichever sprint its stories came from. One set of listed issues also keeps the badges, updates and headings from drifting apart. **Refuted alternative:** A separate carried-over section above the groups, as in Grooming. It separates late work clearly, but it splits one epic into two places and repeats its updates. 415:AC3 asks for one group.
- **D6 — Current rows come first, then ended sprints from the latest back (#418).** Inside every group, "Issues with no epic" included, the current sprint's rows come first in today's order. Carried rows follow by sprint, the latest sprint first. Inside each sprint, rows follow that sprint's saved order, then the project's order or the issue number. The order of the groups does not change. **Why:** The list then runs from now back into the past. Work from the last sprint is the most likely to be active, so old forgotten issues do not push it down. **Refuted alternative:** The oldest sprint first, as inside Grooming's band. It matches the other page, but the most neglected issues would sit between the current rows and last sprint's work.
- **D7 — A carried issue says "Carried over from" and its sprint's name (#418).** The words "Carried over from <sprint name>" show wherever a carried issue is drawn: on its row, on its epic heading and on its initiative heading. They are plain secondary text beside the reference, not a badge. No other issue has them. An epic or initiative that is not itself carried shows no mark, even above carried rows. **Why:** Each issue has exactly one status badge, and being late is not a status. Words also work without colour, as the design system requires. Marking a heading for its rows would make a false claim about the epic. **Refuted alternative:** A coloured pill beside the status badge. It is easier to spot, but it reads as a second status and breaks the one-badge rule.
- **D8 — The issue sheet gets each issue's own sprint (#418).** The page gives the issue sheet the sprint each listed issue was placed in, with or without a current sprint. The sheet still offers no sprint change. **Why:** Today the page tells the sheet that every listed issue is in the current sprint. That would be false for a carried one. Using the same placement as the row means the two cannot disagree. **Refuted alternative:** none
- **D9 — Without a current sprint, the page keeps its message and lists carried issues below it (#418).** With no current sprint, the title stays "Active Sprint" and today's message stays. The page still looks for carried issues, and lists any below the message with their updates, badges, notes and retries. With a current sprint that has no issues, carried issues are listed and the "No issues to show in this sprint." message is left out. That message shows only when nothing at all is listed. **Why:** The message is still true and tells the lead when the next sprint starts. An empty-list message above a list would contradict it. **Refuted alternative:** Use the latest ended sprint as the page's sprint until the next one starts. The page would look the same every day, but it would name a sprint that is over and leave out older carried work.
- **The joined set keeps the open-items read's order, holding the current-sprint read's copy, and the current project sprint's rows are sorted back into the current-sprint read's order.** (a decision stub the verdict on sameera/raiden#419 confirmed). **Why:** An ended project sprint can hold issues that a Raiden current sprint's assignment read also returned, and their project order must survive the join. **Refuted alternative:** Current-read answers first, then the rest, which puts those issues ahead of their project order.
- **#415 passes the sheet each issue's placed sprint, ahead of #416.** (a decision stub the verdict on sameera/raiden#419 confirmed). **Why:** Listing carried issues would otherwise make the sheet say they are in the current sprint. **Refuted alternative:** Leave the line for #416 and ship a false sprint name in between.
- **An issue is marked when its placed sprint ended before today, and only listed issues have a placed sprint.** (a decision stub the verdict on sameera/raiden#419 confirmed). **Why:** The rule needs no current sprint, so it also holds between sprints (#417), and an unlisted epic or initiative can never be marked. **Refuted alternative:** Mark every listed issue whose sprint is not the current one.
- **`loadActiveSprint` takes a null sprint through the same reads, join and placement, and the page draws one branch with the message above it.** (a decision stub the verdict on sameera/raiden#419 confirmed). **Why:** Notes, retries, the list and the failure causes then cannot differ between sprints (417, D9). **Refuted alternative:** A separate carried-only load and page branch for days without a sprint.

## Deviation Rationale

- **Departs from record #418 G3 — sameera/raiden#419 DV1.** A carried initiative can show more than once. Its heading is drawn again whenever two of its epics are not next to each other, and groups sort by badge and number, not by initiative. Example: initiative #1 is carried, epics #2 and #4 are under it, epic #3 is not, and all three are listed with the same badge. #1 then shows above #2 and again above #4, each time marked as carried over. The base draws current initiatives this way too; this change extends it to carried ones. It also leaves 415:AC1 (listed exactly once) partial and contradicts active-sprint-page page, invariant 2. **Why:** The repeated initiative heading was shipped on purpose before this epic (d9790ee), and an existing test expects it ("shares initiative headers across adjacent epics and sorts standalone initiatives by status"). The heading names the initiative above the epics next to it, as a label for them. It is not a second listing: the initiative's updates still show only once. Keeping one initiative's groups together would change the order of the groups, which D6 leaves as it is. A carried initiative follows the same rule as a current one (D5), and G16 requires the mark wherever its heading is drawn. **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/419#issuecomment-8086496359)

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
- G24 — tested
- G25 — tested
- G26 — tested
- G27 — tested
- G28 — tested
- G29 — tested
- G30 — tested
- G31 — tested
- G32 — tested

## Waived Stories

none

## Deferred Scope

none
