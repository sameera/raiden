---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Engineers save daily updates to Raiden"
slug: engineers-save-daily-updates
created: 2026-12-23
type: enhancement
complexity: M
complexity_drivers: [a new kind of record in Raiden, the first caller that is not a browser, the first save open to engineers without the maintain role]
concepts: ["grooming-sync", "grooming-sprint-bands", "github-client", "github-sign-in", "sprint-goals", "grooming-sprint-assignments", "raiden-sprints"]
link: "#362"
record: "#369"
record_state: closed
---

# Epic: Engineers save daily updates to Raiden

## Description

Raiden gets an API that records an engineer's daily update on an issue. An update holds the engineer's own words, the next step and the date the engineer expects to finish it. Raiden keeps one update for each issue, engineer and day.

The updates come from `/dsu`, the stand-up skill in the `sameera/ripples` repository. `/dsu` talks to the engineer and sends Raiden the result. Raiden records what it receives. It does not question or judge the content. This epic builds Raiden's side only.

A lead cannot see today what moved on an issue in the engineer's own words, because stand-up notes are pasted into chat and lost. This epic makes Raiden keep them. No page shows the updates yet. The Active Sprint page (#363) and the issue history (#364) read them later.

## Success Metrics

- Every saved update matches the text the engineer sent, character for character.
- No update is ever recorded under a different person's GitHub account.
- An engineer who signs in once saves updates on each of the next 30 days without signing in again.

## Personas

The Developer in `docs/product/context.md` is the person who saves updates here.

## Smallest Usable Version

Raiden keeps one update per issue, engineer and day; An engineer saves only their own updates; A terminal tool signs in to Raiden once

## User Stories

### Story #365: Raiden keeps one update per issue, engineer and day

**As a** developer, **I want** Raiden to keep my update for each issue and day, **so that** my team can see later what moved and what I planned next.

## Acceptance Criteria

- [ ] AC1: **Given** an update with the engineer's words, a next step and its ETA, **when** it is saved, **then** Raiden keeps all three exactly as sent, against that issue, engineer and day, and answers with the update it kept
- [ ] AC2: **Given** an engineer already saved an update on an issue today, **when** they save another for the same issue and day, **then** the new one replaces it, and updates from other days and other engineers stay unchanged
- [ ] AC3: **Given** an engineer is blocked or has nothing new to report, **when** the update is saved with a blocked mark or a no-change mark, **then** Raiden keeps the mark with the update
- [ ] AC4: **Given** an update with no words and no no-change mark, a next step without an ETA, an ETA without a next step, a date that is not a real date, or words or a next step over 10,000 characters, **when** it is sent, **then** Raiden refuses it, names the field that is wrong and keeps nothing from it
- [ ] AC5: **Given** a developer who has only the published description of the save request, **when** they follow it, **then** they can save an update and recognize every refusal without reading Raiden's source

## Notes

- **story_type:** user
- **size:** M

An update may have no next step, for example when the issue is finished. Refusals check the form of an update, never what it says. No page shows updates yet, so the answer to a save is how a developer sees what Raiden kept. No release or backend update includes this story until #366 and #367 are done, because they add the checks that refuse strangers and sign-ins from other programs.

### Story #366: An engineer saves only their own updates

**As a** developer, **I want** updates under my name to come only from me, **so that** nobody can put words in my mouth.

## Acceptance Criteria

- [ ] AC1: **Given** a signed-in engineer, **when** they save an update, **then** Raiden records it under the GitHub account they signed in with, and a request that names another person cannot change that
- [ ] AC2: **Given** a request with no valid sign-in, **when** it is sent, **then** Raiden refuses it and keeps nothing
- [ ] AC3: **Given** a person without write access to the repository, **when** they try to save an update there, **then** Raiden refuses it and keeps nothing
- [ ] AC4: **Given** an issue that is not in the named repository, **when** an update for it is sent, **then** Raiden refuses it and keeps nothing

## Notes

- **story_type:** user
- **size:** S

On a public repository, any GitHub user can sign in. Requiring write access stops strangers from saving updates. Raiden's other saves need the maintain or admin role, which most engineers do not have. The engineer need not be assigned to the issue.

### Story #367: A terminal tool signs in to Raiden once

**As a** developer, **I want** to sign in to Raiden once from my terminal, **so that** saving my daily update never starts with a sign-in.

## Acceptance Criteria

- [ ] AC1: **Given** an engineer who has not signed in, **when** they start sign-in from a terminal and approve it on GitHub, **then** the tool can save updates as that engineer
- [ ] AC2: **Given** an engineer who signed in within the last 30 days and has not revoked it, **when** the tool saves an update, **then** the save works and the engineer is not asked to sign in again
- [ ] AC3: **Given** a sign-in that has expired or was revoked, **when** the tool tries to save, **then** Raiden answers that a new sign-in is needed, and that answer differs from every other refusal
- [ ] AC4: **Given** an engineer setting up the tool, **when** they sign in, **then** they are never asked to create a personal access token or to hold the team's client secret

## Notes

- **story_type:** user
- **size:** M

Raiden's sign-in serves only browsers today. An engineer signs in with GitHub's device flow, through a second, read-only GitHub App that the team registers for terminals. This story adds that App to the setup guide, gives the backend its settings, tells a tool which App to use, and makes a save accept only a sign-in from that App. A backend without those settings refuses every save with its own answer and otherwise works as before. `docs/system/standards/standards.md` requires the team's own Raiden GitHub Apps, which rules out reusing the GitHub command-line tool's own sign-in.

## Assumptions

- `/dsu` sends the engineer's local date as the update's day, and Raiden does not check that it is today
- An engineer can save an update on an open or a closed issue, because an issue may close on the day it is reported
- `/dsu` works out each issue's repository and number before it calls Raiden

## Out of Scope

- Changes to the `/dsu` skill in `sameera/ripples`: asking for the next step and its ETA, getting the engineer's approval of the text, calling Raiden, and signing in, keeping the sign-in and renewing it by the steps Raiden publishes
- Asking whether the last step is done, or judging what an update says
- Showing updates on the Active Sprint page (#363), and the history and chart in the issue sheet (#364)
- Posting updates to GitHub as comments
- Updates about work that has no issue, and deleting updates after a set time

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #365 | none |
| #366 | #365 |
| #367 | #366 |
