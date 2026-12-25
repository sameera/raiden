---
title: "Close Record: Issue sheet shows an issue's history"
epic: "#364"
feature: "Active Sprint"
date: 2026-12-25
nexus_version: 1.47.0
analyze: ran 2026-12-25 @ 1fa7d38ad8c6b8fb245a5189d8a5c987c63f7cbf
record: "#399"
record_hash: ab7f4431e8475939844836db26aed9c241d36047c1df8349d757fad45c19cd4f
range:
  - repo: sameera/raiden
    pr: 400
    base: 8986aafdf168bc43ecde5f2c667fb2f8b6e9d1a8
    head: ae5627f031afc117ec5540bbf45ab7f4f3a8b92a
story_ranges:
  - story: "#395"
    ranges:
      - { repo: sameera/raiden, pr: 400, base: 8986aafdf168bc43ecde5f2c667fb2f8b6e9d1a8, head: ae5627f031afc117ec5540bbf45ab7f4f3a8b92a }
  - story: "#396"
    ranges:
      - { repo: sameera/raiden, pr: 400, base: 8986aafdf168bc43ecde5f2c667fb2f8b6e9d1a8, head: ae5627f031afc117ec5540bbf45ab7f4f3a8b92a }
  - story: "#397"
    ranges:
      - { repo: sameera/raiden, pr: 400, base: 8986aafdf168bc43ecde5f2c667fb2f8b6e9d1a8, head: ae5627f031afc117ec5540bbf45ab7f4f3a8b92a }
landed_check:
  - story: "#395"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 400, result: unchanged }
  - story: "#396"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 400, result: unchanged }
  - story: "#397"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 400, result: unchanged }
---

# Close Record: Issue sheet shows an issue's history

## Key Decisions

