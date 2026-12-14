---
title: Grooming Sprint Progress
aliases: [current sprint, sprint progress, progress bar, glow]
touches: [grooming-sprint-bands, timeline-milestone-status, raiden-project]
last_updated_by: "#291"
status: active
verification: verified
---

# Grooming Sprint Progress

In the Grooming band view, the current sprint's whole band, including its issue rows, carries a glow. Unless the repository is on a Raiden Project, its card carries a progress bar showing the closed share of all the sprint's issues in GitHub. The bands never wait for it.

## How It Works

The current sprint is the one whose dates contain today, the earliest start winning. Its band carries the glow, and, when the repository is not on a Raiden Project, its card carries a progress bar: the closed share of all its issues in GitHub, open and closed. On a Raiden Project nothing is read for progress. Try again first asks the backend whether the repository is on a Raiden Project, and reads progress only after a clear "not on" answer.

The bands show once the backlog and the sync answer. The current sprint's card shows that progress is loading, then the bar, or a failure with a Try again that reads only progress again. Progress asks GitHub for only this repository's items in the current sprint. It falls back to reading every item when the field or the sprint name cannot be used in GitHub's filter.

## Key Invariants

1. At most one band carries the glow; only its card carries the progress bar.
2. A progress failure never fails the band view.
3. On a Raiden Project no card shows a progress bar, and progress sends no GitHub project read.

## Integration Points

- [grooming-sprint-bands](grooming-sprint-bands.md) — the current sprint's band shows the glow, and its card shows the progress bar.
- [timeline-milestone-status](timeline-milestone-status.md) — the Timeline finds the current sprint by the same rule, and marks a milestone In progress when that sprint is placed under it.
- [raiden-project](raiden-project.md) — on a Raiden Project the current sprint keeps its glow, and no card shows a progress bar.

## Decision Log

### 2026-11-28 — #136 — split from grooming-sprint-bands
Epic #136 added the side sheet's layout to grooming-sprint-bands and put that page over the 400-word cap. The current sprint's progress is read on its own, so it moved here, with the loading and failure behaviour the #127 entry on that page records. The grooming-sprint-bands Decision Log keeps the earlier reasons. Refuted alternative: none.

### 2026-12-11 — #264 — Reciprocal link from timeline-milestone-status
The Timeline uses this page's definition of the current sprint to decide which milestone is In progress, which timeline-milestone-status records. The glow and the progress bar are unchanged.

### 2026-12-13 — #291 — No progress bar on a Raiden Project
Progress is counted only from a GitHub project, so on a Raiden Project the bar would read "0 of 0 closed" even for a sprint that holds issues. This reverses the rule that the current sprint's card always shows its progress. Try again is the one project read that does not follow a fresh sync, so it repeats the choice read first. Refuted alternative: count progress from the moves saved in Raiden. It gives a real figure, but it needs a new read of closed issues.
