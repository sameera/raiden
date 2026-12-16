---
title: Grooming Milestone Headers
aliases: [milestone headers, milestone header, no milestone separator, milestone due date]
touches: [grooming-sprint-bands, grooming-github-links, grooming-milestone-create, milestone-sprint-placement, sprint-milestone-choice, grooming-carry-over-band]
last_updated_by: "#324"
status: active
verification: verified
---

# Grooming Milestone Headers

In the Grooming band view, the sprint bands sit under headers for the milestones that contain them. A header shows the milestone and links to its edit page in GitHub. Sprints under no milestone sit after a "No milestone" separator.

## How It Works

Sprints sort by date. Each sprint sits under the milestone that milestone-sprint-placement gives it: the lead's choice first, then the dates. Sprints under no milestone have no header, and a "No milestone" separator marks where they start. Milestones with no due date come after the last sprint band.

A header shows the title, due date, first sprint's start, description and a link to edit the milestone in GitHub.

## Key Invariants

1. A milestone header and the "No milestone" separator never take a dropped row. They take a dropped sprint, as sprint-milestone-choice states.
2. A sprint sits under at most one milestone header.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the headers group the sprint bands by milestone in the goal column.
- [grooming-github-links](grooming-github-links.md) — each header links to the milestone's edit page in GitHub, in a new tab under the same link rules.
- [grooming-milestone-create](grooming-milestone-create.md) — a milestone created from Grooming gets its header at once, under these rules.
- [milestone-sprint-placement](milestone-sprint-placement.md) — the headers place sprints by the rule that page states, which the Timeline shares, with open dated milestones as the only candidates.
- [sprint-milestone-choice](sprint-milestone-choice.md) — a header, or any sprint band under it, is a drop target for a dragged sprint, and "No milestone" is one too.
- [grooming-carry-over-band](grooming-carry-over-band.md) — a milestone not yet due keeps its header for its current sprints, while the band shows its ended sprints under its name.

## Decision Log

### 2026-11-28 — #136 — split from grooming-sprint-bands
Epic #136 added the side sheet's layout to grooming-sprint-bands and put that page over the 400-word cap. How sprints sit under milestones is read on its own, so it moved here unchanged. The link to grooming-github-links moved with it, because the only link the band page had was on a header. The grooming-sprint-bands Decision Log keeps the earlier reasons. Refuted alternative: none.

### 2026-12-06 — #214 — Reciprocal link from grooming-milestone-create
A milestone created from Grooming joins the loaded milestones, so its header appears without a reload and sprints sit under it by the rules on this page, which grooming-milestone-create records.

### 2026-12-06 — #226 — Closed milestones get no header
Closed milestones showed as headers and pulled sprints under releases that were already finished, so the plan showed work as open when it was done. The band view now leaves closed milestones out, with or without a due date, and places sprints only under open ones. Refuted alternative: none.

### 2026-12-11 — #264 — Reciprocal link from milestone-sprint-placement
Grooming now places sprints through the one rule the Timeline also uses, which milestone-sprint-placement records. Grooming's result is unchanged: only open milestones with a due date take sprints, and closed milestones get no header.

### 2026-12-14 — #311 — Headers follow the lead's choice, and a header takes a sprint drop
A sprint now sits under the milestone the lead chose, and the dates decide only when no choice applies. A header and the group under it take a dragged sprint, so a lead does not scroll to a thin header line for every move. Refuted alternative: only the header takes the drop. It is simpler. It lost because a milestone's header can be off screen while its sprints are in view.

### 2026-12-16 — #324 — Reciprocal link from grooming-carry-over-band
A milestone that is not yet due keeps its header above its current sprints, while the carry-over band shows its ended sprints' issues under its name, which grooming-carry-over-band records.
