---
feature: "Sync"
feature_issue: "#148"
feature_path: docs/features/sync
epic: "Persist sprint moves and order"
slug: persist-sprint-moves-and-order
created: 2026-11-29
type: enhancement
complexity: M
complexity_drivers: [first write to GitHub, two persistence paths (project iteration and Raiden order), project write permission]
concepts: []
link: "#149"
record: "#154"
record_state: closed
---

# Epic: Persist sprint moves and order

## Description

On the Grooming page a lead puts an issue into a sprint by dragging its row into the sprint's band, and orders the rows inside a band. Today a move into a sprint is saved only in Raiden's own records, so GitHub never learns the issue's sprint. The order inside a band is kept in page memory only, so it is gone after a reload.

This epic makes the move durable everywhere, and the order durable for every band that is not a project sprint. Order inside a project-sprint band is deferred to its own epic. When the repository has a linked project, a move sets the issue's iteration in that project, so the project's views and Raiden agree on each issue's sprint. Raiden keeps the order of every band that is not a project sprint in its own records: the bands of a repository with no linked project, and the no-sprint band.

This is the first time Raiden writes to GitHub. The write is limited to an issue's iteration in the linked project, and to adding the issue to that project when a move into a sprint needs it.

## Success Metrics

- After a move and a reload, the issue shows in the band the lead put it in, in every repository Raiden supports.
- In a repository with a linked project, the issue's iteration shown in GitHub matches its Raiden band for every move made after this epic ships.
- After a reorder of a band that is not a project sprint and a reload, the band shows the order the lead left it in.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Raiden may change project items; A move into a project sprint sets the issue's iteration; Band order is kept by Raiden where GitHub cannot hold it

## User Stories

### Story #150: Raiden may change project items

- **story_type:** system
- **size:** S

**As a** team that self-hosts Raiden, **I want** Raiden's GitHub access to include changing project items, **so that** a lead's move can be written to the project.

#### Acceptance Criteria

- [ ] **Given** a Raiden deployment set up by following the setup guide, **when** a lead with write access to the linked project makes a move, **then** GitHub accepts the write (pass/fail).
- [ ] **Given** the setup guide, **when** a team reads the permissions it lists, **then** the guide names the permission to change project items and states that no other new GitHub write permission is requested (pass/fail).
- [ ] **Given** a deployment set up before this epic, **when** a lead signs in again after the team grants the new permission, **then** moves succeed with no other change to the deployment (pass/fail).

### Story #151: A move into a project sprint sets the issue's iteration

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a move into a sprint band to set the issue's iteration in the linked project, **so that** the sprint I chose is what GitHub shows.

#### Acceptance Criteria

- [ ] **Given** a repository with a linked project, **when** the lead moves an issue into a sprint band, **then** GitHub shows that sprint as the issue's iteration in the project.
- [ ] **Given** an issue that is not yet an item of the linked project, **when** the lead moves it into a sprint band, **then** the issue becomes an item of the project with that iteration.
- [ ] **Given** an issue in a sprint band, **when** the lead moves it into the no-sprint band, **then** GitHub shows no iteration for the issue in the project.
- [ ] **Given** a move the lead made, **when** the page is reloaded, **then** the issue shows in the band its iteration in GitHub names, whatever Raiden saved for that issue before this epic.
- [ ] **Given** GitHub refuses the write, **when** the lead makes the move, **then** the row goes back to its earlier band and the page says why the move failed.

### Story #152: Band order is kept by Raiden where GitHub cannot hold it

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** Raiden to keep the order of a band that GitHub cannot hold, **so that** the order survives a reload in a repository with no linked project, and in the no-sprint band.

#### Acceptance Criteria

- [ ] **Given** a repository with no linked project, **when** the lead reorders a Raiden sprint band or the no-sprint band and reloads the page, **then** the band shows the rows in that order.
- [ ] **Given** a repository with a linked project, **when** the lead reorders the no-sprint band and reloads the page, **then** the band shows the rows in that order.
- [ ] **Given** a band order one lead saved, **when** another person with access to the repository opens the Grooming page, **then** they see the band in that order.
- [ ] **Given** an issue that joins a band after the band was ordered, **when** the page loads, **then** the issue shows after the rows the saved order names.

## Assumptions

- A repository has at most one linked project, and its iteration field is the one the Grooming sync already reads.
- Writes are made as the signed-in lead, so a lead without write access to the linked project cannot move issues into or out of a project sprint.
- This epic is the write-back the product context's anti-goals name, limited to an issue's iteration.

## Out of Scope

- Writing any other issue or project field, such as status, labels or milestone.
- Creating or editing iterations in GitHub from Raiden.
- Copying sprint assignments Raiden saved before this epic into GitHub.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #150 | none |
| #151 | #150 |
| #152 | none |
