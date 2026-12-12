---
title: Sprint Card Save Queue
aliases: [card write queue, card save queue, one save at a time, held-back saves]
touches: [sprint-goals, sprint-objectives, sprint-objective-rank, objective-owner-menu]
last_updated_by: "#265"
status: active
verification: verified
---

# Sprint Card Save Queue

Each sprint card in Grooming sends one save at a time, for its sprint goal and its objectives together, in the order the goal editor made the changes. A failed save holds back the card's later saves until the goal editor chooses Try again.

## How It Works

A card has one queue of pending saves. A goal save and every objective change join the same queue. Only one save is in flight, and the next starts when it succeeds. So an edit of a new objective cannot arrive before the add that creates it.

When a save fails, the queue stops, and the failed save stays first. Try again sends the failed save again, then the rest in order. The queue holds at most one waiting goal save. A newer goal text replaces one that has not started, because only the last text matters. Objective changes are never replaced.

The queue lives with the card. A card for another sprint or repository starts with an empty queue. A save in flight still finishes after its card goes away. Unsaved text lives only in the open page and is never sent after a reload.

## Key Invariants

1. Each card has at most one save in flight, covering both the sprint goal and the objectives.
2. A card sends its changes in the order the goal editor made them.
3. After a failed save, the card sends no later save until Try again.
4. A save lands on the repository and sprint it was typed for, also after the card goes away.
5. A stopped queue on one card never holds back another card's saves.

## Integration Points

- [sprint-goals](sprint-goals.md) — a goal save joins the queue, and a newer goal text replaces a goal save that has not started.
- [sprint-objectives](sprint-objectives.md) — every add, text change and remove on the card joins the queue in the order it was made.
- [sprint-objective-rank](sprint-objective-rank.md) — a move joins the queue, and after a failed save the card shows the saved order until Try again.
- [objective-owner-menu](objective-owner-menu.md) — a change that carries an owner joins the queue like any other objective change.

## Decision Log

### 2026-12-11 — #263 — One save queue per card, shared by the goal and the objectives
The sprint-goals page already promised one write at a time per card, and the epic asks the same for objectives. One ordered queue also stops an edit of a new objective from arriving before its add. The queue lives with the card, so a stopped queue cannot carry a failure into another card or the next page. Trade-off: a goal save waits behind pending objective changes, and one failure holds back the card's later changes. Refuted alternatives: a separate queue for each record, which lets a goal save go at once but breaks the one-write rule for little gain. One page-wide queue keyed by repository and sprint, which outlives the card.

### 2026-12-11 — #265 — Reciprocal link from objective-owner-menu
The objective owner menu page names this page as a neighbour: an owner save joins the card's queue.
