---
title: "Close Record: Engineers report progress on the epic, not on each story"
epic: "#408"
feature: "Active Sprint"
date: 2026-12-26
nexus_version: 1.47.0
analyze: ran 2026-12-26 @ 5a441e42bc188e0f809857d38ff2fcc636e368c9
record: "#411"
record_hash: 6d15282a51facac4fbd0bda8b4984f6f9645efdad91761104af1d6de26bd2e0a
range:
  - repo: sameera/raiden
    pr: 412
    base: d9790eeea835c1e293fa65036aeb926b2f51e158
    head: 1eff2722df40c0d24c4cb25e5b149382349ab916
story_ranges:
  - story: "#409"
    ranges:
      - { repo: sameera/raiden, pr: 412, base: d9790eeea835c1e293fa65036aeb926b2f51e158, head: 1eff2722df40c0d24c4cb25e5b149382349ab916 }
  - story: "#410"
    ranges:
      - { repo: sameera/raiden, pr: 412, base: d9790eeea835c1e293fa65036aeb926b2f51e158, head: 1eff2722df40c0d24c4cb25e5b149382349ab916 }
landed_check:
  - story: "#409"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 412, result: unchanged }
  - story: "#410"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 412, result: unchanged }
---

# Close Record: Engineers report progress on the epic, not on each story

## Key Decisions

- **D1 — Every epic heading shows the epic's latest updates (#411).** The page reads updates for outside epics together with the sprint's issues, and all epic headings follow the same rules. "Latest" means the updates of the latest day, one for each engineer, plus the last change when that day has none. Success metric 2 of #408 is met by the heading for the latest day and by the epic's History tab, which opens over the page, for older updates. **Why:** Engineers will report on the epic, and often only its stories are in the sprint. #409 asks for the latest update, shown the same way as for an epic in the sprint. The sprint's issues still decide which epics appear. **Refuted alternative:** Show an outside epic's update only when one is saved, and never say that it is missing or late. It asks less of epics that nobody planned into the sprint. It lost because the stories are now silent, so nobody would see that a whole epic has no report.
- **D2 — An outside epic's repository follows the recorded refusal and failure rules (#411).** When an outside epic's repository refuses the person, the heading says "Updates are not shown" and the page's one note names the repository. When its read fails for any other reason, all updates are hidden and Try again is offered. **Why:** One rule for the whole read keeps a partly loaded page from looking complete. The note gives the reason for "Updates are not shown", so it must cover the headings too. **Refuted alternative:** Let a failed read of an outside epic's repository hide only that heading's updates. It keeps the sprint's own updates on screen. It lost because it needs a second kind of failure and retry, and #393 already refused to show whatever succeeded.
- **D3 — A row under an epic never asks for an update (#411).** Such a row says neither "No updates yet" nor "No updates since", whether it is open or closed. An old update shows with its save time and without the "Last update" label, which belongs to the late message. "Updates are not shown" stays. "Last change" and "No change has been reported" also stay, because they describe an update that was saved. A collapsed group with no story update and no refused story adds nothing. **Why:** The heading asks once for the whole epic. A second request on each row is what #408 removes. **Refuted alternative:** Keep rows silent only while the epic's own update is fresh. It would point to the quiet stories when the epic is late. It lost because #410 makes story updates optional in every case, and one late epic would bring all the messages back.
- **D4 — Issues with no epic, and initiatives in the sprint, stay as they are (#411).** An issue with no epic keeps both messages. An initiative in the sprint keeps its updates and both messages, above its epics' groups or at the head of its own group. An initiative outside the sprint shows no updates and is not read. An initiative's header belongs to the initiative and not to the epic group below it, so success metric 1 does not cover it. **Why:** Nothing above these issues can carry the report for them. #408 changes epic headings and the issues under them only. **Refuted alternative:** Keep an initiative's header silent when it has epics below it. It removes a request that the epics may already answer. It lost because a team that puts an initiative in the sprint has made it a sprint issue, and no criterion asks for the change.
- **D5 — The History tab does not change (#411).** A story's History tab still says "No updates yet" when it has none, and still lists its "No update" weekdays in the current sprint. **Why:** #408 covers what the Active Sprint page asks for. The tab is a record that the lead chooses to open, and what it says stays true of that story. **Refuted alternative:** Hide "No update" days on stories under an epic. It would match the new practice. It lost because it also hides real gaps on stories that engineers do report on, and no criterion asks for it.
- **D6 — The published page tells engineers to name the epic (#411).** The page says to name the first epic above the story, whether or not that epic is in the sprint, and that one update there is enough. Naming a story as well is optional. An issue with no epic is named itself. The epic's own repository and number are sent, because that repository decides who may save and who may read. **Why:** Engineers and the authors of stand-up tools read this page. An epic can be in another repository, so the story's repository with the epic's number would fail or save on the wrong issue. **Refuted alternative:** none
- **headingsAndIssues (sprint issues plus outside heading epics) feeds the pull request read, the updates read and the "not shown" note.** (a decision stub the verdict on sameera/raiden#412 confirmed). **Why:** One list keeps the headings on the page and the issues read for them from drifting apart. **Refuted alternative:** Build a separate list of outside epics for the updates read alone.
- **A row asks only when its group has no epic (group.epic === null); Updates takes an asked flag that headings and initiative headers leave on.** (a decision stub the verdict on sameera/raiden#412 confirmed). **Why:** The group already says whether an epic is above the issue, so the rows and the headings cannot disagree. **Refuted alternative:** Walk each row's parent chain again inside the row.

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

## Waived Stories

none

## Deferred Scope

none
