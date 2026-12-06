---
feature: "Release Planning"
feature_path: docs/features/release-planning
feature_issue: "#213"
epic: "Create milestones and sprints from Grooming"
slug: create-milestones-and-sprints
created: 2026-12-05
type: enhancement
complexity: M
complexity_drivers: [two new GitHub writes, App permission change, three stories]
concepts: ["project-iteration-write", "raiden-sprints", "grooming-sprint-assignments", "grooming-sync-source", "github-sign-in", "grooming-sync", "grooming-sprint-bands"]
link: "#214"
record: "#222"
record_state: closed
---

# Epic: Create milestones and sprints from Grooming

## Description

Today a lead plans sprints in Grooming but cannot create the milestones and sprints that the plan sits in. Milestones come only from GitHub. A sprint can be created in Grooming only when no linked project supplies sprints, and it then exists only in Raiden's records. A lead whose repository uses GitHub milestones and a linked project must leave Grooming, create the milestone or iteration in GitHub, and reload Grooming to see it.

This epic lets a lead create a milestone and a sprint from the Grooming board at any time. Raiden creates each one in GitHub, as the lead, so it is a real GitHub milestone or a real iteration of the linked project. Raiden does not keep a second copy that differs from GitHub. A repository with no linked project keeps today's Raiden sprints.

This reverses part of a product anti-goal. Today Raiden writes to GitHub only an issue's iteration. After this epic Raiden also creates milestones and iterations, and the team's GitHub App needs permission for those writes.

## Success Metrics

- A lead creates a milestone and a sprint for a repository with a linked project without opening GitHub.
- A milestone or sprint created in Grooming appears in GitHub with the name and dates the lead entered.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Teams grant Raiden the permissions to create milestones and iterations; The lead creates a GitHub milestone from Grooming; The lead creates a sprint in the linked project from Grooming

## User Stories

### Story #215: Teams grant Raiden the permissions to create milestones and iterations

- **story_type:** system
- **size:** S

**As a** team that self-hosts Raiden, **I want** the setup guide and the product context to state the new GitHub writes and the permission each one needs, **so that** I grant exactly what Raiden uses and no more.

#### Acceptance Criteria

- [ ] **Given** the setup guide, **when** a team registers the GitHub App, **then** the guide lists read and write on repository Issues, needed to create milestones, and read and write on organization Projects as the only write permissions, says that GitHub offers no narrower permission for milestones, and lists no other write permission.
- [ ] **Given** a team whose App was registered before this epic, **when** they read the setup guide, **then** it names the permission to add, who must approve it, and that every lead must sign in again.
- [ ] **Given** the product context, **when** a reader checks what Raiden writes to GitHub, **then** it lists exactly five writes: add a moved issue to the linked project, set and clear its iteration, create a milestone, and create an iteration in the linked project; and the project standards list the same five writes and the same two write permissions.

### Story #216: The lead creates a GitHub milestone from Grooming

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** to create a milestone from the Grooming board, **so that** I can group sprints under a release without leaving Grooming.

#### Acceptance Criteria

- [ ] **Given** a lead with the maintain or admin role, **when** they open Grooming, **then** they see a New milestone control, whether or not the repository already has milestones.
- [ ] **Given** the New milestone form, **when** the lead saves a title, an optional due date and an optional description, **then** the repository has a new GitHub milestone with those values, created as that lead.
- [ ] **Given** a saved milestone, **when** the save succeeds, **then** its header appears among the milestone headers without a reload, and the sprints in its date range sit under it.
- [ ] **Given** a save that GitHub refuses, **when** the answer comes, **then** the form keeps the lead's values and names a fixed cause, never GitHub's error text.
- [ ] **Given** a lead without the maintain or admin role, **when** they open Grooming, **then** they see no New milestone control, and a create request from them is refused before any GitHub write.

### Story #217: The lead creates a sprint in the linked project from Grooming

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** to create a sprint from the Grooming board when the repository has a linked project, **so that** the new sprint is an iteration in that project and every GitHub view shows it.

#### Acceptance Criteria

- [ ] **Given** a repository with a linked project that supplies sprints, **when** a lead with the maintain or admin role opens Grooming, **then** they see the New sprint control, and a person without that role sees none and has a create request refused.
- [ ] **Given** the New sprint form in that repository, **when** the lead saves a name, a start date and an end date, **then** the linked project has a new iteration with those values, created as that lead, and its band appears in date order without a reload.
- [ ] **Given** a new iteration, **when** it is created, **then** every existing iteration of the project keeps its name, its dates and its issues.
- [ ] **Given** a save that GitHub refuses, **when** the answer comes, **then** the form keeps the lead's values and names a fixed cause, never GitHub's error text.
- [ ] **Given** a repository with no linked project that supplies sprints, including a linked project with no iteration field, **when** the lead saves the New sprint form, **then** Raiden creates a Raiden sprint as it does today, and writes nothing to GitHub.

## Assumptions

- The person creating a milestone or sprint needs the same maintain or admin role that today's sprint create requires.
- The lead's own GitHub access must allow the write; Raiden adds no access of its own.
- Milestones and sprints created in Grooming become ordinary synced records on the next sync, like ones created in GitHub.

## Out of Scope

- Editing or deleting a GitHub milestone or iteration from Grooming.
- Creating milestones in Raiden's records only, as stub #124 proposed.
- Creating a linked project or an iteration field when the repository has none.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #215 | none |
| #216 | #215 |
| #217 | #215 |
