---
title: Active Sprint Carried-over Issues
aliases: [carried over from, carried issues on active sprint, unfinished work from earlier sprints, hidden issues from ended sprints]
touches: [active-sprint-page, grooming-carry-over-band, active-sprint-groups]
last_updated_by: "#472"
status: active
verification: verified
---

# Active Sprint Carried-over Issues

The Active Sprint page also lists every open issue whose sprint ended before today, so a lead sees all open sprint work in one place. They show in a section headed "Carried over", above the current sprint's issues, and each says "Carried over from" and its sprint's name. These are the issues in Grooming's carry-over band.

## How It Works

Issues carried over are read from the linked project's open items when it supplies sprints, and otherwise from the saved assignments. Nothing extra is read when no sprint has ended. The answers are joined by issue, and Grooming's placement rule runs once over them. An issue that both reads return keeps the copy from the current sprint's read.

The words "Carried over from" show beside the issue's reference, on a row, an epic heading or an initiative heading. On a narrow screen they take their own line on a row or an epic heading. They are not a badge. The issue sheet names the same sprint.

Hidden issues that GitHub reports from ended sprints have their own note, which says that they may be closed. The current sprint's note keeps its own count.

The section also shows when no sprint is current or the current sprint is empty. With no carried issue, the page shows no section and no empty heading.

## Key Invariants

1. An issue is marked as carried over only when it is open and Grooming's placement rule puts it in a sprint that ended before today.
2. An epic or initiative heading has the mark only when that epic or initiative is itself carried over, never because of the rows below it.
3. An issue whose iteration names the current sprint or a later one is never shown as carried over, whatever older sprint Raiden saved for it.
4. A closed issue from an ended sprint is never listed.
5. If the carried issues cannot be read, the page shows no issue from any sprint.
6. The number of carried issues and the age of their sprints have no limit.
7. The section holds every carried issue and no other issue. The epics and initiatives that head its groups need not be carried over themselves.

## Integration Points

- [active-sprint-page](active-sprint-page.md) — carried issues show above that page's current issues, and share its access question, failure message and Try again.
- [grooming-carry-over-band](grooming-carry-over-band.md) — both show the same open issues from ended sprints, by the same placement rule.
- [active-sprint-groups](active-sprint-groups.md) — the section groups carried issues under their epics by these rules, apart from the current issues.

## Decision Log

### 2026-12-26 — #414 — Open work from ended sprints is read once, joined, and named in words
A linked project's ended sprints and their closed issues grow without limit, but its open issues do not grow with age. Grooming builds its band from the same open issues, so the two pages agree. Refuted alternative: one read for each ended sprint, filtered by its name. Every past sprint would add a request and bring back all its closed issues.

- **Join before placing:** an issue can move between two reads. Refuted alternative: list the two answers separately and remove duplicates when drawing, which can lose an issue that moved into the current sprint in between.
- **Mark:** each issue has one status badge, and being late is not a status. Refuted alternative: a coloured pill beside the badge, which is easier to spot but reads as a second status.
- **Heading marks:** a mark on a heading because of its rows would make a false claim about the epic.
- **Hidden issues:** the page cannot tell whether a hidden issue from an ended sprint is still open, so it does not call it carried over. Refuted alternative: say nothing, which makes a list with a known gap look complete.
- **Backlog project without sprints:** the page asks that project only which issues it holds. Reading every sprint value and then dropping it would use much of GitHub's rate limit.
- **Accepted costs:** the page also reads open project issues that it does not list. Without a linked project, the read grows with every ended Raiden sprint. With no project and more than 1,000 open issues, the page can list a carried issue that Grooming's search leaves out.
- **Known limits, left open on #419:** an issue in more than 50 GitHub projects can fail the list. In rare cases a hidden issue from an ended sprint is still counted in the current sprint's note.

### 2027-01-02 — #472 — Carried issues get a section of their own at the top
A lead who wanted only the late work had to look through every epic group. The section puts that work first. This reverses the #414 choice, which refused a section because it splits one epic into two places and repeats its updates. The split is now accepted, and the updates still show once. Refuted alternative: keep carried rows inside the epic groups, after the current rows, which keeps each epic in one place but hides the late work.

- **Shared by both pages:** one list draws the section and the current issues, for one repository and for each All Projects section. Refuted alternative: split inside the existing epic list, which would have changed both pages at once, before the All Projects story was built.
- **Accepted cost:** an epic or initiative with work in both places has two headings.
