---
title: Raiden Sprints
aliases: [raiden sprint, sprint made in raiden, raiden-owned sprint, edit sprint, sprint write]
touches: [grooming-sync, grooming-sync-source, grooming-sprint-bands, sprint-goals, grooming-sprint-assignments, project-iteration-create, grooming-sprint-form, raiden-project]
last_updated_by: "#291"
status: active
verification: verified
---

# Raiden Sprints

In a repository with no linked project that supplies sprints, a lead with the maintain or admin role creates sprints in Grooming and edits their name and dates. Raiden keeps each one as an ordinary sprint record in the repository's partition, marked Raiden-owned, and writes nothing to GitHub. It gets goals, issue moves and a band like a synced sprint.

## How It Works

Grooming shows a New sprint control whenever the caller may edit. With a sync source, Save adds an iteration to the linked project instead of making a Raiden sprint. The form, its checks and its Save rules are on grooming-sprint-form.

The backend checks the same rules again. It asks GitHub for the caller's role with the caller's own token. While the partition holds a recorded sync source and the repository is not on a Raiden Project, a create adds an iteration to that source's field in GitHub, as the lead, and makes no Raiden sprint. A create makes a new sprint identity that no GitHub identity can match. An edit keeps the identity and rewrites only the name and dates. Overlapping sprints are allowed.

## Key Invariants

1. The backend creates or edits a sprint only after GitHub, asked with the caller's own token, reports the maintain or admin role on that repository.
2. ~~A create is refused, and nothing is written, when the last sync recorded a linked project.~~ When the last sync recorded a linked project and the repository is not on a Raiden Project, a create adds an iteration to that project and makes no Raiden sprint. On a Raiden Project, a create always makes a Raiden sprint. An edit is allowed whether or not one is recorded.
3. An edit of a synced sprint, or of a sprint this repository's partition does not hold, is refused, and nothing is written.
4. An edit keeps the sprint's identity, so its goal and its issues stay with it.
5. The backend refuses an empty name, a name over 100 characters, a date that is not a real calendar date, and an end before the start.
6. One Save creates at most one sprint, however many times the lead clicks.
7. Creating or editing a ~~sprint~~ Raiden sprint sends no write request to GitHub, and the backend never stores, logs or returns the caller's token.

## Integration Points

- [grooming-sync](grooming-sync.md) — the sync returns Raiden sprints beside synced ones, never changes them, and its recorded sync source decides whether a create makes a Raiden sprint or an iteration.
- [grooming-sync-source](grooming-sync-source.md) — a create adds an iteration to the recorded sync source when one is recorded, and an edit ignores it.
- [grooming-sprint-bands](grooming-sprint-bands.md) — a Raiden sprint gets a band in date order under its milestone, and its card holds the edit action.
- [sprint-goals](sprint-goals.md) — a Raiden sprint can take a goal, and the same may-edit flag gives New sprint and the edit action.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — issues join a Raiden sprint through sprint moves, and a new sprint starts with no issues.
- [grooming-sprint-form](grooming-sprint-form.md) — New sprint and the edit action open this form, which sends the create or the edit.
- [project-iteration-create](project-iteration-create.md) — with a recorded sync source, the same create request adds an iteration in GitHub instead of a Raiden sprint.
- [raiden-project](raiden-project.md) — on a Raiden Project the planning choice decides first, so a create always makes a Raiden sprint.

## Decision Log

### 2026-11-28 — #84 — A lead creates and edits sprints in Raiden when GitHub supplies none
A repository with no linked project had no sprints, so Grooming showed no bands. A Raiden sprint is the same kind of record as a synced sprint, marked Raiden-owned, so the goal write, the move write, the sync's answer and the band view work on it unchanged. Its identity is made once at creation in a form no GitHub field and iteration can produce, so a sync can never write over it. An edit keeps that identity, so goals and assignments stay with the sprint without copying. Only maintain or admin may write, because on a public repository anyone who signs in could otherwise fill Grooming with sprints that nobody can delete. A create is refused while the last sync recorded a sync source, which costs no GitHub request. An edit ignores the sync source, so a Raiden sprint stays editable after a project is linked. A saved sprint is placed without a new sync, because placement is a date calculation on data the page holds. Refuted alternative: a separate kind of record for Raiden sprints. It would keep them apart from the sync by their key, but the goal write, the move write, the sync's answer and the band view would each have to learn a second kind of sprint.

### 2026-12-06 — #214 — A create with a sync source adds an iteration instead of being refused
Epic #214 lets a lead create a sprint in a repository whose linked project supplies sprints. The one sprint request now branches on the recorded sync source: with one, it adds an iteration to that source's field in GitHub, and with none, it makes a Raiden sprint as before. One request keeps one form, one set of input rules and one place that decides, and a stale page cannot send the wrong kind. New sprint now shows to every caller who may edit. Invariants 2 and 7 are struck and rewritten in place. The added text put the page over the 400-word cap, so the New sprint control's form, its checks and its Save rules moved to the new grooming-sprint-form page, which both kinds of sprint create now share. An edit of a Raiden sprint is unchanged. The new project-iteration-create and grooming-sprint-form pages are neighbours. Refuted alternative: a separate request for project sprints, chosen by the page. It leaves the Raiden-sprint request untouched, but the backend would still have to check and refuse.

### 2026-12-13 — #291 — On a Raiden Project a create always makes a Raiden sprint
On a Raiden Project no GitHub project may be written, so the planning choice decides the kind of sprint before the recorded sync source does. This reverses, for Raiden Projects only, the rule that the recorded source alone decides. Refuted alternative: none.
