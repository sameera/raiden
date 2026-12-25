---
title: Raiden Project
aliases: [raiden project, planning choice, switch to raiden, manage the project in raiden, personal repository, iteration warning, not-switchable]
touches: [grooming-sync, grooming-sync-source, raiden-sprints, project-iteration-write, backlog-project, grooming-sprint-assignments, grooming-sprint-progress, raiden-project-indicator, grooming-unlisted-children, active-sprint-page]
last_updated_by: "#363"
status: active
verification: verified
---

# Raiden Project

A Raiden Project is a repository whose sprints and planning Raiden keeps in its own records, with no GitHub project read or written. A lead with the maintain or admin role on a personal repository switches it with one click in Grooming's red iteration warning. The choice is saved once for the whole team, and Raiden offers no way back.

## How It Works

The planning choice is one Raiden-owned record in the repository's partition, and no sync replaces or deletes it.

On a personal repository with no sync source and no planning choice, the red iteration warning shows once Grooming loads, even with no sprints. For a lead with the maintain or admin role, it holds a "Manage the project in Raiden" button, with text saying that sprint changes will not reach GitHub and that there is no way back. An organization repository keeps the rule that the warning waits for a first Raiden sprint, with no button. A failed switch names one fixed cause, and the button works again.

After the switch, the sync, a sprint create and an issue move skip every project step. The backlog lists the repository's open issues. Grooming shows no out-of-sync mark and no progress bar. A view from the saved Grooming copy shows no warning, and hides marks and progress until the choice is known.

## Key Invariants

1. The backend saves the choice only when GitHub, asked with the caller's own token, reports a user-account owner and the maintain or admin role.
2. A switch writes the choice record and nothing else, and a refused switch writes nothing. A repeated switch leaves one record and succeeds.
3. The choice holds after a reload, a rename and a transfer, and it is the same for every person who can read the repository.
4. On a Raiden Project, a request that starts after the switch is saved sends no GitHub project read or write, from the backend or from the browser.
5. If Raiden's records cannot be read, a sync, a sprint create or an issue move fails before any GitHub project request.
6. A sync on a Raiden Project never adds, changes or deletes a sprint record or the recorded sync source. Milestones still sync from GitHub.
7. The choice is never written to browser storage.

## Integration Points

- [grooming-sync](grooming-sync.md) — the sync reads the choice before any project step, skips every project step when it is present, and returns the owner type and the choice.
- [grooming-sync-source](grooming-sync-source.md) — on a Raiden Project the backend picks no sync source and ignores a recorded one.
- [raiden-sprints](raiden-sprints.md) — on a Raiden Project a sprint create always makes a Raiden sprint, whatever sync source is recorded.
- [project-iteration-write](project-iteration-write.md) — on a Raiden Project a move ignores the recorded sync source and writes nothing to GitHub.
- [backlog-project](backlog-project.md) — a Raiden Project's sync names no backlog project, so the backlog lists the repository's open issues.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — on a Raiden Project every move saves an assignment in Raiden, and no row carries the out-of-sync mark.
- [grooming-sprint-progress](grooming-sprint-progress.md) — on a Raiden Project the current sprint keeps its glow and shows no progress bar.
- [raiden-project-indicator](raiden-project-indicator.md) — every Raiden page shows the indicator once the choice is known to be on, and a switch shows it with no reload.
- [grooming-unlisted-children](grooming-unlisted-children.md) — on a Raiden Project the search for unlisted children reads only Raiden's saved sprints, and their moves write nothing to GitHub.
- [active-sprint-page](active-sprint-page.md) — on a Raiden Project that page reads the sprint from saved assignments only.

## Decision Log

### 2026-12-13 — #291 — Raiden Project for personal repositories
Raiden's GitHub App cannot reach personal projects, so a personal repository showed a red warning on every visit with no way to accept planning in Raiden. The choice is a record of its own under the repository's permanent identity, so it survives a rename and a transfer, and no sync can undo it. The backend alone checks the owner type and the role, because a request can be sent without the page. Switching copies, converts and deletes nothing, and the sync skips the sprint step, which removes the only path that could delete a sprint. Refuted alternative: store an "in Raiden" value in the sync source record. It added no record, but a sync may replace or delete that record, so an ordinary load could undo the lead's choice.

### 2026-12-24 — #373 — Reciprocal link from grooming-unlisted-children
The search for children the backlog did not load follows this page's rule that a Raiden Project reads and writes no GitHub project. Sub-issue links are not project data, so the search still reads those from GitHub. The new grooming-unlisted-children page names this page as a neighbour, so this page names it back.

### 2026-12-25 — #363 — Reciprocal link from active-sprint-page
The Active Sprint page sends no GitHub project request on a Raiden Project.
