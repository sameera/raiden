---
title: "Close Record: Active Sprint page shows what moved"
epic: "#363"
feature: "Active Sprint"
date: 2026-12-25
nexus_version: 1.54.0
analyze: ran 2026-12-25 @ 4beb88f744c371bf114997958d317a7021e7b9b4
record: "#389"
record_hash: ffc09a3b07b73580daa1e66a4ce803aeeab3b2486a826cc01a037b8c9ba501e1
range:
  - repo: sameera/raiden
    pr: 390
    base: c2e8b3c56c682ada9e9cf7ac1cf9ce7f475da1c6
    head: 2f09060e7b365394c959d74881ec33c45f6120a8
story_ranges:
  - story: "#384"
    ranges:
      - { repo: sameera/raiden, pr: 390, base: c2e8b3c56c682ada9e9cf7ac1cf9ce7f475da1c6, head: 2f09060e7b365394c959d74881ec33c45f6120a8 }
  - story: "#385"
    ranges:
      - { repo: sameera/raiden, pr: 390, base: c2e8b3c56c682ada9e9cf7ac1cf9ce7f475da1c6, head: 2f09060e7b365394c959d74881ec33c45f6120a8 }
  - story: "#386"
    ranges:
      - { repo: sameera/raiden, pr: 390, base: c2e8b3c56c682ada9e9cf7ac1cf9ce7f475da1c6, head: 2f09060e7b365394c959d74881ec33c45f6120a8 }
  - story: "#392"
    ranges:
      - { repo: sameera/raiden, pr: 390, base: c2e8b3c56c682ada9e9cf7ac1cf9ce7f475da1c6, head: 2f09060e7b365394c959d74881ec33c45f6120a8 }
landed_check:
  - story: "#384"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 390, result: unchanged }
  - story: "#385"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 390, result: unchanged }
  - story: "#386"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 390, result: unchanged }
  - story: "#392"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 390, result: unchanged }
---

# Close Record: Active Sprint page shows what moved

## Key Decisions

