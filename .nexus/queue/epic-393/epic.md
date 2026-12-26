---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Only repository members can see Active Sprint on a public repository"
slug: members-only-active-sprint
created: 2026-12-25
type: enhancement
complexity: S
complexity_drivers: [one access rule narrowed in one place, two existing surfaces that explain a refusal]
concepts: ["active-sprint-page", "daily-updates", "daily-update-reading", "active-sprint-updates", "raiden-records", "grooming-sync", "grooming-issue-sheet"]
link: "#393"
record: "#405"
record_state: closed
---

# Epic: Only repository members can see Active Sprint on a public repository

## Description

On a public repository, only the repository's members can see the Active Sprint page and read daily updates. A member is a person whose GitHub role on the repository is triage or higher. On private and internal repositories nothing changes: anyone who can read the repository can read its updates.

Today any signed-in GitHub user who knows the team's Raiden address can read every saved update on a public repository, with the engineer's words, next steps and ETAs. They can also see when Raiden received each update. #389 (R2, R3) and #399 (R1) accepted this until a narrower rule was chosen. Raiden must refuse where the updates are read, because hiding the page alone would still let anyone ask Raiden for them directly.

GitHub gives a stranger on a public repository the read role, the same role as an invited read-only person or an organization member with only read access. Raiden cannot tell them apart, so all of them are shut out. The Active Sprint page, the History tab and the daily updates page tell them what access to ask for.

## Success Metrics

- On a public repository, no request from a person with only the read role returns any part of a saved update.
- Every person who can read updates on a private or internal repository today can still read them.
- A person who is refused learns from the screen what access to ask for.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Raiden refuses updates on a public repository to people who are not members; Active Sprint and the History tab tell a non-member why they are not shown; The daily updates page says who can read updates

## User Stories

### Story #402: Raiden refuses updates on a public repository to people who are not members

- **story_type:** system
- **size:** S

**As an** engineer, **I want** Raiden to give my updates on a public repository only to its members, **so that** strangers cannot read my words.

#### Acceptance Criteria

- [ ] AC1: **Given** a public repository and a person whose GitHub role on it is read, **when** they ask Raiden for the sprint's updates or for an issue's history, **then** both requests are refused and neither answer holds any words, next step, ETA, engineer name or save time
- [ ] AC2: **Given** a public repository and a person whose role on it is triage, moderate, write, maintain or admin, **when** they make either request, **then** they get the same answer as today
- [ ] AC3: **Given** a private or internal repository and a person who can read it, **when** they make either request, **then** they get the same answer as today, whatever their role
- [ ] AC4: **Given** GitHub does not say whether the repository is public, or does not give the person's role on a public one, **when** they make either request, **then** Raiden returns no update
- [ ] AC5: **Given** a refusal because the person is not a member, **when** Raiden answers, **then** the reason it gives differs from the one for a repository the person cannot read at all

#### Notes

- GitHub's role list has moderate, between triage and write. "Triage or higher" includes it.
- Raiden checks on each request, as it does today, so a change of role or of the repository's visibility counts from the next request.
- Who may save an update does not change. It still takes the write, maintain or admin role. The deployment guide says to update the backend before the web view, and that rolling the backend back opens updates on a public repository to everyone again.

### Story #403: Active Sprint and the History tab tell a non-member why they are not shown

- **story_type:** user
- **size:** S

**As a** developer with only read access to a public repository, **I want** Raiden to say why I cannot see Active Sprint or an issue's history, **so that** I know what access to ask for.

#### Acceptance Criteria

- [ ] AC1: **Given** a public repository and a person who is not a member, **when** they open Active Sprint, **then** an explanation shows in place of the page's content, with no issue, sprint or update listed
- [ ] AC2: **Given** the same person, **when** they open an issue's History tab, **then** the tab gives the same explanation, not the message that the history could not be loaded, and the other tabs still work
- [ ] AC3: **Given** either explanation, **when** the person reads it, **then** it says that only members can see updates on a public repository, and tells them to ask for the triage role or, on a personal repository, to be added as a collaborator
- [ ] AC4: **Given** a person who may see Active Sprint on the chosen repository, and a sprint that also holds issues from another public repository where they are not a member, **when** they open Active Sprint, **then** the list and every update they may read still show, and the page says that updates from that other repository are not shown and why
- [ ] AC5: **Given** Raiden or GitHub cannot be reached, **when** the person opens Active Sprint or the History tab, **then** the existing failure message and Try again show, not the explanation

#### Notes

- A repository owned by a personal account has no triage role on GitHub. The owner adds a person as a collaborator, who can then write.
- The History tab follows this rule wherever the issue sheet opens, on Grooming and on Active Sprint.

### Story #404: The daily updates page says who can read updates

- **story_type:** user
- **size:** S

**As an** engineer, **I want** the published daily updates page to say exactly who can read my updates, **so that** I know who sees what I write.

#### Acceptance Criteria

- [ ] AC1: **Given** the section on who can read an engineer's words, **when** an engineer reads it, **then** it says that a public repository needs the triage role or higher, and that on a private or internal repository anyone who can read it can read every update
- [ ] AC2: **Given** a reader with only the read role on a public repository, **when** they read that section, **then** it says why they are shut out and to ask for the triage role or, on a personal repository, to be added as a collaborator
- [ ] AC3: **Given** the whole page, **when** an engineer reads it, **then** nothing on it still says that any signed-in GitHub user can read updates on a public repository

#### Notes

- The page is `docs/setup/daily-updates.md`.
- Its advice on what not to write in an update stays, and so does the note that readers see when Raiden received each update.

## Assumptions

- A refused person can still see on GitHub, and on Grooming, whatever they can see there today. Only daily updates and the Active Sprint page are limited

## Out of Scope

- A new GitHub App permission or a new write to GitHub
- Changing who may save updates
- Telling an invited read-only person or a read-only organization member apart from a stranger on a public repository

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #402 | none |
| #403 | #402 |
| #404 | #402 |
