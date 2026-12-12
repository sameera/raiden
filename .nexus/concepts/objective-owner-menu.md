---
title: Objective Owner Menu
aliases: [owner menu, at menu, mention menu, owner token, naming an owner]
touches: [people-copy, sprint-objectives, sprint-objective-writes, sprint-card-save-queue, objective-owner]
last_updated_by: "#265"
status: active
verification: verified
---

# Objective Owner Menu

A goal editor names an objective's owner by typing @ in the objective field and picking a GitHub person or team. Focus stays in the field. An objective has at most one owner.

## How It Works

@ at the start of a word opens a menu under the cursor. An @ inside a word, as in an email address, opens none. The menu lists teams first and narrows by login, team name or full name as the lead types. Up and Down move, Enter or Tab picks, and Esc closes the menu and keeps the text. The last line says how old the people copy is, or that teams are not available yet.

The field holds one owner token. A second pick replaces it. Removing the token and saving clears the owner. On save, the owner is the picked entry, or else the entry an @name matches exactly. A field with an @name waits for the people copy, and reads it if none is held, before it decides. The owner leaves the saved text. An @name that matches nothing stays in the text.

Text and owner typed together save as one change on the card's save queue. An owner alone saves without touching the text. Text that is empty without the owner is not saved, and the row asks for the objective's text.

## Key Invariants

1. Only a goal editor sees the menu, and never while Grooming shows last-seen data.
2. Focus never leaves the objective field while the menu is open.
3. Text and owner typed together save in one change, so the text is never saved without its owner.
4. A row counts as changed only when the owner's kind or number differs, so a renamed handle sends no save.
5. An @name that matches no person or team leaves the objective with no owner.

## Integration Points

- [people-copy](people-copy.md) — the menu lists the copy's entries and shows the copy's age.
- [sprint-objectives](sprint-objectives.md) — the menu works inside the card's objective fields and the add row.
- [sprint-objective-writes](sprint-objective-writes.md) — a pick saves through the edit change, or through the add change for a new row.
- [sprint-card-save-queue](sprint-card-save-queue.md) — the owner save joins the card's one save queue.
- [objective-owner](objective-owner.md) — the pick becomes the objective's saved owner.

## Decision Log

### 2026-12-11 — #265 — A new menu part inside the objective field, and one change for text with owner
The design system had no inline combobox. The search menu's look and list meaning carry over, but it moves focus into its own search box and closes on Tab, which breaks Tab to pick and takes the lead out of the field. So the menu is a new part. Text and owner typed together save in one change, because two saves could leave the text saved with the @owner removed and no owner. A row counts as changed only when the owner's kind or number differs, because comparing the handle would write on every blur after a rename and race the revision guard. A field with an @name waits for the people copy, because a fast typist may leave the field before the menu loaded it. Refuted alternatives: reuse the search menu as it is. A separate set-owner change after the text change. Compare the handle too. Skip the exact-match rule when no copy is loaded, which would turn a typed owner into plain text by timing.