- **D1 — The history is a separate read that returns everything at once (#399).** The history read is its own request, for one issue. It returns every update in one answer, without save times. The sprint read does not change. When an answer would pass the size limit, the read fails with its own message and no partial list. **Why:** The sprint read promises never to return a next step or an ETA (#389). Extending it would break that promise for Active Sprint, which does not need them. The whole history is needed even for the current sprint, because a step can start before the sprint and its first ETA comes from its first update. **Refuted alternative:** Read recent updates first, with a control to load older ones. It is faster on a very long history and never meets the size limit. It lost because a step's first day and first ETA could be missing, so the chart and the top of the tab could be wrong until everything loaded.
- **D2 — Whoever can read updates on Active Sprint can read the history (#399).** The history read uses the same access rule as the sprint read, kept in one place for both. On each request the backend asks GitHub, as that person, whether they can read the repository. **Why:** The epic says that the history follows the Active Sprint page. With one shared rule, #393 can narrow both in one change. **Refuted alternative:** Require the triage role or higher for the history, because it shows more than the latest words. It protects engineers better on a public repository. It lost because the epic ties the two together, and read-only people on private repositories would lose the tab.
- **D3 — Engineers are told apart by a number that holds only inside one answer (#399).** The backend groups updates by GitHub's permanent identity and sends an engineer number in its place. Each update shows the GitHub name saved with it. The top of the tab and the chart use the name from that engineer's newest update. **Why:** A step belongs to one engineer, and a GitHub name can change. Grouping by name would split a renamed engineer into two people. The permanent identity stays in the backend, as record #389 decided. **Refuted alternative:** Group by GitHub name in the page. It needs nothing new from the backend. It lost because a rename in mid-step would leave the old step unfinished forever.
- **D4 — Each update is listed under its own date, and one or two days ahead counts as today (#399).** An update dated one or two days ahead is listed under today and shows its own date. When one engineer has two updates that both count as today's, both show, the later date first. An update dated further ahead is not returned. Engineers on one day go in name order. The date is fixed when the read starts. **Why:** The two-day rule is the one Active Sprint uses. Active Sprint shows only the later of two such updates, but this epic promises every update exactly once. **Refuted alternative:** List a future-dated update under its own date, above today. Nothing would move the next day. It lost because the same update would read as today's on Active Sprint and as tomorrow's in the sheet beside it.
- **D5 — The history is read when the tab is opened (#399).** The first opening of the History tab for the shown issue starts the read. The answer stays while that issue is shown. Going to another issue, Back, or closing the sheet drops it. Try again repeats only this read. The answer is held with the open sheet, so a layout change keeps it. The tab carries no count. **Why:** Most openings of the sheet never look at the history. Reading later means no backend request and no engineers' words for those. A move or Back already selects Overview, so the next opening of the tab reads fresh data. **Refuted alternative:** Read when the sheet opens. The tab would be ready at once. It lost because every issue opened anywhere would fetch its whole update history.
- **D6 — Gap days and the chart follow the sprint the sheet already knows (#399).** An issue is in the current sprint when its placement is the current sprint. The sheet already works out the placement on Grooming, Active Sprint and All Projects, also for issues reached by a link, a search or Back. All Projects uses the sprint data of the group the issue was opened from. Gap days run from the sprint's first day to today, or to the closing day. While the placement loads, the updates show and the tab says that the sprint is loading. When the placement is not known, the tab says so and shows no gap day and no chart. This includes Grooming showing a remembered copy. An issue with no updates shows "No updates yet" and its gap days. **Why:** One placement rule means that the tab and the Sprint fact always agree. A gap day claims that nothing was reported, so it must not rest on a guess. **Refuted alternative:** Have the backend return the sprint with the history. The tab would then work without the page's data. It lost because the sprint of an issue in a linked project comes from GitHub, so the backend would repeat a rule the page already applies.
- **D7 — A step is an unbroken run of the same next-step text (#399).** The texts must match character for character, as saved. If an engineer names A, then B, then A again, the second A is a new step at 100%. Steps are worked out from the whole history, so a step begun before the sprint keeps its real first day and first ETA. **Why:** 397:AC2 ends A at 0% when B is named, and 0% means finished. A finished step cannot become unfinished again. **Refuted alternative:** Resume A where it stopped. It fits an engineer who switches between two steps. It lost because the line would climb from 0%, and 0% would no longer mean finished.
- **D8 — A no-change or Blocked update without a next step does not finish the step (#399).** An update ends a step in two cases: it names a different step, or it names no step and carries neither mark. A no-change update that names a different step starts that step. A no-change update that moves the ETA records the new ETA and leaves the value level. **Why:** The epic gives two rules that conflict. 397:AC4 keeps the line level on a no-change update, and a note in #397 ends the step on any update without a next step. The criterion fits the meaning of "no change", so it wins. A blocked engineer often cannot name a next step. Drawing that step as finished would tell the lead the opposite of the truth. The lead confirmed the Blocked rule. **Refuted alternative:** Follow the note for Blocked updates too. It is a simpler rule, and an engineer who finished before being blocked would read correctly. It lost because a blocked step would read 0%, which the epic says always means finished.
- **D9 — % remaining is calculated from the ETAs alone (#399).** The initiative decided that the chart comes from the engineers' ETAs, with no typed percentage and no count of progress days. The formula is the one under Arithmetic. The value stays level whenever no weekday is left. Shown percentages are whole numbers, and an unfinished step never shows less than 1%. **Why:** A typed percentage is a guess nobody can check, while an ETA is a date that passes or does not. A count of days would score people instead of showing where the work stands. 397:AC3 fixes the formula, and 397:AC4 says that 0% always means finished. Taken alone, the formula gives 0% on the ETA day, or on a Friday with a Sunday ETA. Holding the last value keeps both criteria true. It also settles the initiative's open question about an ETA that is today with the step not finished. **Refuted alternative:** Let the line fall a little each weekday until the ETA. It would look like a familiar burn-down. It lost because the line would fall on days when nobody reported anything.
- **D10 — The chart draws the sprint's weekdays, up to today or the closing day (#399).** The chart shows when the issue is not an epic, is in the current sprint, and some engineer has had a running step since the sprint began. The sheet knows an epic by the rule that already picks its icon. The lines follow these rules: **Why:** This follows the mockup wherever the epic does not overrule it. Only an update moves the line, so closing an issue cannot claim that its step was finished. The epic leaves out the mockup's GitHub events and 180-day line, and it has no roll-up of stories for an epic. **Refuted alternative:** Add a column for a weekend day that has an update. The line would move on the real day. It lost because 397:AC1 says that the chart shows weekdays, and the spacing would no longer match the count.
- **D11 — The page does the arithmetic and draws the chart itself (#399).** Shown days, steps, gap days and points are calculated in the page, apart from the drawing, so they can be tested alone. The chart is drawn by hand from design-system tokens, with no chart library. **Why:** The calculation needs the sprint, the closing day and the lead's date, which the page already has. It uses the same updates the list shows, so chart and list cannot disagree. The chart is a few straight lines, and Raiden chose Preact to keep the page small. **Refuted alternative:** Calculate in the backend. A terminal tool could then use the same numbers. It lost because no story needs that, and every change to a rule would need a backend release.
- **D12 — The chart can be read by pointer, by keyboard and without colour (#399).** The chart is one stop for the Tab key, and Left and Right move between its days. Pointing at a day does the same. A line of text under the chart then names, for each engineer, the step, its % remaining and the ETA in force that day. It also names a step that ended that day. A day after the last drawn day says that it is still to come. The text starts on the last day that has a point. A screen reader hears the same text. Each engineer's line has its own marker shape and carries the engineer's name. **Why:** 397:AC5 asks for pointer and keyboard. The design system hides a tooltip from screen readers, so the text sits on the page. **Refuted alternative:** One Tab stop for each day. It needs no arrow keys. It lost because a two-week sprint would put ten stops between the chart and the updates.
- **D13 — The top of the tab names each engineer's running step (#399).** On an open issue, the top lists each engineer's running step with its latest ETA. It says when that ETA is today or has passed. It gives the first ETA when any update changed the ETA, even if it later moved back. The engineer with the newest update comes first. A closed issue names no step. A step has no expiry. **Why:** Raiden cannot tell a finished step from one whose engineer stopped reporting. An unfinished step with a passed ETA is the thing the lead needs to follow up. **Refuted alternative:** Drop a step after some weeks without an update. The top would stay short. It lost because the step would vanish exactly when nobody is working on it.
- **D14 — The published page says that next steps and ETAs can be read (#399).** The daily updates page says that everyone who can read the repository can read every update on an issue, with its next step and ETA, however old, and that the History tab shows them. Its sentence that the Active Sprint page does not show them stays true. **Why:** The page tells engineers today that the Active Sprint page does not show the next step or the ETA, and it names no page that does. An engineer would read that as "nobody sees them". Engineers decide what to write from this page. **Refuted alternative:** none
- **`readableUpdates` takes each read's own GraphQL query and decides who may read from the repository's identity.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** The history needs the issue's identity from the same request, and #393 can still narrow both reads in one place. **Refuted alternative:** Ask `identityQuery` first and the issue's identity in a second request.
- **Marshal the whole API Gateway response and refuse with `history-too-long` above 6,000,000 bytes.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** Lambda's limit counts the body after it is escaped again, so the body's own length understates it. **Refuted alternative:** Cap the number of updates or the body's length.
- **`IssueSheetProvider` holds the answer and takes the signed-in login as `person`.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** The provider stays mounted across sign-out, and its gateway keeps one identity, so the login is what tells people apart. **Refuted alternative:** Remount the provider when the login changes, which would close the open sheet.
- **`historySprint` reads the `sprintAnswer` result and its band, and `gapRange` turns it into a date range for `dayList`.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** The tab and the Sprint fact cannot disagree, and the chart can reuse the check. **Refuted alternative:** Look up the issue in `sprintData.assigned` again inside the tab.
- **`walk` also records each step's updates and end date, and `chart.ts` turns those into values and lines.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** The rules for when a step starts and ends stay in one place, so the list, the top of the tab and the chart cannot disagree. **Refuted alternative:** Walk the updates again inside the chart module.
- **The solid lines stop at the shown day of the newest update.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** The list claims no gap day in this case, and the chart should not claim the days either. **Refuted alternative:** Draw to today, or show no chart.
- **The plot takes the arrow keys, its SVG is hidden from screen readers and the day's values sit in a `role="status"` block.** (a decision stub the verdict on sameera/raiden#400 confirmed). **Why:** Screen readers then hear exactly the text the lead sees. **Refuted alternative:** A `slider` role with the values in `aria-valuetext`.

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
- G8 — judged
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
- G33 — tested
- G34 — tested
- G35 — tested
- G36 — tested

## Waived Stories

none

## Deferred Scope

none
