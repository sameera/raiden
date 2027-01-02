---
title: All Projects View
aliases: [all projects, all projects grooming, cross-project grooming, origin groups, groom across projects]
touches: [all-projects-load, repository-context, raiden-app-shell, repository-menu, grooming-sprint-bands, grooming-carry-over-band, grooming-issue-sheet, grooming-issue-lookup, all-projects-moves, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# All Projects View

In the web view, a lead can pick All Projects and see Grooming across every repository they can reach that already has sprint records in Raiden. Issues are grouped by origin: the backlog project a repository uses, or the repository itself. Editors can plan there.

## How It Works

Picking All Projects keeps Grooming or Active Sprint open, and opens Grooming from any other page.

Sprints from any origin with the same start date and the same end date share one band. Bands follow date order. Inside a band there is one group for each origin's sprint, in origin-name order, headed by the origin's name and that sprint's name. Grooming's rules for ended sprints, for the carry-over band and for the band filters apply inside each origin. The band filters use the choices Grooming stores. The issues with no sprint show in the same side sheet as the single-repository Grooming page, headed Backlog: a fixed-width panel right of the bands from 760 pixels of window width up, and a drawer along the bottom below it, with its own scroll, as grooming-side-sheet describes. It holds one group for each origin that has issues with no sprint, and it says when no issue is unplanned or none matches the filter. Its width is the one Grooming stores for the side sheet. A list of origin names sits above the bands.

The text filter matches loaded issues in every origin, including a partial issue number. Matches stay under their origin, and an origin or band with no match is hidden. A typed number never searches GitHub. The field's hint says so.

Each origin group reads the origin's lead repository as the current repository. Its links and short references then behave as on that repository's own page. A row opens the issue sheet in that scope with the origin's sprint data. The sheet keeps both for issues reached inside it and on Back.

## Key Invariants

1. Every issue sits in the same sprint as on its origin's own Grooming page.
2. ~~Nothing in the view moves, reorders, creates or edits an issue, sprint or milestone.~~ Moved to all-projects-moves.
3. The view shows no sprint goal, objective, progress bar or milestone header.
4. Two sprints share a band only when both their start and end dates are equal.
5. The Chrome extension never offers All Projects.

## Integration Points

- [all-projects-load](all-projects-load.md) — the view draws the origins that the load returns, and shows its progress and failure note.
- [repository-context](repository-context.md) — All Projects is a choice the shared holder keeps, and each origin group sets its own current repository.
- [raiden-app-shell](raiden-app-shell.md) — the shell keeps Grooming or Active Sprint open on the pick, opens Grooming from any other page, and shows this view on Grooming.
- [repository-menu](repository-menu.md) — the menu lists All Projects first and the breadcrumb then reads All Projects.
- [grooming-sprint-bands](grooming-sprint-bands.md) — the view reuses the band rows, band filters and stored filter choices, with no sprint, milestone or goal controls.
- [grooming-carry-over-band](grooming-carry-over-band.md) — ended sprints with open issues go to the carry-over band, by the same rule, inside each origin.
- [grooming-issue-sheet](grooming-issue-sheet.md) — a row opens the sheet in its origin's scope, with that origin's read-only sprint data.
- [grooming-issue-lookup](grooming-issue-lookup.md) — the GitHub lookup for a typed number does not run, and a number matches loaded issues only.
- [all-projects-moves](all-projects-moves.md) — an editor drags and reorders issues in this view's groups and Backlog sheet, and that page says how a group collapses.
- [all-projects-active-sprint](all-projects-active-sprint.md) — both pages cover the same projects, but can read a shared project through different repositories.

## Decision Log

### 2026-12-19 — #337 — A separate read-only page groups Grooming across origins by exact sprint dates
All Projects is its own page that reuses Grooming's loads, sprint rule, row and band parts, filters and side sheet, with no drag, move, order, sprint, milestone or goal control. The single-repository band page carries much edit and drag logic built around one repository, and a separate page cannot show an edit control by mistake. Bands match exact start and end dates, because the epic asks for exact dates and exact matching is predictable. Each origin group, and the sheet opened from it, reads the origin's lead repository as current, so links and the sheet behave as on that repository's page with no change to those parts. A typed number does not search GitHub, because that lookup searches one repository and All Projects has none. Refuted alternatives: run the existing band page with editing turned off, which needs every edit path proven off and every out-of-scope part hidden one by one; bands by calendar overlap, which fits offset cadences but makes band edges depend on which origins loaded; pass the repository to each link and sheet part, which reverses the #50 decision that no parent passes the repository down.

### 2026-12-27 — #432 — Editors plan in the view, and groups collapse
Invariant 2 said that nothing in the view moves or reorders an issue. It is retired, because this epic changes All Projects from a read-only dashboard to one place to plan every project. The lead accepted this departure. What an editor can change, and what stays read-only, is on the new all-projects-moves page, which this page now names as a neighbour. That page also holds how a group collapses from its header, so a lead can hide the projects they are not planning. The header is a button that tells a screen reader whether the group is expanded. Raiden does not remember collapsed groups, so every visit starts with all groups expanded.

### 2027-01-02 — #458 — Picking All Projects no longer always opens Grooming
#337 opened Grooming on every pick, because no other page worked with All Projects. Active Sprint now does, so the pick keeps Grooming or Active Sprint open. This view itself does not change. Which pages show the pick prompt is now stated only on the repository-context page, because both sentences together would take this page past its word cap. The new neighbour all-projects-active-sprint is recorded in this entry. Refuted alternative: keep whatever page is open. The rule is simpler, but Timeline and Features would then show only the prompt.
