---
title: Raiden Project Indicator
aliases: [raiden project indicator, eyebrow, page heading line, choice read, raiden r icon, could not check]
touches: [raiden-project, raiden-app-shell, raiden-web-view]
last_updated_by: "#291"
status: active
verification: verified
---

# Raiden Project Indicator

Every Raiden page shows its name and the repository in one shared heading line, the eyebrow. On a Raiden Project the eyebrow shows the Raiden R icon beside the repository name, and its tooltip and text alternative read "Raiden Project". When Raiden cannot check the choice, the eyebrow says so in a neutral line and offers Try again.

## How It Works

The shell sends a choice read when a page opens, the repository changes or someone signs in. The backend first asks GitHub, as the person, whether they can read the repository. It then answers only whether the repository is on a Raiden Project. A fresh Grooming sync and a saved switch also give the answer, so the icon appears right after a switch with no reload.

Each answer is kept in page memory for the person and the repository it was asked for. While the read runs, the icon's place is empty. A failed read shows the neutral line. Once a repository is known to be on a Raiden Project, a later "not on" or failed answer does not remove the icon. Only a change of repository or person does.

The icon is sized to the eyebrow's text. It takes keyboard focus, so its tooltip also shows without a pointer, and it does nothing when clicked. Each host supplies the icon, and the web view supplies it inside the extension too. The eyebrow is a design-system component with its own guideline page.

## Key Invariants

1. The icon shows only while the repository is known to be on a Raiden Project, and only for the person and repository the answer was for.
2. The icon cannot be dismissed, and it is never a button or a link.
3. A failed read never shows the icon and never says "on" or "not on".
4. The choice read writes nothing and sends no GitHub project request. It fails, rather than answer "not on", when Raiden's records cannot be read.
5. The choice is kept in page memory only, never in browser storage.
6. Every Raiden page draws its heading line through the one shared eyebrow.

## Integration Points

- [raiden-project](raiden-project.md) — the indicator shows whether the repository is on a Raiden Project, and a saved switch shows it at once.
- [raiden-app-shell](raiden-app-shell.md) — the shell sends the choice read and gives the answer to every page's eyebrow.
- [raiden-web-view](raiden-web-view.md) — the web view supplies the Raiden R icon, inside the extension's Raiden tab too.

## Decision Log

### 2026-12-13 — #291 — Raiden Project indicator in a shared eyebrow
A person on a Raiden Project must never expect sprint changes to appear in GitHub, so every page shows the choice. The icon sits beside the name of the repository it describes and takes no page height. A shared eyebrow gives every page the same style and the indicator, including pages built later. A failed read gets its own neutral line, because an empty space cannot be told apart from "not on". Refuted alternative: a full-width line of text above every page. It is harder to miss, but it takes height from every page permanently.
