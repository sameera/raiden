---
title: Active Sprint Epic Groups and Badges
aliases: [epic groups, status badge, in review, needs design, in progress]
touches: [active-sprint-page, active-sprint-updates, grooming-saved-order-display, github-sign-in, active-sprint-update-requests, active-sprint-carry-over, all-projects-active-sprint]
last_updated_by: "#472"
status: active
verification: verified
---

# Active Sprint Epic Groups and Badges

The Active Sprint page puts each listed issue, current or carried over, under the first epic above it. Every issue and epic carries one badge: To do, Needs design, In progress, In review or Done. Every epic shows its latest updates on one heading, in or out of the sprint, because engineers report on the epic.

## How It Works

The listed issues, current and carried over, decide which epics show. The epic may be closed, outside those sprints or in another repository. An epic that is itself listed heads its own group, even with no rows. In each place, issues with no epic sit in one last group. Groups start open, and only an epic group with rows can be collapsed.

A closed issue is Done. Otherwise an open, ready pull request that will close it gives In review. Otherwise the in-progress label or a closing draft gives In progress. Otherwise the needs-design label gives Needs design. Otherwise it is To do. Label case does not matter. Epics follow the same rules from their own state.

Groups go in that badge order, then by issue number. Within a sprint, rows follow its saved order, then the project's order or the issue number.

Pull requests load after the list. Until then open issues show a loading status. If the read fails, badges come from labels and the page says In review may be missing and offers Try again.

## Key Invariants

1. An epic in the current sprint or carried over shows as a group heading, never as a row, and at most once in the carry-over section and once among the current issues. When it shows in both, its updates show only among the current issues.
2. A listed issue's epic children are never listed because of it. Such an epic shows only when it is itself listed or heads a listed issue.
3. An epic's badge comes from its own state, labels and pull requests, never from its stories.
4. A merged or closed pull request never changes an open issue's badge.
5. A row's status never changes its order inside a group.
6. A partial pull request answer is never used for badges.
7. Carried issues show in their own section above the current sprint's issues. In a group there, rows go by sprint, the latest ended first.

## Integration Points

- [active-sprint-page](active-sprint-page.md) — these groups arrange the issues that page loads.
- [active-sprint-updates](active-sprint-updates.md) — one heading of each epic shows the epic's updates, and a collapsed group adds one picked update when its rows have any.
- [grooming-saved-order-display](grooming-saved-order-display.md) — rows inside a group follow the saved order of the sprint each came from, and the page never changes it.
- [github-sign-in](github-sign-in.md) — reading closing pull requests needs the App's read-only Pull requests permission.
- [active-sprint-update-requests](active-sprint-update-requests.md) — an issue's group decides whether the page asks for an update on it.
- [active-sprint-carry-over](active-sprint-carry-over.md) — carried issues use these groups and badges in a section of their own, and a carried epic heads a group there.
- [all-projects-active-sprint](all-projects-active-sprint.md) — each All Projects section groups and badges its issues by these rules, and its pull request read waits for the section's turn.

## Decision Log

### 2026-12-25 — #363 — Epics head the sprint's issues, and GitHub's state decides the badge
The same epic rule already picks epic icons elsewhere: GitHub's issue type, else a matching label. The first epic above an issue wins, and groups are not nested. A heading for an epic outside the sprint shows a badge and no updates, so the page never reports work outside the sprint. Refuted alternative: show updates on every heading.

- **Badges:** GitHub's own closing link covers closing words and manual links, so Raiden reads no pull request text. The two labels are fixed Nexus conventions. Refuted alternative: label names set in Settings, which no story asks for.
- **Permission:** the pull request read is separate, so a team that has not approved the permission still gets the list. Refuted alternative: fail the page, which would stop it for every team until approval.
- **Errors:** any error, missing answer or second page of closing pull requests fails the whole read, because a partial answer could show a wrong badge silently. Refuted alternative: keep the badges that did answer. Raiden checks no permission list, because GitHub refused private repositories without it and answered for public ones.
- **Order:** unfinished epics come first. The sprint's saved order is the team's priority. Refuted alternative: issue number order, which says nothing about progress.
- **Collapse:** only an epic group with rows collapses, since the last group has no epic to name the control.
- **Build order:** badges were built after the epic groups, which add the headings that carry them. Refuted alternative: build both side by side.

### 2026-12-26 — #408 — Every epic heading shows the epic's updates
A heading outside the sprint had a badge and no updates, so that the page never reported work outside the sprint. This reverses that choice from #363, because engineers now report on the epic and often only its stories are in the sprint. The sprint's issues still decide which epics show. Refuted alternative: show an outside epic's update only when one is saved, and never say that it is missing or late. The stories are now silent, so nobody would see that a whole epic has no report.

### 2026-12-26 — #414 — Carried issues join the same groups, after the current rows
The lead wants one view of open work, and engineers report on the epic whichever sprint its stories came from. So carried issues use the same groups, badges and headings. Refuted alternative: a separate carried-over section above the groups, as in Grooming. It splits one epic into two places and repeats its updates.

- **Row order:** the latest ended sprint comes first, because its work is the most likely to be active. Refuted alternative: the oldest first, as in Grooming's band, which puts the most neglected issues between the current rows and last sprint's work.
- **Group order:** it does not change, so an initiative's heading can still repeat above epics that are not next to each other.

### 2027-01-02 — #458 — Reciprocal link from all-projects-active-sprint
The new all-projects-active-sprint page names this page as a neighbour, so this page names it back.

### 2027-01-02 — #472 — Carried issues are grouped apart from the current ones
Carried issues now have their own section above the current sprint's issues, and each place groups its issues by epic. This reverses the #414 choice of one group for each epic with the current rows first. Given up: one place for each epic, and current rows before carried ones. An epic is still never a row. Refuted alternative: keep one group for each epic, which makes the lead look through every group to find late work.

- **Updates:** a heading in both places shows its updates only among the current issues, so they never repeat. An initiative's heading follows the same rule.
- **Row order:** in the section, the latest ended sprint still comes first under each epic.
