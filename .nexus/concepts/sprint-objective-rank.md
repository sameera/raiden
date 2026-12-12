---
title: Sprint Objective Rank
aliases: [objective rank, rank change, move handle, objective move, rank hint]
touches: [sprint-objectives, sprint-objective-writes, sprint-card-save-queue]
last_updated_by: "#263"
status: active
verification: verified
---

# Sprint Objective Rank

A goal editor changes an objective's rank by dragging it within its sprint card, or with Alt+Up and Alt+Down on the focused objective. Both ways send one move, so they save the same order.

## How It Works

Each objective row on a goal editor's card has a move handle. The handle drags only when the card has two or more objectives. A drop on another row of the same card moves the objective to that row's place. Alt+Up and Alt+Down move the focused objective one place and keep focus on it. These are the keys Grooming uses to reorder rows in a band. Alt+Shift stays the key for moving an issue between sprints.

A hint line under the list names the keys when the card has two or more objectives. A status message announces the new rank, such as "Rank 2 of 4".

The card shows a move at once, before the backend answers. Each move joins the card's save queue. When a save fails, the card returns to the saved order and shows "Not saved" with Try again. Try again shows the waiting moves again and sends them.

## Key Invariants

1. A drag and a keyboard move of the same objective to the same place produce the same saved order.
2. A drag of an objective never moves an issue. A drag of an issue row, or of anything from outside the card, never changes the objectives.
3. A rank change that fails returns the card to the saved order.
4. A person who is not a goal editor has no handle, drag or key that changes rank.

## Integration Points

- [sprint-objectives](sprint-objectives.md) — the rank is the order of the objective list on the card, and each row carries its rank number.
- [sprint-objective-writes](sprint-objective-writes.md) — each rank change is sent as one move, which names the objective it now sits directly below, or the top.
- [sprint-card-save-queue](sprint-card-save-queue.md) — a move waits in the card's save queue behind earlier changes, and a failed save holds it back.

## Decision Log

### 2026-12-11 — #263 — Rank changes by drag and by Alt+Up and Alt+Down
Alt+Up and Alt+Down are already Grooming's keys for reordering rows within a band, so a goal editor learns nothing new. A move names the objective it now sits below, not a position number, because a position goes wrong when a teammate adds or removes an objective before the move lands. The card shows a move before the answer, because a drag should feel immediate. Trade-off: the keyboard path is visible only through the hint line. Refuted alternatives: Move up and Move down buttons on each row, which add two controls per row in a narrow column and depart from Grooming's keys. Waiting for the answer before reordering, which makes the card lag behind the drag.
