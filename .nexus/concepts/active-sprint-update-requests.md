---
title: Active Sprint Update Requests
aliases: [no updates since, stale update, late update, missing update, report on the epic, which issue to name]
touches: [active-sprint-updates, active-sprint-groups, daily-updates]
last_updated_by: "#472"
status: active
verification: verified
---

# Active Sprint Update Requests

The Active Sprint page asks for progress once for each epic, on the epic's heading. An issue under an epic is never flagged. An open epic, or any other open issue, with an old update is flagged with "No updates since".

## How It Works

An issue under an epic with none saved says nothing. An epic heading, or any other issue, with none saved says "No updates yet". An epic is asked in or out of the sprint. An initiative in the current sprint or carried over is asked too, even above an epic that has reported. Any other initiative is not read.

An open epic, an open initiative in the current sprint or carried over, or an open issue with no epic is flagged when more than 26 weekday hours have passed since the newest save on its latest day. Its updates then sit under "Last update". Weekends in the lead's time zone do not count. An update with no save time counts from the end of its saved date. An old update on an issue under an epic shows its save time and no warning.

The published daily updates page tells engineers to name the first epic above the story, with that epic's own repository and number. Naming the story too is optional. An issue with no epic is named itself.

## Key Invariants

1. An issue under an epic, open or closed, never says "No updates yet" or "No updates since".
2. A closed issue or epic is never flagged.
3. Nothing is flagged or said to have no updates while updates load, after their read failed, or when the person may not read updates of the issue's repository.
4. An epic or initiative with a heading both in the carry-over section and among the current issues is asked only on the heading among the current issues.

## Integration Points

- [active-sprint-updates](active-sprint-updates.md) — that page's saved updates and save times decide whether a message shows.
- [active-sprint-groups](active-sprint-groups.md) — an issue in an epic's group is never asked, and one in the last group is.
- [daily-updates](daily-updates.md) — a save already accepts an epic, and the published page tells engineers to name it.

## Decision Log

### 2026-12-26 — #408 — Engineers report on the epic, so only its heading asks
This page is split from active-sprint-updates, which keeps what each update shows. An engineer with several small stories in one epic had to write several updates to clear the messages. The heading now asks once for the whole epic. This reverses the #363 reasoning that each issue owes a daily update. Refuted alternative: keep rows silent only while the epic's own update is fresh. Story updates are optional in every case, and one late epic would bring all the messages back.

- **Epics outside the sprint:** their headings ask too. Refuted alternative: show an update there only when one is saved. With the stories silent, nobody would see that a whole epic has no report.
- **No epic, and initiatives:** these stay as they were, because nothing above them can carry the report. Refuted alternative: keep an initiative silent when it has epics below it. A team that puts an initiative in the sprint has made it a sprint issue.
- **Which rows ask:** the group decides, so rows and headings cannot disagree. Refuted alternative: look for the epic again for each row.
- **History tab:** it still lists "No update" days for a story, because they stay true of that story. Refuted alternative: hide them on stories under an epic, which also hides real gaps.
- **Published page:** the epic can be in another repository, and that repository decides who may save and read. The story's repository with the epic's number would fail or save on the wrong issue.
- **Accepted costs:** the lead no longer sees which story is quiet. An epic reported only through its stories says "No updates yet". When GitHub does not show the lead an epic, its stories still ask. An engineer who cannot write to the epic's repository cannot save on the epic.

### 2026-12-26 — #414 — Carried work is asked for updates like current work
A carried epic, a carried initiative and a carried issue with no epic are still open work, so each is asked. A carried issue under an epic stays silent, because the epic's heading asks. The accepted cost is that old forgotten issues with no epic also show a missing or late message. Refuted alternative: none.

### 2027-01-02 — #472 — An epic with two headings is asked once
An epic can now have a heading in the carry-over section and another among the current issues. The missing or late message goes with the updates, so it shows only among the current issues. When the epic shows only in the section, the message shows there. Refuted alternative: show the message on both headings, which asks twice for one report.
