---
title: Grooming Carry-over Band
aliases: [carry-over band, carried over, carried issue, carry count, carry group, ended sprint with open issues]
touches: [grooming-sprint-bands, milestone-sprint-placement, grooming-milestone-headers, grooming-sprint-moves, grooming-issue-lookup, all-projects-view, grooming-saved-order-display, active-sprint-carry-over]
last_updated_by: "#472"
status: active
verification: verified
---

# Grooming Carry-over Band

Grooming shows the open issues of every sprint that ended before today in one collapsible band at the top of the band view. The band shows them whether "Hide completed iterations" is on or off, so unfinished work stays in view while the lead plans. Inside the band, issues are grouped by the milestone their sprint belonged to, then by sprint.

## How It Works

A sprint is carried when its end date is before today and at least one issue shows in it. A carried sprint gets no band of its own, whatever the switch says. An ended sprint with no issue follows the switch as before.

The band sits above every milestone header and sprint band, and its goal column holds only its header. Groups follow the milestone the Timeline places each sprint under, so a closed milestone keeps its sprints. Groups go by due date, with "No milestone" last. A milestone that is not yet due keeps its own header for its current sprints.

The header is a toggle button. Enter and Space toggle it, and it reports whether the band is expanded. This browser remembers the collapsed state for every repository. The first load starts expanded. While collapsed, the band still shows the ended sprint that holds a found row. It also shows the sprint of a loaded issue whose exact number is in the filter, when that issue shows nowhere else.

The header always shows a count. With a text filter on, the count covers matching issues and their descendants, not parents shown only as context.

A lead moves an issue out to a sprint band or the side sheet. The band takes no drop from outside.

## Key Invariants

1. Every open issue whose sprint ended before today shows in the band, with "Hide completed iterations" on or off.
2. Each carried issue shows exactly once on the page.
3. When no ended sprint holds an issue, no band and no empty header are drawn.
4. A sprint whose end date is today or later never shows in the band.
5. An ended sprint takes a dropped row only from its own rows, as a reorder.
6. The band adds no GitHub write.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the band sits above the sprint bands and takes the ended sprints that still hold issues out of them.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the band groups sprints by the Timeline's form of the placement rule, which counts closed milestones.
- [grooming-milestone-headers](grooming-milestone-headers.md) — a milestone not yet due keeps its header for its current sprints, while the band shows its ended sprints under its name.
- [grooming-sprint-moves](grooming-sprint-moves.md) — a carried issue leaves the band by a drag or an Alt+Shift move; Alt+Shift+Down goes to the first shown sprint band.
- [grooming-issue-lookup](grooming-issue-lookup.md) — the band, while collapsed, still shows the ended sprint that holds a found row.
- [all-projects-view](all-projects-view.md) — All Projects applies the carry-over rule inside each origin.
- [grooming-saved-order-display](grooming-saved-order-display.md) — a saved row order for an ended sprint still applies to its rows inside the band.
- [active-sprint-carry-over](active-sprint-carry-over.md) — the Active Sprint page lists the same open issues in a section at its top, grouped by epic instead of by milestone.

## Decision Log

### 2026-12-16 — #324 — One band above the plan for ended sprints that still hold open issues
Grooming hid completed sprints even when they held open issues, so unfinished work dropped out of view while the lead planned. A carried sprint leaves the main bands with the switch on or off, so each issue shows once. The band sits above the first milestone header, because the carried work belongs to no current milestone. It groups by the Timeline's placement, because milestones are often closed once due, and Grooming's open-only rule would name the wrong release. The collapsed state lives in the host's preference store, so the same code works in the extension and the web view. The count follows the text filter and leaves out context parents, because those rows do not match. The band refuses drops, because moving work back into an ended sprint is never planning, and a refused drop keeps the count from rising. Trade-off: a carried sprint's goal and objectives are not shown, and one milestone name can show twice. Refuted alternatives: keep ended sprints in their own bands with the switch off and copy their issues into the band, which shows each issue twice; group by Grooming's open-only rule, which is simpler but puts a closed milestone's sprints under another milestone; allow drops into ended sprints, which lets work be carried back into the past.

### 2026-12-19 — #312 — A collapsed band still shows the sprint of a typed number
A found row, which grooming-issue-lookup records, must show even when its sprint sits in this band and the lead collapsed it. So a collapsed band now shows only that sprint, and the lead's saved collapsed state does not change. A loaded issue whose number is typed gets the same treatment when this band is its only place. The new grooming-issue-lookup page names this page as a neighbour, so this page names it back. Refuted alternative: expand the whole band while the number is in the box. It lost because it shows every carried sprint to reveal one row.

### 2026-12-19 — #337 — Reciprocal link from all-projects-view
The all-projects-view page names this page as a neighbour, so this page names it back.

### 2026-12-25 — #363 — Reciprocal link from grooming-saved-order-display
The link about saved row order moved from grooming-band-order to the page that now says how an order applies.

### 2026-12-26 — #414 — Reciprocal link from active-sprint-carry-over
The new active-sprint-carry-over page names this page as a neighbour, so this page names it back. The band and its rules do not change.

### 2027-01-02 — #472 — Active Sprint now has a carry-over section too
This band does not change. Only the line about the Active Sprint page does, because that page now shows its carried-over issues in a section at its top, grouped by epic. Refuted alternative: none.
