---
title: Issue History Tab
aliases: [history tab, issue history, update history, no update day, gap day, day list, no updates yet]
touches: [issue-sheet-tabs, daily-update-reading, update-next-steps, issue-remaining-chart, issue-sheet-relations, daily-update-access]
last_updated_by: "#393"
status: active
verification: verified
---

# Issue History Tab

The History tab of the Issue View sheet lists every update saved on the issue, by day, newest day first, with each next step and its ETA. In the current sprint it also lists the weekdays on which nobody saved an update.

## How It Works

The history is read when the lead first opens the tab for the shown issue. The answer stays with the open sheet. Moving to another issue, Back, closing the sheet or a change of signed-in person drops it.

An update sits under the date the engineer gave it. An update dated one or two days ahead sits under today and shows its own date. Engineers on one day go in name order. The lead's date is fixed when the read starts. No save time shows.

The tab takes the issue's sprint from the sheet's Sprint fact. In the current sprint, "No update" days run from the sprint's first day to today, or to the day the issue closed. While the sprint is loading or not known, the tab says so and still lists the updates. A closed issue whose closing day is not known gets no "No update" day.

## Key Invariants

1. Every update the read returns shows exactly once. Its words and next step show as plain text, character for character as saved.
2. "No update" never shows on a Saturday or Sunday, outside the current sprint, after the day the issue closed, or while the sprint is not known.
3. A day on which every update is marked no change says "No change" and still lists each update.
4. "No updates yet" shows only after a successful read found none.
5. When the history cannot be read or is too long, the tab says so, offers Try again and shows no updates, days or chart. When the person is not a member of the issue's public repository, the tab says what access to ask for instead, with no Try again. The other tabs still work.
6. An answer for an earlier issue, person or attempt never shows.
7. A change between column and overlay keeps the answer and sends no new request.

## Integration Points

- [issue-sheet-tabs](issue-sheet-tabs.md) — History is the sheet's fourth tab, and opening it starts the read.
- [daily-update-reading](daily-update-reading.md) — the tab shows the one answer that the history read returns.
- [update-next-steps](update-next-steps.md) — the top of the tab names each engineer's unfinished step by those rules.
- [issue-remaining-chart](issue-remaining-chart.md) — the chart sits above the day list and uses the same updates and sprint.
- [issue-sheet-relations](issue-sheet-relations.md) — "No update" days and the chart use the sprint behind the Sprint fact, so the two always agree.
- [daily-update-access](daily-update-access.md) — this rule can refuse the history, and the tab then shows the shared explanation.

## Decision Log

### 2026-12-25 — #364 — The history is read on opening the tab, and gaps follow the Sprint fact
The Active Sprint page shows only the latest update, so a lead could not see whether an issue moved steadily or its ETA slipped. Most openings of the sheet never look at the history, so the read waits for the tab. Refuted alternative: read when the sheet opens, which fetches a whole history for every issue opened.

- **Dates ahead:** one or two days ahead counts as today, as on the Active Sprint page. Refuted alternative: list such an update above today. The same update would then read as today's on one page and tomorrow's on the other.
- **Gap days:** "No update" claims that nobody reported, so it must not rest on a guess about the sprint. Refuted alternative: the backend returns the sprint with the history, which repeats a rule the page already applies.
- **Accepted costs:** an update saved while the issue stays open does not show until the lead opens the issue again. An issue added in mid-sprint shows "No update" for the sprint's earlier weekdays. An epic shows it on days when only its stories moved.

### 2026-12-25 — #393 — A person who is not a member sees what access to ask for
On a public repository only members may read the history. The tab shows the same text as the Active Sprint page, from one place, so the two cannot drift apart. There is no Try again, because that suggests a fault that may pass. A person who has just been given a role opens the issue again. The text names both ways to get access, so the tab does not need to know who owns the repository. Refuted alternative: show only the sentence that fits the owner. The refusal would then have to carry the kind of owner.
