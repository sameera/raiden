---
feature: "Roadmap"
feature_issue: "#261"
feature_path: docs/features/roadmap
epic: "Sprint objectives in Grooming"
slug: sprint-objectives
created: 2026-12-10
type: enhancement
complexity: M
complexity_drivers: [a new kind of saved record per sprint, rank order kept across saves, sprint card layout changes for editors and readers]
concepts: ["sprint-goals", "grooming-sprint-bands", "grooming-sync", "grooming-sprint-assignments", "raiden-sprints", "github-client", "live-backlog"]
link: "#263"
record: "#269"
record_state: closed
---

# Epic: Sprint objectives in Grooming

## Description

Today each sprint card in Grooming holds at most one goal: one line of text. A team often commits to several things in a sprint, and one line cannot say which of them matters most.

After this epic, each sprint holds an optional sprint goal and a ranked list of objectives. The sprint goal says what the sprint means as a whole. Each objective is one thing the team delivers in the sprint. The rank says which objective to protect when time runs short. A goal editor edits all of this on the sprint card in Grooming. A goal editor is a person with the maintain or admin role on the repository, as for sprint goals today.

This epic is the first step of initiative #262. The roadmap timeline (#264) and objective owners (#265) both read the objectives this epic saves.

## Success Metrics

- A goal editor records a sprint goal and three ranked objectives on one sprint card without leaving Grooming.
- After a reload, every reader of the repository sees the same objectives in the same order the goal editor saved.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Ranked objectives on the sprint card; Change an objective's rank; Sprint goal above the objectives

## User Stories

### Story #266: Ranked objectives on the sprint card

- **story_type:** user
- **size:** M

**As a** goal editor, **I want** to write several objectives on a sprint card, **so that** the team sees everything it commits to in the sprint, in rank order.

#### Acceptance Criteria

- [ ] **Given** a sprint with saved objectives, **when** anyone opens Grooming, **then** the sprint card shows every objective in rank order, as plain text.
- [ ] **Given** a goal editor on a sprint card, **when** they type an objective and press Enter, **then** the objective is saved as the sprint's lowest-ranked objective and an empty row is ready for the next one.
- [ ] **Given** a goal editor, **when** they change an objective's text and leave the row, **then** the new text is saved, and **when** they empty the row and leave it, **then** the objective is removed and the objectives below it move up one rank.
- [ ] **Given** a person who is not a goal editor, **when** they open Grooming, **then** they see the objectives as text and have no way to change them.
- [ ] **Given** an objective save that fails, **when** the card shows the result, **then** the typed text stays in its row with "Not saved", the cause and Try again, and the saved objectives are unchanged.
- [ ] Given a goal editor in Settings, when they set the repository's objective limit to a number from 1 to 50, then no sprint in that repository accepts more objectives than that limit, and a repository with no saved limit allows 3.

#### Notes

The saving rules follow today's sprint goal: one line of plain text up to 200 characters, saved when the editor leaves the row, one write at a time per card.

### Story #267: Change an objective's rank

- **story_type:** user
- **size:** S

**As a** goal editor, **I want** to move an objective up or down the list, **so that** the rank shows which objective the team protects first.

#### Acceptance Criteria

- [ ] **Given** a goal editor and a sprint with two or more objectives, **when** they drag an objective above or below another, **then** the new order is saved and every reader sees it after a reload.
- [ ] **Given** a goal editor who uses only the keyboard, **when** they move a focused objective up or down, **then** the rank changes exactly as it does by drag.
- [ ] **Given** a rank change that fails to save, **when** the card shows the result, **then** the objectives return to the saved order and the card shows "Not saved" with Try again.

### Story #268: Sprint goal above the objectives

- **story_type:** user
- **size:** S

**As a** goal editor, **I want** an optional sprint goal above the objectives, **so that** the team reads what the sprint means as a whole before the list of what it delivers.

#### Acceptance Criteria

- [ ] **Given** a goal editor on a sprint card, **when** the card shows, **then** a sprint goal field sits above the objectives.
- [ ] **Given** a sprint with no sprint goal, **when** a person who is not a goal editor opens Grooming, **then** the card shows no sprint goal line and shows the objectives alone.
- [ ] **Given** a goal editor who saves or clears the sprint goal, **when** the save completes, **then** the sprint's objectives and their order are unchanged.

## Assumptions

- The people who may edit objectives are the people who may edit sprint goals today: those with the maintain or admin role on the repository.
- An objective follows the sprint goal's text rules: one line of plain text, at most 200 characters.
- A sprint holds at most 3 objectives unless a goal editor changes the repository's limit in Settings, from 1 to 50, and Grooming's card shows all of them.

## Out of Scope

- Moving existing goals to the new shape: no sprint has a saved goal yet, so there is nothing to move.
- Showing objectives on the roadmap timeline: stub #264 builds that.
- Naming an objective's owner with @: stub #265 builds that.
- Whether a past objective shows Met or Missed.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #266 | none |
| #267 | #266 |
| #268 | #266 |
