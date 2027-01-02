---
title: Repository Menu
aliases: [repository menu, searchable repository menu, repo menu, repository search]
touches: [raiden-banner, web-repository-picker, repository-context, all-projects-view, picker-excluded-projects]
last_updated_by: "#458"
status: active
verification: verified
---

# Repository Menu

The repository menu is the searchable list a person opens from the repository breadcrumb in the web view's banner. Typing narrows the list, and picking a repository switches to it.

## How It Works

Selecting the breadcrumb opens the menu with an empty search box that has focus. The menu lists every loaded repository as owner/name, in owner-then-name order, without those the person excluded in Settings. While any is excluded, a note below the list says so. It scrolls within a fixed height and does not page.

Typing filters the loaded list in memory, with no request. An entry matches when its owner/name text contains the typed text, ignoring case and spaces at either end. Matches keep their order, with no ranking. The first match is highlighted after each change.

Up and Down move the highlight. Enter or a click picks an entry. The current repository is marked. Picking it closes the menu and changes nothing. Picking another repository makes it current and remembered, and returns focus to the breadcrumb.

In the web view's banner, the menu lists All Projects above the repositories while "all projects" contains the typed text. Picking it makes All Projects current and remembered. While All Projects is chosen, the breadcrumb reads "All Projects", the option is marked and no repository is marked. Picking a repository then switches to it.

Escape, Tab and a click outside close the menu and leave the repository unchanged. Escape returns focus to the breadcrumb. Opening the menu closes the avatar menu, and the reverse. The search text clears on each open.

When typed text matches nothing, the menu says "No repository matches". While an empty list loads, it says "Loading repositories". When the list is empty and no load runs, it says "No repositories to show".

## Key Invariants

1. Opening the menu and typing send no request to GitHub.
2. Matching is a case-insensitive contains test on owner/name, with no ranking.
3. The search text is never stored.
4. At most one banner menu is open at a time.
5. Keys typed in the search box stay inside Raiden, and Escape closes only this menu.
6. Picking a repository sets the shared current repository, as repository-context requires.
7. The menu takes every color and size from design-system tokens.

## Integration Points

- [raiden-banner](raiden-banner.md) — the breadcrumb opens the menu, and the avatar menu closes when the menu opens.
- [web-repository-picker](web-repository-picker.md) — the menu lists the picker's loaded list, and a pick becomes the remembered repository.
- [repository-context](repository-context.md) — a pick sets the shared current repository, and the menu marks it as selected.
- [all-projects-view](all-projects-view.md) — picking All Projects from the menu keeps Grooming or Active Sprint open, and opens the All Projects view on Grooming from any other page.
- [picker-excluded-projects](picker-excluded-projects.md) — the menu lists only the repositories the person has not excluded, and its note points to Settings.

## Decision Log

### 2026-11-24 — #66 — split from web-repository-picker: the searchable menu filters the loaded list in memory
The picker page would pass the 400-word cap if the search rules stayed in it, so the menu's behavior moved here. The menu is a separate control with its own keys, messages and close rules. The list and its storage stay on the picker page. Filtering runs over the loaded list in memory, so typing sends no request, and the picker's completeness rules remain the only rules for the list. Refuted alternative: a text field tied to the browser's own suggestion list. It gives keys and screen-reader support for free, but it cannot promise a contains match on owner/name, cannot show a no-match message, and cannot take the design system's styles.

### 2026-12-19 — #337 — All Projects is an option in the banner's repository menu only
The menu lists All Projects first, and the breadcrumb reads All Projects while it is chosen. The option lives only in the banner's menu, and the framed web view and the extension have no banner menu, so the option cannot appear there. Matching All Projects against the typed text keeps the menu's one contains rule. The new neighbour all-projects-view is recorded in this entry. Refuted alternative: none.

### 2026-12-24 — #351 — The menu omits excluded repositories and says so
The menu receives the loaded list without the repositories the person excluded, so neither the list nor the search finds them. A note below the list says that more projects can be enabled in Settings, because a missing project could be mistaken for lost access. The new neighbour picker-excluded-projects is recorded in this entry. Refuted alternative: none.

### 2027-01-02 — #458 — Picking All Projects can keep Active Sprint open
Active Sprint now works with All Projects, so a pick from the menu no longer always opens Grooming. The menu itself does not change. Refuted alternative: keep whatever page is open, which would leave Timeline and Features showing only the pick prompt.