- **D1 — The page has its own load and keeps nothing (#389).** Each opening, Try again and repository change starts a new load. The page uses the same Grooming sync as Grooming and the Timeline. It does not use Grooming's loaded backlog or Grooming's saved copy. It keeps its answers in page memory, only while it is open. The issue list shows first. Updates and pull requests load after it, and each can fail and be tried again alone. An answer for an earlier repository, person or attempt is dropped. **Why:** Grooming's load holds open issues only, and it stops at 1,000 without a project. Its saved copy can be old, and this page answers what moved today. The Timeline already loads this way. The sync must answer first, because it says whether a GitHub project may be read at all. **Refuted alternative:** Reuse Grooming's loaded issues and read only the closed ones. It saves requests when the lead comes from Grooming. It lost because the page would join two answers read at different times. An issue closed between them could be missing or appear twice.
- **D2 — The kind of sprint decides how its issues are read (#389).** A project sprint is read from the project's items, open and closed, from every repository in that project. Any other current sprint is read from the saved assignments, by issue identity. Both ways apply Grooming's placement rule. Archived project items are included only when their issue is closed. **Why:** Both ways ask only for the sprint's issues, so neither meets GitHub's search limit of 1,000. Grooming lists a project's issues from every repository, so this page must too. On a Raiden Project the second way sends no GitHub project request. Some teams archive finished items automatically, and GitHub leaves archived items out unless asked. Without them, work finished in this sprint would be missing. Grooming does not show an archived open issue, so this page does not either. **Refuted alternative:** Search the repository for closed issues and add them to Grooming's backlog. It reuses the existing search. It lost because the search stops at 1,000 and closed issues only grow, so the list would become incomplete.
- **D3 — A failed read shows no list, and a hidden issue is counted (#389).** When any request needed for the list fails, the page shows one named cause, Try again and no issues. The page sets no limit on the number of issues it reads. An issue that GitHub will not show to this person, or that no longer exists, is not a failure. It is left out, and the page says how many GitHub reported. **Why:** A partial list looks complete. If a hidden issue counted as a failure, a lead without access to one repository of a shared project could never open the page, and Try again could never fix it. Grooming already leaves such issues out and counts them. **Refuted alternative:** Treat a hidden issue as a failed load. It follows AC4 of #384 word for word. It lost because the failure would be permanent for that lead.
- **D4 — The issue sheet opens over the page and only reads (#389).** The existing issue sheet opens at the right edge, over the page, at every window width. Below 760 pixels it covers the window. It gets this page's sprint data, so the sprint it names is right. It never gets the right to edit, so the button that adds all sub-issues to the sprint does not show, even for a lead who may use it on Grooming. **Why:** The sheet already works on any page that can read GitHub. The epic says this page changes no sprint. All Projects already gives the sheet read-only data in the same way. **Refuted alternative:** Give the sheet its own column on wide windows, as on Grooming. The list would stay fully visible. It lost because the column rule is built from Grooming's bands and side sheet, and this page has neither.
- **D5 — An issue sits under the first epic above it (#389).** Raiden uses its existing rule for what an epic is: GitHub's issue type decides, and otherwise a label with the same name. The page walks up from the issue and stops at the first epic. That epic may be closed, outside the sprint or in another repository. An epic in the sprint heads its own group, even with no rows and even when another epic is above it. Groups are not nested. A heading for an epic outside the sprint shows its badge and no update. "Issues with no epic" is last. D17 sets the order of the other groups and of the rows. Groups start open on each visit. **Why:** The same rule already picks the epic icons, and the epics that start closed on Grooming. One rule keeps the pages in agreement. The page answers what moved in this sprint, and an outside epic is only a label for its rows. **Refuted alternative:** Show updates on every epic heading. A lead would miss nothing saved on an epic. It lost because the heading would report work that is not in the sprint.
- **D6 — Anyone who can read the repository on GitHub can read its updates (#389).** The updates read is a new request for Raiden's own pages. It accepts the same browser addresses and the same sign-ins as Raiden's planning requests. In each request the backend asks GitHub, as that person, whether they can read the repository. Only then does it read the updates partition. It does not ask for a write role or check which App issued the sign-in. The save keeps its own stricter rules. The lead chose this rule for public repositories too, over asking for the triage role or higher. **Why:** AC6 of #385 sets the line at reading the repository, and Raiden's sprints and goals already follow the same line. GitHub gives the repository's permanent identity only to a person who can read it, and the updates cannot be found without that identity. The save checks its App so that no other program writes in an engineer's name. A read cannot do that harm. **Refuted alternative:** Require the triage role or higher to read updates. It keeps the words from strangers on a public repository. It lost because a person with only read access to a private repository would see the page with its updates missing.
- **D7 — Raiden returns only what the page shows (#389).** The page names the issues it needs: the rows and the epics in the sprint. The updates read is a request of its own, apart from the Grooming sync. The backend reads each issue from its newest day backwards and stops early. It returns the day, the save time when there is one, the words, the two marks and the engineer's name, for the latest entries, and for the last change when it is needed. It leaves out the next step and the ETA. The page shows the words as plain text. If any updates request fails, the page shows no updates at all and says they are missing. **Why:** Records are already ordered by issue and then day, so the newest is found without reading the rest. Less personal text leaves the backend. One state for all updates means a row never says "No updates yet" when its read failed. The standards keep updates out of planning requests, and a failed updates read must not fail the issue list. **Refuted alternative:** Read all of the repository's updates and pick in the page. It needs no new kind of read. It lost because each opening would get slower every month and would send every engineer's history to the browser.
- **D8 — One or two days ahead counts as today, and later dates wait (#389).** The page sends the lead's date with the request. An update dated one or two days later counts as today's. An update dated further ahead does not show until its day is within two days. When one engineer has two updates that both count as today's, the later one shows. The date is fixed when the page loads. **Why:** The engineer's own date says which day an update is about. The save time says only when Raiden received it. Time zones can put an engineer at most two calendar dates ahead of the lead. The save accepts any real date, and Raiden cannot delete an update. A wrong year would otherwise hold the row at "today" for a year and hide every later update. **Refuted alternative:** Count every later date as today's, as the epic is worded. It is simpler and never hides an update. It lost because one typing mistake would hide an issue's real updates until that date.
- **D9 — An earlier change shows only when no shown update is a change (#389).** Every latest entry shows as saved. A no-change entry says "No change" and still shows its words and its Blocked mark when it has them. When all latest entries are no change, the row also shows the last change, with its save time and engineer, whoever wrote it. The last change is usually from an earlier day. It can also be from the latest shown day. This happens when one engineer has two updates that both count as today's, and the later no-change hides the earlier change. When several engineers reported a change on the day of the last change, all of them show. When the issue has no change at all, the row says that no change has been reported. **Why:** AC3 of #385 exists so the lead sees the last real movement. If a shown update reports a change, that movement is already on the row. A change hidden by the same engineer's later update is still a change. Without it, the row could say that no change was ever reported when one was. The lead accepted this on pull request #390. The wording of that criterion is changed by D15. **Refuted alternative:** Show the last change for each engineer. It tells more about each person. It lost because the row describes the issue, and it would grow with every engineer who ever wrote on it.
- **D10 — A fixed order picks the update a collapsed group shows (#389).** A collapsed group shows one update from its rows. The latest shown day wins. On the same day, an update that is a change wins over one that is not. Then the lowest issue number wins, and then the engineer's name in alphabetical order. When no row has an update, the group says "No updates yet". The epic's own update stays on its heading and is never the group's pick. A group with no rows cannot be collapsed. **Why:** The engineer's date comes first, so a late report for an old day cannot replace today's. A change tells the lead more than no change. Updates saved before #392 have no save time, so a fixed rule is the only one that treats every update alike. It gives every lead the same answer on every load. **Refuted alternative:** Pick the update with the newest save time. It shows what arrived last. It lost because updates saved before #392 have no time, and the lead chose to keep the fixed order.
- **D11 — A badge comes from the issue's state, its closing pull requests and two fixed labels (#389).** The rules run in this order, and the first that fits wins. A closed issue is Done. An open issue that an open, ready pull request will close is In review. An open issue with the in-progress label, or with an open draft that will close it, is In progress. An open issue with the needs-design label is Needs design. Any other issue is To do. A pull request counts when GitHub itself lists it as closing the issue. Merged and closed pull requests do not count. The two label names are fixed, and capital letters do not matter. An epic follows the same rules from its own state, labels and pull requests, whether or not it is in the sprint. **Why:** The epic fixes this order. GitHub's own link covers closing words and links made by hand, so Raiden reads no pull request text. The labels are Nexus conventions, and the issue sheet already uses the same fixed names. **Refuted alternative:** Let each team set its label names in Settings. It helps teams outside Nexus. It lost because no story asks for it, and the product serves Nexus conventions first.
- **D12 — The Main App asks to read pull requests, and badges use labels until it can (#389).** The Main App's registration gains one read-only permission, Pull requests on the repository. The pull request read is separate from the issue list. While it loads, an open issue's badge place says so. If it fails, open issues and epics take their badge from labels alone. The page then says that In review may be missing and offers Try again. **Why:** The Main App has Issues, Projects, Metadata and organization permissions today, and nothing for pull requests. GitHub needs the new permission to answer for a private repository. A separate read means a team that has not approved it still gets the list, the updates and the other badges. **Refuted alternative:** Fail the whole page when pull requests cannot be read. No badge could then be wrong. It lost because the page would stop working for every team until its owner approved the permission.
- **D13 — The page shows the GitHub name saved with the update (#389).** The row shows the engineer's GitHub login as Raiden stored it at the save. Raiden tells engineers apart by GitHub's permanent identity. That identity stays in the backend. **Why:** #369 already decided to store the login for display and the permanent identity for matching, because a login can change. Showing the stored login needs no extra request. **Refuted alternative:** Ask GitHub for each engineer's current login. Names would always be current. It lost because it adds a request and a new failure for a rare case.
- **D14 — The badge story comes after the epic groups (#389).** #386 waits for #385 as well as #384. The lead adds #385 to the blocked-by links of #386 on GitHub, because this stage does not change links between stories. **Why:** #386 promises a badge on every epic, and #385 adds the epic headings. In the present order #386 could be finished without being able to meet its first criterion. **Refuted alternative:** Keep both stories side by side, and let the later one add the badge to the headings. It allows parallel work. It lost because #386 could not be checked against its own criterion, and nobody would clearly own the heading badge.
- **D15 — Raiden records when it receives each update, and the page shows it (#389).** The backend stores the time it receives each save, by its own clock. A later save for the same issue, engineer and day replaces the time with the rest of the update. The page shows this time beside each update, in the lead's time zone, in place of the engineer's date. An update saved before this change shows its own saved date and no time, even when it counts as today's. The save time never decides which updates show. **Why:** The lead wants to know when each update arrived. The backend's clock needs no change to the stand-up tool, and an engineer cannot set it. The engineer's date still says which day the words are about, so it still selects them. **Refuted alternative:** Let the stand-up tool send the time. It could record when the engineer wrote the words. It lost because every tool would have to change, and a wrong clock on one machine would give a wrong time.
- **D16 — An open issue is flagged after 26 weekday hours without an update (#389).** The page takes the newest save among the latest shown day's updates, whoever wrote them. A no-change update counts. When more than 26 weekday hours have passed since then, an open issue says "No updates since" with that time, and its updates sit under "Last update". Saturday and Sunday in the lead's time zone do not count. An update with no save time counts from the end of its saved date, and the flag shows the date only. A closed issue is never flagged. An issue with no update still says "No updates yet". The heading of an epic in the sprint follows the same rules for the epic's own updates. The limit is fixed. **Why:** The lead needs to know who to follow up with. A daily update is due every 24 hours, and 26 allows it to be two hours late. Leaving out the weekend stops every issue from being flagged on Monday morning. An old update could have been saved at any time on its date, so counting from the end avoids a false flag. **Refuted alternative:** Flag an issue when the lead's date has moved on and no update carries today's date. It needs no save time and works for old updates. It lost because every issue would be flagged each morning until its engineer reported.
- **D17 — Epics go in badge order, and issues go in sprint order (#389).** Epic groups go by the epic's badge: To do, Needs design, In progress, In review, Done. Epics with the same badge go by issue number. "Issues with no epic" stays last. Inside a group, issues follow the order saved in Raiden for the sprint, never their status. Issues the saved order does not name come after, in the GitHub project's order for a project sprint and in issue number order for any other. Until pull requests are read, or when they cannot be read, groups use the badge that labels and issue state give. **Why:** The lead asked for this order. Unfinished epics come first and finished ones last. The sprint's order is the priority the team already set, so sorting issues by status would hide it. **Refuted alternative:** Keep issue number order for groups and rows. Nothing would ever move on the page. It lost because an issue number says nothing about priority or progress.
- **The page reports its sprint data to the issue sheet the way Grooming does, with mayEdit false.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** The sheet follows the shell's repository and drops the data when the page closes. **Refuted alternative:** Wrap the rows in SheetScope.
- **Without the sprint filter, a hidden item counts only when its iteration names the current sprint; with the filter, every hidden item counts (hidden pull requests typed as such are now skipped, see the later entry).** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** The unfiltered read returns the whole project, and only the sprint's hidden issues belong in the note. **Refuted alternative:** Count every hidden item in the project.
- **The read asks for archived and unarchived items together with GitHub's item filter.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** Checked read-only on a real project with 3 archived closed issues; that project has no iteration field, so the filter tried was not a sprint filter. **Refuted alternative:** A second read of the archived items only.
- **Property tests use a small seeded generator under vitest.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** The repository has no property-testing library, and the story adds no dependency. **Refuted alternative:** Add fast-check.
- **Only an epic group with rows has a collapse control.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** AC5 and D10 speak of epic groups, and the last group has no epic to name the control after. **Refuted alternative:** Collapse the last group like the others.
- **store.Records gains QueryNewest, which reads one sort key prefix backwards in small pages.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** D7 reads each issue from its newest day and stops early, which the whole-partition Query cannot do. **Refuted alternative:** Query the whole updates partition once and filter in the handler.
- **The ancestor read ends a chain at a hidden issue without counting it.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** G7 counts the sprint's issues only, and D3 says a hidden issue is no failure. **Refuted alternative:** Add hidden ancestors to the note.
- **Any error, missing node or second page of closing pull requests fails the whole pull request read.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** A partial answer could show a wrong badge with no warning. **Refuted alternative:** Keep the badges of the issues that did answer.
- **The page keeps treating a GraphQL error as pull requests not read and adds no other check.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** Without the permission GitHub answered FORBIDDEN on two private repositories, and returned the pull requests on public ones. **Refuted alternative:** Read the App's permissions from GET /user/installations.
- **A change that the same engineer's later update displaced from the shown day is returned as the last change, under that shown day.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** The row must not say no change was reported when one was (385:AC3). **Refuted alternative:** Show it under its own saved date, which can be a day or two ahead of the lead's.
- **The page keeps the D8 and D10 choice of updates and uses the latest save among the shown day's engineers for freshness.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** A timestamp says when the server received the update, while the engineer's day still identifies the daily report. **Refuted alternative:** Reorder reports by receipt time, which would let a backfill replace today's report.
- **The sprint read skips a hidden item only when GitHub types it PULL_REQUEST; a REDACTED item still counts.** (a decision stub the verdict on sameera/raiden#390 confirmed). **Why:** is:issue could not be shown to keep hidden issues, and is:open is:issue was seen to drop them, so an unreadable REDACTED pull request may still be counted. **Refuted alternative:** Add is:issue to the page's sprint filter.

## Deviation Rationale

none

## Named-Test Results

- G1 — no named test result shown
- G2 — no named test result shown
- G3 — no named test result shown
- G4 — no named test result shown
- G5 — no named test result shown
- G6 — no named test result shown
- G7 — no named test result shown
- G8 — no named test result shown
- G9 — no named test result shown
- G10 — no named test result shown
- G11 — no named test result shown
- G12 — no named test result shown
- G13 — no named test result shown
- G14 — no named test result shown
- G15 — no named test result shown
- G57 — no named test result shown
- G58 — no named test result shown
- G59 — no named test result shown
- G16 — no named test result shown
- G17 — no named test result shown
- G18 — no named test result shown
- G19 — no named test result shown
- G20 — no named test result shown
- G21 — no named test result shown
- G22 — no named test result shown
- G48 — no named test result shown
- G49 — no named test result shown
- G50 — no named test result shown
- G51 — no named test result shown
- G52 — no named test result shown
- G53 — no named test result shown
- G54 — no named test result shown
- G55 — no named test result shown
- G23 — no named test result shown
- G24 — no named test result shown
- G25 — no named test result shown
- G26 — no named test result shown
- G27 — no named test result shown
- G28 — no named test result shown
- G29 — no named test result shown
- G30 — no named test result shown
- G31 — no named test result shown
- G32 — no named test result shown
- G33 — no named test result shown
- G34 — no named test result shown
- G35 — no named test result shown
- G36 — no named test result shown
- G56 — no named test result shown
- G37 — no named test result shown
- G38 — no named test result shown
- G39 — no named test result shown
- G40 — no named test result shown
- G41 — no named test result shown
- G42 — no named test result shown
- G43 — no named test result shown
- G44 — no named test result shown
- G45 — no named test result shown
- G46 — no named test result shown
- G47 — no named test result shown

## Waived Stories

none

## Deferred Scope

none
