---
title: Sprint Objectives
aliases: [sprint objective, ranked objectives, objective list, add row, objectives on the sprint card]
touches: [sprint-goals, grooming-sprint-bands, grooming-sync, sprint-objective-writes, sprint-objective-rank, sprint-card-save-queue, objective-limit, objective-owner, objective-owner-menu, roadmap-timeline]
last_updated_by: "#265"
status: active
verification: verified
---

# Sprint Objectives

Each sprint card in Grooming shows the sprint's ranked objectives under its optional sprint goal. An objective is one line of plain text that Raiden's backend saves in its own records, never in GitHub. A goal editor edits the objectives on the card, and everyone else reads them as a numbered list.

## How It Works

Each sprint has one saved objective list, in rank order. Each entry holds an identity and a text. The list is a separate record from the sprint goal. The lists arrive with the Grooming sync's answer, and the page keeps each saved change for the session and in its last-seen copy.

A goal editor's card shows "Objectives" as a numbered list of one-line fields, with an empty add row last. Enter on the add row saves the text as the lowest-ranked objective and leaves an empty add row. Enter in a row, or leaving the row, saves changed text. Leaving an emptied row removes the objective, and the objectives below move up one rank. Unchanged text sends nothing. Line breaks become spaces, and a field stops at 200 characters.

After each save the card shows the list the backend answered with, so a teammate's objective can appear while the goal editor works. A failed save keeps the typed text with "Not saved", the cause and Try again.

## Key Invariants

1. Every sprint card shows every objective of its sprint in rank order, and the side sheet shows none.
2. A person who is not a goal editor sees the objectives as text, with no field, add row, handle, drag or key that changes them.
3. An objective always shows as plain text, and markup in it is never read as markup.
4. After a reload, every reader sees the objectives in the order the last saved changes left them.
5. Showing the saved list after a save never discards text the goal editor typed and has not saved.
6. A failed save leaves the saved objectives unchanged and keeps the typed text in its row.
7. While Grooming shows last-seen data, or after a refresh failed, a card offers no way to change the objectives.

## Integration Points

- [sprint-goals](sprint-goals.md) — the sprint goal field sits above the objectives on the card, and a goal save never changes the objectives.
- [grooming-sprint-bands](grooming-sprint-bands.md) — each sprint card shows its sprint's objectives, so a card with many objectives makes its band taller.
- [grooming-sync](grooming-sync.md) — the sync answer carries every sprint's objective list in rank order, and a sync never changes one.
- [sprint-objective-writes](sprint-objective-writes.md) — each edit on the card is sent as one change, and the card shows the saved list the backend answers with.
- [sprint-objective-rank](sprint-objective-rank.md) — a goal editor changes the rank of an objective by drag or by key on the same list.
- [sprint-card-save-queue](sprint-card-save-queue.md) — every objective change joins the card's one save queue, so changes are sent one at a time and in order.
- [objective-limit](objective-limit.md) — a card for a sprint at the repository's limit shows no add row and says why.
- [objective-owner](objective-owner.md) — each entry can hold an owner, and the owner shows beside the objective text.
- [objective-owner-menu](objective-owner-menu.md) — a goal editor names the owner by typing @ in an objective field.
- [roadmap-timeline](roadmap-timeline.md) — the Timeline shows each sprint's objectives in rank order, truncated on the sprint block and in full in the card and the narrow list, and never edits them.

## Decision Log

### 2026-12-11 — #263 — One ranked objective list per sprint, shown whole on the card
One line of goal text cannot say which of a sprint's several commitments matters most, so each sprint now holds a ranked list of objectives. The list is one record per sprint. A remove, with the objectives below moving up, is then a single save that cannot fail halfway, and each entry can later take an owner without a new shape. The card shows the saved list after each save, so the goal editor's next edit is worked out against what is actually saved. The card shows every objective, because readers need them in view. Refuted alternatives: one record per objective with a sortable rank key, which makes a rank change or a removal several writes that can fail halfway. One sprint plan record that holds the goal and the objectives, which lets a goal save from a stale page overwrite the objectives. Objectives behind a disclosure, which keeps bands short but hides them from readers.

### 2026-12-11 — #264 — Reciprocal link from roadmap-timeline
The Timeline now shows each sprint's ranked objectives, which roadmap-timeline records. It reads them from the sync answer and offers no edit, so objectives still change only in Grooming.

### 2026-12-11 — #265 — Reciprocal link from objective-owner and objective-owner-menu
The two new pages name this page as a neighbour: an entry in the list can now hold an owner, and the objective field offers the @ menu.

### 2026-12-12 — #288 — A remove button that asks before it removes
Before this change, a goal editor could remove an objective only by emptying its row and leaving it. That way was hard to find, and it removed the objective with no warning. Each saved objective row now has a remove button. The button asks "Remove this objective?" with Remove and Keep, and Keep or Escape cancels. Remove sends one remove change through the card's save queue. The button makes removal easy to find, and the question guards against removing an objective by accident.
