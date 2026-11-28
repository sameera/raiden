---
title: Raiden Sprints
aliases: [raiden sprint, sprint made in raiden, raiden-owned sprint, new sprint, edit sprint, sprint form, sprint write]
touches: [grooming-sync, grooming-sync-source, grooming-sprint-bands, sprint-goals, grooming-sprint-assignments]
last_updated_by: "#84"
status: active
verification: verified
---

# Raiden Sprints

In a repository with no linked project that supplies sprints, a lead with the maintain or admin role creates sprints in Grooming and edits their name and dates. Raiden keeps each one as an ordinary sprint record in the repository's partition, marked Raiden-owned, and writes nothing to GitHub. It gets goals, issue moves and a band like a synced sprint.

## How It Works

Grooming shows a New sprint control only when the sync's answer has no sync source and the caller may edit. An edit action shows only on a Raiden sprint's card, for the same caller. Both open one form with a name, a start date and an end date.

The form checks its fields and names the field to fix. Save sends one sprint write and stays disabled until the answer comes. A failure keeps the lead's values in the form. On success, the page puts the saved sprint into its loaded sprints and places the bands again without a new sync. Teammates see it on their next load.

The backend checks the same rules again. It asks GitHub for the caller's role with the caller's own token. A create is refused while the partition holds a recorded sync source. A create makes a new sprint identity that no GitHub identity can match. An edit keeps the identity and rewrites only the name and dates. Overlapping sprints are allowed.

## Key Invariants

1. The backend creates or edits a sprint only after GitHub, asked with the caller's own token, reports the maintain or admin role on that repository.
2. A create is refused, and nothing is written, when the last sync recorded a linked project. An edit is allowed whether or not one is recorded.
3. An edit of a synced sprint, or of a sprint this repository's partition does not hold, is refused, and nothing is written.
4. An edit keeps the sprint's identity, so its goal and its issues stay with it.
5. The backend refuses an empty name, a name over 100 characters, a date that is not a real calendar date, and an end before the start.
6. One Save creates at most one sprint, however many times the lead clicks.
7. Creating or editing a sprint sends no write request to GitHub, and the backend never stores, logs or returns the caller's token.

## Integration Points

- [grooming-sync](grooming-sync.md) — the sync returns Raiden sprints beside synced ones, never changes them, and its recorded sync source decides whether a create is allowed.
- [grooming-sync-source](grooming-sync-source.md) — a create is refused while a sync source is recorded, and an edit ignores it.
- [grooming-sprint-bands](grooming-sprint-bands.md) — a Raiden sprint gets a band in date order under its milestone, and its card holds the edit action.
- [sprint-goals](sprint-goals.md) — a Raiden sprint can take a goal, and the same may-edit flag gives New sprint and the edit action.
- [grooming-sprint-assignments](grooming-sprint-assignments.md) — issues join a Raiden sprint through sprint moves, and a new sprint starts with no issues.

## Decision Log

### 2026-11-28 — #84 — A lead creates and edits sprints in Raiden when GitHub supplies none
A repository with no linked project had no sprints, so Grooming showed no bands. A Raiden sprint is the same kind of record as a synced sprint, marked Raiden-owned, so the goal write, the move write, the sync's answer and the band view work on it unchanged. Its identity is made once at creation in a form no GitHub field and iteration can produce, so a sync can never write over it. An edit keeps that identity, so goals and assignments stay with the sprint without copying. Only maintain or admin may write, because on a public repository anyone who signs in could otherwise fill Grooming with sprints that nobody can delete. A create is refused while the last sync recorded a sync source, which costs no GitHub request. An edit ignores the sync source, so a Raiden sprint stays editable after a project is linked. A saved sprint is placed without a new sync, because placement is a date calculation on data the page holds. Refuted alternative: a separate kind of record for Raiden sprints. It would keep them apart from the sync by their key, but the goal write, the move write, the sync's answer and the band view would each have to learn a second kind of sprint.
