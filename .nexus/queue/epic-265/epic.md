---
feature: "Roadmap"
feature_issue: "#261"
feature_path: docs/features/roadmap
epic: "Objective owners"
slug: objective-owners
created: 2026-12-11
type: enhancement
complexity: M
complexity_drivers: [new organization-members read permission for the GitHub App, people-and-teams copy kept in the browser with background refresh, owner field added to saved objectives, @ menu inside the objective field]
concepts: ["sprint-objectives", "grooming-sprint-bands", "sprint-goals", "grooming-sync", "sprint-objective-writes", "sprint-objective-rank", "sprint-card-save-queue"]
link: "#265"
record: "#285"
record_state: closed
---

# Epic: Objective owners

## Description

A lead names the owner of each sprint objective while typing it on Grooming's sprint card. The lead types @ and part of a name, and picks a GitHub person or team from a menu. The roadmap then shows who owns each objective. This completes the roadmap initiative: a lead sees which objectives the team delivers, when, and who owns each one.

Owners are GitHub people and teams. Raiden keeps no owner list of its own. It keeps a copy of the repository's people and teams in the lead's browser, so the menu opens at once, and it checks GitHub in the background when the copy is old. Settings can force a new copy and does nothing else.

An objective keeps the owner it was given. If that person later loses access to the repository, or the team is deleted, the objective still shows them as they were when assigned. The roadmap is a record of who owned what.

## Success Metrics

- A lead can name an owner for an objective without leaving the objective field.
- The @ menu shows people and teams at once whenever a saved copy less than 30 days old exists.
- Every objective that has an owner shows that owner on the roadmap's sprint card.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

People and teams of the repository; @ menu of GitHub people and teams; Owner kept as assigned; Cache refresh in Settings

## User Stories

### Story #281: People and teams of the repository

**As a** lead, **I want** Raiden to keep a copy of the repository's GitHub people and teams in my browser, **so that** the owner menu opens at once.

## Acceptance Criteria

- [ ] **Given** a repository owned by an organization, **when** Raiden reads its people and teams, **then** the copy lists every team and every person with access to the repository.
- [ ] **Given** a repository owned by a personal account, **when** Raiden reads its people and teams, **then** the copy lists people only and no read fails.
- [ ] **Given** a saved copy less than one day old, **when** the list is asked for, **then** the saved copy answers and GitHub is not asked; **given** a copy between one and 30 days old, **then** the saved copy answers at once, GitHub is asked in the background, and its answer replaces the copy.
- [ ] **Given** a saved copy more than 30 days old, **when** the list is asked for, **then** the copy is dropped and the list waits for GitHub's answer.
- [ ] **Given** the GitHub App setup guide, **when** a team sets up Raiden, **then** the guide asks for read-only access to organization members and for no other new permission.

## Notes

The copy is kept per repository. It is a copy of GitHub, never a record of Raiden's own. Adding an organization permission needs the organization owner's approval, and leads sign in again before teams appear.

### Story #282: @ menu of GitHub people and teams

**As a** lead, **I want** to type @ in an objective and pick a GitHub person or team, **so that** I name the objective's owner without leaving the field.

## Acceptance Criteria

- [ ] **Given** the lead is typing an objective on Grooming's sprint card, **when** they type @ at the start of a word, **then** a menu of the repository's teams and people opens under the cursor, teams first; an @ inside a word, as in an email address, opens no menu.
- [ ] **Given** the menu is open, **when** the lead types more letters, **then** the menu narrows by login, team name or full name; ↑ and ↓ move, Enter or Tab picks, Esc closes the menu and keeps the text; the menu's last line says how old the saved copy is.
- [ ] **Given** the lead picks an entry, **when** the objective is saved, **then** the field shows @login for a person or @org/team for a team, the objective's text no longer contains the @owner, and the objective names the same owner after that person or team is renamed in GitHub.
- [ ] **Given** an objective with an owner, **when** the lead names a second owner, **then** the second replaces the first, so an objective has one owner.
- [ ] **Given** an @name that matches no person or team, **when** the objective is saved, **then** the @name stays in the text and the objective has no owner.

### Story #283: Owner kept as assigned

**As a** lead, **I want** each objective to show its owner on Grooming and on the roadmap, **so that** everyone sees who owns what.

## Acceptance Criteria

- [ ] **Given** an objective with an owner, **when** the roadmap shows its sprint, **then** the sprint card shows the owner beside the objective, in rank order.
- [ ] **Given** an objective with an owner, **when** Grooming's sprint card shows it, **then** the owner shows beside the objective text.
- [ ] **Given** the owner later loses access to the repository, or the team is deleted, **when** the objective is shown, **then** it still shows the owner as they were when assigned.
- [ ] **Given** an objective with no owner, **when** it is shown, **then** it shows no owner and nothing in the owner's place.

### Story #284: Cache refresh in Settings

**As a** lead, **I want** to force a new copy of the people and teams from Settings, **so that** a change in GitHub shows without waiting a day.

## Acceptance Criteria

- [ ] **Given** the Settings page, **when** the lead opens it, **then** a Cache section says that Raiden saves some GitHub data in this browser for the current repository, and offers Refresh now.
- [ ] **Given** the Cache section, **when** the lead presses Refresh now, **then** Raiden replaces the saved people and teams for the current repository with a new copy from GitHub and changes nothing in GitHub.
- [ ] **Given** a refresh that GitHub does not answer, **when** it fails, **then** Settings says so and the old copy stays in use.

## Assumptions

- The extension and the standalone web view both offer the @ menu and the Settings refresh.
- Until the organization owner approves the new permission, the menu lists only what GitHub returns to the lead.

## Out of Scope

- Whether a past objective shows Met or Missed.
- Owners on milestone objectives.
- Notifying the owner in GitHub when they are named.
- Filtering the roadmap by owner.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #281 | none |
| #282 | #281 |
| #283 | #282 |
| #284 | #281 |
