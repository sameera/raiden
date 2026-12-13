---
feature: "Raiden Projects"
feature_path: docs/features/raiden-projects
feature_issue: "#290"
epic: "Manage a personal repository's sprints in Raiden"
slug: manage-personal-repo-in-raiden
created: 2026-12-12
type: enhancement
complexity: M
complexity_drivers: [new per-repository planning choice shared by the team, change to sync and sprint and move behavior, indicator on every page in both hosts]
concepts: ["raiden-banner", "raiden-app-shell", "raiden-web-view", "web-repository-picker", "web-view-sign-out", "repository-menu"]
link: "#291"
record: "#295"
record_state: closed
---

# Epic: Manage a personal repository's sprints in Raiden

## Description

A personal repository is one owned by a user account, not an organization. Raiden's GitHub App cannot access personal projects, so Grooming cannot read sprints from one or write sprint moves to one. Grooming already saves sprints and moves in Raiden for such a repository. It also shows a red banner that says GitHub iteration updates are unavailable. The banner reads as a fault, and the lead has no way to accept the arrangement.

This epic makes the arrangement a choice. The red banner gains a button that asks the lead to manage the project in Raiden. One click puts the repository on a Raiden Project. From then on, Raiden keeps the repository's sprints and planning in its own database and neither reads nor writes a GitHub project for it.

A repository on a Raiden Project shows an indicator in Raiden at all times, so nobody expects sprint changes to appear in GitHub. Issues and milestones still come from the GitHub repository.

## Success Metrics

- A lead moves a personal repository to a Raiden Project with one click from the banner.
- After the switch, Grooming shows no GitHub iteration warning for that repository.
- Raiden sends zero GitHub project reads and zero GitHub project writes for a repository on a Raiden Project.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Switch a personal repository to a Raiden Project from the banner; Plan a Raiden Project without a GitHub project; Show that the repository is on a Raiden Project

## User Stories

### Story #292: Switch a personal repository to a Raiden Project from the banner

**As an** engineering lead, **I want** a button in the red banner that moves my personal repository to a Raiden Project, **so that** I can accept planning in Raiden instead of seeing a warning on every visit.

## Acceptance Criteria

- [ ] **Given** a personal repository that is not on a Raiden Project, **when** a lead with the maintain or admin role sees the red banner, **then** the banner holds a button that asks them to manage the project in Raiden.
- [ ] **Given** the banner with its button, **when** the lead clicks the button, **then** the repository is on a Raiden Project with no further step, the banner goes away, and the choice holds after a reload and for every teammate.
- [ ] **Given** a personal repository with no sprints yet, **when** the lead opens Grooming, **then** the banner and its button already show, so the lead can switch before making a first sprint.
- [ ] **Given** a person without the maintain or admin role, or a repository owned by an organization, **when** the banner shows, **then** it has no button, and a switch request sent any other way is refused and changes nothing.
- [ ] **Given** a switch that fails to save, **when** the failure comes back, **then** the banner stays, names the failure, and lets the lead try again.

## Notes

Today the banner shows only once the repository has a sprint made in Raiden. The third criterion changes that for personal repositories.

GitHub gives collaborators on a personal repository write access at most, so in practice only its owner sees the button.

### Story #293: Plan a Raiden Project without a GitHub project

**As an** engineering lead, **I want** Raiden to keep all sprint planning for a Raiden Project in its own database, **so that** my plan never depends on a GitHub project.

## Acceptance Criteria

- [ ] **Given** a repository on a Raiden Project, **when** anyone opens any Raiden page or makes any change in Raiden, **then** Raiden sends zero GitHub project reads and zero GitHub project writes.
- [ ] **Given** a repository on a Raiden Project, **when** a lead creates a sprint or moves an issue and reloads, **then** the sprint and the issue's place come back exactly as saved.
- [ ] **Given** a repository that had sprints, goals, issue moves and orders saved in Raiden before the switch, **when** it is switched, **then** 100% of them are still there and unchanged.
- [ ] **Given** a repository on a Raiden Project, **when** Grooming loads, **then** the backlog lists the repository's open issues.
- [ ] **Given** a repository on a Raiden Project, **when** Grooming shows its sprints, **then** no row carries a mark that compares its sprint with GitHub, and no sprint shows a progress bar.

## Notes

Repositories that are not on a Raiden Project keep today's behavior.

### Story #294: Show that the repository is on a Raiden Project

**As an** engineering lead, **I want** a lasting indicator that the repository is on a Raiden Project, **so that** I never expect my sprint changes to appear in a GitHub project.

## Acceptance Criteria

- [ ] **Given** a repository on a Raiden Project, **when** any signed-in person who can read it opens any Raiden page, **then** an indicator says the repository is on a Raiden Project, and it cannot be dismissed.
- [ ] **Given** the lead has just clicked the banner's button, **when** the switch is saved, **then** the indicator appears without a reload.
- [ ] **Given** a repository that is not on a Raiden Project, **when** a person opens or switches to it, **then** no indicator shows.
- [ ] **Given** the indicator, **when** a person reads it, **then** it looks like information, not an error, and its tooltip and its text alternative both read Raiden Project.
- [ ] **Given** Raiden cannot read whether the repository is on a Raiden Project, **when** a person opens any Raiden page, **then** no indicator shows, and a neutral line says Raiden could not check and offers Try again.

## Notes

The indicator shows in the extension and in the standalone web view.

## Assumptions

- A personal repository is one owned by a GitHub user account, not an organization.
- Nothing switches on its own: a personal repository is on a Raiden Project only after a lead clicks the button.
- A repository on a Raiden Project stays on it if it is renamed or transferred, including to an organization.

## Out of Scope

- Leaving a Raiden Project and going back to a GitHub project.
- Switching a repository that an organization owns to a Raiden Project.
- Copying sprints or issue placements from a GitHub project into Raiden.
- Changing how issues and milestones are read from or created in the GitHub repository.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #292 | none |
| #293 | #292 |
| #294 | #292 |
