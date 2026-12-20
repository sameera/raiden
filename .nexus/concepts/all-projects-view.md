---
title: All Projects View
aliases: [all projects, all projects grooming, cross-project grooming, origin groups, groom across projects]
touches: [all-projects-load, repository-context, raiden-app-shell, repository-menu, grooming-sprint-bands, grooming-carry-over-band, grooming-issue-sheet, grooming-issue-lookup]
last_updated_by: "#337"
status: active
verification: verified
---

# All Projects View

In the web view, a lead can pick All Projects and see Grooming across every repository they can reach that already has sprint records in Raiden. Issues are grouped by origin: the backlog project a repository uses, or the repository itself. The view is for reading only.

## How It Works

Picking All Projects switches the shell to Grooming. While All Projects is chosen, every other page shows the pick prompt.

Sprints from any origin with the same start date and the same end date share one band. Bands follow date order. Inside a band there is one group for each origin's sprint, in origin-name order, headed by the origin's name and that sprint's name. Grooming's rules for ended sprints, for the carry-over band and for the band filters apply inside each origin. The band filters use the choices Grooming stores. The issues with no sprint show in the same side sheet as the single-repository Grooming page, headed Backlog: a fixed-width panel right of the bands from 760 pixels of window width up, and a drawer along the bottom below it, with its own scroll, as grooming-side-sheet describes. It holds one group for each origin that has issues with no sprint, and it says when no issue is unplanned or none matches the filter. Its width is the one Grooming stores for the side sheet. The sheet takes no drop. A list of origin names sits above the bands.

The text filter matches loaded issues in every origin, including a partial issue number. Matches stay under their origin, and an origin or band with no match is hidden. A typed number never searches GitHub. The field's hint says so.

Each origin group reads the origin's lead repository as the current repository. Its links and short references then behave as on that repository's own page. A row opens the issue sheet in that scope with the origin's sprint data. The sheet keeps both for issues reached inside it and on Back.

## Key Invariants

1. Every issue sits in the same sprint as on its origin's own Grooming page.
2. Nothing in the view moves, reorders, creates or edits an issue, sprint or milestone.
3. The view shows no sprint goal, objective, progress bar or milestone header.
4. Two sprints share a band only when both their start and end dates are equal.
5. The Chrome extension never offers All Projects.

## Integration Points

- [all-projects-load](all-projects-load.md) — the view draws the origins that the load returns, and shows its progress and failure note.
- [repository-context](repository-context.md) — All Projects is a choice the shared holder keeps, and each origin group sets its own current repository.
- [raiden-app-shell](raiden-app-shell.md) — the shell opens Grooming on the pick and shows the All Projects view in place of the single-repository page.
- [repository-menu](repository-menu.md) — the menu lists All Projects first and the breadcrumb then reads All Projects.
- [grooming-sprint-bands](grooming-sprint-bands.md) — the view reuses the band rows, band filters and stored filter choices, with no edit controls.
- [grooming-carry-over-band](grooming-carry-over-band.md) — ended sprints with open issues go to the carry-over band, by the same rule, inside each origin.
- [grooming-issue-sheet](grooming-issue-sheet.md) — a row opens the sheet in its origin's scope, with that origin's read-only sprint data.
- [grooming-issue-lookup](grooming-issue-lookup.md) — the GitHub lookup for a typed number does not run, and a number matches loaded issues only.

## Decision Log

### 2026-12-19 — #337 — A separate read-only page groups Grooming across origins by exact sprint dates
All Projects is its own page that reuses Grooming's loads, sprint rule, row and band parts, filters and side sheet, with no drag, move, order, sprint, milestone or goal control. The single-repository band page carries much edit and drag logic built around one repository, and a separate page cannot show an edit control by mistake. Bands match exact start and end dates, because the epic asks for exact dates and exact matching is predictable. Each origin group, and the sheet opened from it, reads the origin's lead repository as current, so links and the sheet behave as on that repository's page with no change to those parts. A typed number does not search GitHub, because that lookup searches one repository and All Projects has none. Refuted alternatives: run the existing band page with editing turned off, which needs every edit path proven off and every out-of-scope part hidden one by one; bands by calendar overlap, which fits offset cadences but makes band edges depend on which origins loaded; pass the repository to each link and sheet part, which reverses the #50 decision that no parent passes the repository down.
