---
title: Active Sprint Epic Groups and Badges
aliases: [epic groups, status badge, in review, needs design, in progress]
touches: [active-sprint-page, active-sprint-updates, grooming-saved-order-display, github-sign-in, active-sprint-update-requests]
last_updated_by: "#408"
status: active
verification: verified
---

# Active Sprint Epic Groups and Badges

The Active Sprint page puts each sprint issue under the first epic above it. Every issue and epic carries one badge: To do, Needs design, In progress, In review or Done. Every epic heading shows a badge and the epic's latest updates, in or out of the sprint, because engineers report on the epic.

## How It Works

The sprint's issues still decide which epics show. The epic may be closed, outside the sprint or in another repository. An epic in the sprint heads its own group, even with no rows. Issues with no epic sit in one last group. Groups start open, and only an epic group with rows can be collapsed.

A closed issue is Done. Otherwise an open, ready pull request that will close it gives In review. Otherwise the in-progress label or a closing draft gives In progress. Otherwise the needs-design label gives Needs design. Otherwise it is To do. Label case does not matter. Epics follow the same rules from their own state.

Groups go in that badge order, then by issue number. Rows follow the sprint's saved order, then the project's order or the issue number.

Pull requests load after the list. Until then open issues show a loading status. If the read fails, badges come from labels and the page says In review may be missing and offers Try again.

## Key Invariants

1. An epic in the sprint shows once, as a group heading and never as a row.
2. A sprint issue's epic children outside the sprint are never listed.
3. An epic's badge comes from its own state, labels and pull requests, never from its stories.
4. A merged or closed pull request never changes an open issue's badge.
5. A row's status never changes its order inside a group.
6. A partial pull request answer is never used for badges.

## Integration Points

- [active-sprint-page](active-sprint-page.md) — these groups arrange the issues that page loads.
- [active-sprint-updates](active-sprint-updates.md) — every epic heading shows the epic's updates, and a collapsed group adds one picked update when its rows have any.
- [grooming-saved-order-display](grooming-saved-order-display.md) — rows inside a group follow the current sprint's saved order, and the page never changes it.
- [github-sign-in](github-sign-in.md) — reading closing pull requests needs the App's read-only Pull requests permission.
- [active-sprint-update-requests](active-sprint-update-requests.md) — an issue's group decides whether the page asks for an update on it.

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
