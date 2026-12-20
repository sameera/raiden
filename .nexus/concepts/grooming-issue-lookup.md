---
title: Grooming Issue Lookup
aliases: [find issue by number, number lookup, found issue, found row, lookup message, closed mark, global search]
touches: [grooming-backlog-view, live-backlog, live-backlog-rows, grooming-sprint-bands, grooming-sprint-assignments, grooming-side-sheet, grooming-carry-over-band, issue-reference-display, all-projects-view]
last_updated_by: "#337"
status: active
verification: verified
---

# Grooming Issue Lookup

When the lead types an issue number in the Grooming filter and no row or crumb on screen has that number, Grooming reads that issue from GitHub as the signed-in lead and shows it as a found row. The found row is for reading only and lasts only while the number stays in the box. A failed lookup shows one message above the backlog, and the loaded rows stay usable.

## How It Works

The text asks for a number when, after spaces and one leading "#" are removed, only digits are left. A lookup runs only after the backlog load and the sync succeeded, and only when no issue of the current repository on screen has that exact number. A parent crumb counts as on screen. After a short pause in typing, Grooming sends one read as the lead. It reads no parents, so the found row has no crumb.

The found issue goes where a loaded issue would go: its sprint's band, or the side sheet when it has no sprint or an unknown one. Its row sits first there. A band the hide switches hide shows while it holds the found row.

A closed found row keeps its type icon, adds a closed mark and color, and a screen reader reads it as closed.

A missing issue, a pull request or a refused read says "not found, or you cannot read it", with no Try again. Any other failure names its cause and offers Try again, which repeats only the lookup.

## Key Invariants

1. A lookup reads GitHub only as the signed-in lead and sends nothing to Raiden's backend.
2. A found row cannot be dragged, moved by keyboard or given an item menu, and it causes no write.
3. A found issue never changes band counts, the empty-band check, sprint progress, the saved order or the saved backlog.
4. Clearing or changing the text removes the found row, its shown band and any lookup message.
5. An answer for earlier text, an earlier repository or an earlier signed-in person never shows, whether it is a success or a failure.
6. Showing a hidden band for a found row never changes the saved state of either hide switch.
7. A found issue never repeats an issue already on screen.

## Integration Points

- [grooming-backlog-view](grooming-backlog-view.md) — the filter's text starts the lookup, and loaded rows that match the text still show beside the found row.
- [live-backlog](live-backlog.md) — the lookup waits for the backlog load and reads GitHub through the same gateway, as the signed-in lead.
- [live-backlog-rows](live-backlog-rows.md) — a found row looks like a loaded row, but it takes no drag, keyboard move or menu.
- [grooming-sprint-bands](grooming-sprint-bands.md) — a band the hide switches hide shows while it holds the found row.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — the found issue is placed by the same rule that places a loaded issue.
- [grooming-side-sheet](grooming-side-sheet.md) — a found issue with no sprint or an unknown sprint shows first in the side sheet.
- [grooming-carry-over-band](grooming-carry-over-band.md) — a collapsed carry-over band still shows the ended sprint that holds the found row.
- [issue-reference-display](issue-reference-display.md) — a found row shows its reference by that rule, and a closed one adds a closed mark beside its type icon.
- [all-projects-view](all-projects-view.md) — All Projects does not run the lookup, and a typed number matches loaded issues only.

## Decision Log

### 2026-12-19 — #312 — A typed number finds an issue the backlog did not load
A lead who knows an issue's number could not reach a closed issue, or an issue outside the loaded backlog, from Grooming. Now a number with no exact match on screen is read from GitHub after a short pause, because without the pause each keystroke would send its own read. The read is one request as the signed-in lead, so GitHub's access rules decide what the lead sees, and no issue title goes to Raiden's backend. The found issue is placed by the loaded issues' sprint rule, so it cannot land where a loaded issue would not. The found row is drawn beside each band's rows, not inside the loaded backlog, so counts, order, drags, progress and the saved backlog cannot hold it. A closed row keeps its type icon, because the type must stay readable and color alone is not accessible. GitHub answers the same way for a missing issue and one the lead cannot read, so both get one message with no Try again. Answers for text that has changed are dropped. Trade-off: retyping a number reads it again, and the lead cannot tell a missing issue from a private one. Refuted alternative: look the issue up through Raiden's backend with the installation token. It lost because it sends issue titles to the backend and could show issues the lead cannot read. Refuted alternative: run the lookup only on Enter. It sends fewer reads, but the box does not ask for Enter today.

### 2026-12-19 — #337 — Reciprocal link from all-projects-view
The all-projects-view page names this page as a neighbour, so this page names it back.
