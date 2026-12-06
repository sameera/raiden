---
title: Grooming Sprint Form
aliases: [new sprint, sprint form, new sprint control, sprint edit form]
touches: [raiden-sprints, project-iteration-create]
last_updated_by: "#214"
status: active
verification: verified
---

# Grooming Sprint Form

The sprint form in Grooming takes a sprint's name, start date and end date. New sprint opens it for a create, and the edit action on a Raiden sprint's card opens it for an edit. The same form and the same fields serve a Raiden sprint and an iteration added to the linked project.

## How It Works

Grooming shows a New sprint control to every caller who may edit, whether or not a sync source is recorded. The edit action shows only on a Raiden sprint's card, for the same caller.

The form checks its fields and names the field to fix. Save sends one sprint write and stays disabled until the answer comes. A failure keeps the lead's values in the form and names a fixed cause, never GitHub's error text. On success, the page puts the saved sprint into its loaded sprints and places the bands again without a new sync. Moves the lead already made stay in place. Teammates see the sprint on their next load.

## Key Invariants

1. One Save sends at most one sprint write, however many times the lead clicks.
2. The page sends the same fields for every create. The backend alone decides whether it makes a Raiden sprint or adds an iteration.
3. A failed save keeps the lead's values in the form.

## Integration Points

- [raiden-sprints](raiden-sprints.md) — with no recorded sync source, the form's create makes a Raiden sprint, and its edit changes one.
- [project-iteration-create](project-iteration-create.md) — with a recorded sync source, the form's create adds an iteration to the linked project.

## Decision Log

### 2026-12-06 — #214 — split from raiden-sprints
Epic #214 made the sprint create add an iteration when a sync source is recorded, and the added text put raiden-sprints over the 400-word cap. The form is now shared by both kinds of sprint create, so its control, checks and Save rules moved here. New sprint now shows to every caller who may edit, and the page sends the same fields in both cases, because the page's copy of the sync source can be one load old and the backend reads the recorded source anyway. Refuted alternative: none.
