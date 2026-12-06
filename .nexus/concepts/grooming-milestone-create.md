---
title: Grooming Milestone Create
aliases: [new milestone, milestone create, create milestone, milestone form, title-taken, milestone-write-refused]
touches: [grooming-milestone-headers, github-sign-in, grooming-sync, raiden-github-writes]
last_updated_by: "#214"
status: active
verification: verified
---

# Grooming Milestone Create

A lead with the maintain or admin role creates a GitHub milestone from the Grooming board. Raiden's backend creates the milestone in GitHub as the signed-in lead, and the new milestone header appears without a reload. Raiden keeps no milestone of its own.

## How It Works

Grooming shows a New milestone control to every caller who may edit, whether or not the repository already has milestones. The form holds a title, an optional due date and an optional description. It checks its fields and names the one to fix. Save sends one request and stays disabled until the answer comes.

The backend checks the inputs again and asks GitHub for the caller's role with the caller's own token. Only after that check passes does it create one open milestone in the same repository, with the same token. The page sends the due date as a calendar day. The backend alone turns it into GitHub's time value, at noon UTC, so GitHub keeps the entered day.

After GitHub accepts, the backend writes the milestone as a synced record, in exactly the form the next sync would write, and returns it. The page adds it to its loaded milestones, so its header appears and the sprints in its date range sit under it. Moves the lead already made stay in place.

A refusal keeps the lead's values in the form and names a fixed cause. A title already in use gets its own cause. A missing App permission and a lead without write access share one cause.

## Key Invariants

1. A caller without the maintain or admin role sees no New milestone control, and the backend refuses their create before any GitHub write.
2. The create writes only to the repository whose role check passed in the same request.
3. The create uses the lead's token, never the App's own access, and the backend never stores, logs or returns the token.
4. Once GitHub has accepted a milestone, the answer is success, even when Raiden's record write fails or GitHub's answer cannot be read.
5. The page never shows GitHub's error text.
6. One Save creates at most one milestone, however many times the lead clicks.

## Integration Points

- [grooming-milestone-headers](grooming-milestone-headers.md) — a created milestone gets its header at once, and sprints sit under it by the existing header rules.
- [github-sign-in](github-sign-in.md) — the create uses the lead's token and needs the App's repository Issues permission at read and write.
- [grooming-sync](grooming-sync.md) — the create writes the same synced record the next sync would write, so that sync finds nothing to change.
- [raiden-github-writes](raiden-github-writes.md) — the milestone create is one of Raiden's five GitHub writes.

## Decision Log

### 2026-12-06 — #214 — A lead creates a GitHub milestone from Grooming
Epic #214 lets a lead group sprints under a new release without leaving Grooming. The backend makes the create as the lead, after the role check, so the check and the write's scope sit in one place that a script cannot skip. GitHub's GraphQL API has no mutation that creates a milestone, and the only permissions that allow it are repository Issues write and Pull requests write. Issues write is the smaller, so the App asks for it. The created milestone is recorded as the sync would record it, so Raiden keeps no copy that differs from GitHub. The answer is success once GitHub accepts, because a reported failure would invite a retry and a duplicate. A duplicate title gets its own fixed cause, because GitHub reports it with a documented code and the lead can fix it in the form. The due date is sent at noon UTC, which is the same calendar day in UTC and in US Pacific time. Refuted alternative: Pull requests write for the create. It allows the same issue edits plus pull request writes, so it grants more.
