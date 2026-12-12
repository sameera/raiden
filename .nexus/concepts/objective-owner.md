---
title: Objective Owner
aliases: [owner record, objective owner, owner of an objective, owner shown, edit change]
touches: [sprint-objectives, sprint-objective-writes, objective-owner-menu, people-copy]
last_updated_by: "#265"
status: active
verification: verified
---

# Objective Owner

An objective can name one owner: a GitHub person or team. The owner is saved inside the objective's entry and shows beside the objective on Grooming and on the roadmap. The roadmap is a record of who owned what, so an owner stays as assigned.

## How It Works

The saved owner holds its kind, GitHub's number and the handle at assignment. It holds no full name, email or avatar. Objectives saved before owners existed have none, and no data moves.

An add change may carry an owner. An edit change names new text, a new owner or no owner, or both, and leaves alone what it does not name. So an owner-only edit cannot overwrite a teammate's text, and the reverse. The backend checks the owner's shape only: a known kind, a positive number and a valid login or organization and team form. It does not ask GitHub whether the owner exists.

A page that knows no owners sends changes with none, and the backend keeps the saved owner. A newer page checks that a saved owner comes back in the answer, and otherwise shows "Not saved". The upgrade guide says to update the backend before the web view.

The owner shows beside the objective text on the sprint card, as text for everyone and as a token for a goal editor. It also shows on the roadmap's sprint card and in the narrow-window list, in rank order. The small sprint block on the axis shows none. The handle shown is the people copy's current one when the copy holds the owner, otherwise the saved one. An objective with no owner shows nothing in its place.

## Key Invariants

1. An objective has at most one owner.
2. An owner stays on its objective after the person loses access or the team is deleted.
3. An older page can never remove a saved owner.
4. An edit leaves alone every field it does not name.
5. Showing an owner never asks GitHub and never writes.
6. The backend refuses an owner of the wrong shape and never asks GitHub about it.

## Integration Points

- [sprint-objectives](sprint-objectives.md) — the owner is a field of each entry in the sprint's one objective list.
- [sprint-objective-writes](sprint-objective-writes.md) — the owner travels in the add change and the edit change, under the same role check and revision guard.
- [objective-owner-menu](objective-owner-menu.md) — a goal editor picks the owner from the @ menu.
- [people-copy](people-copy.md) — a shown owner takes the copy's current handle when the copy holds that owner.

## Decision Log

### 2026-12-11 — #265 — The owner is saved inside the list entry, changed by an edit, and shape-checked only
The owner sits inside the entry in the sprint's one list, so rank changes and removals still need one write, as #263 planned. The number lets a renamed person or team resolve, and the saved handle lets a person who lost access still show as assigned. Text and owner typed together save in one edit, so the text is never saved without its owner. An edit that names only what changes protects a teammate's text. The change-based write already protects owners from older pages. A newer page in front of an older backend is the only way an owner is lost silently, so the page checks the answer. The backend checks shape only, because only a goal editor, whose role GitHub confirms, can write objectives and that person can already type any name. A check with GitHub would need the members permission on every save and would refuse team owners until the organization owner approves it. The change body gives the owner its own field name, because the request already uses "owner" for the repository's owner. The shown handle comes from the people copy and showing never writes. Owners show in the narrow-window list because it replaces the card at narrow widths, and not on the axis block, which has room for three lines. Refuted alternatives: also save the full name or team name, which stores personal names no criterion needs. Rewrite the saved handle when a page sees a rename, so displaying causes writes that race the revision guard. A separate set-owner change, where a failed second save leaves text without its owner. Check the owner with GitHub on each save. Owners on the axis block.
