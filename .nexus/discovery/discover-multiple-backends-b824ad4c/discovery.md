---
destination_accepted: 2026-12-03
feature: "Project Context"
feature_path: docs/features/project-context
status: open
---

# Discovery: Multiple backends in the extension

## Destination

This discovery is done when every functional goal of **Multiple backends in the extension** can be stated as a backlog stub of size M or smaller — a one-line goal, an S or M estimate, and candidate story titles.

In scope for that judgement: the first-load connect prompt and the settings page for adding and removing backends; where connections are stored; per-backend GitHub sign-in and how each backend supplies its client ID; the new backend API that lists a backend's owners and repos; the joined repository list and which backend wins on overlap; whether the web view gets the same flow; what happens to the build-time `RAIDEN_BACKEND_URL` and client ID, and to people already signed in.

Beyond it: a hosted directory of backends or any multi-tenant service; changes to the GitHub App's permissions; data sync between backends.

## Resolved decisions

<!-- Append-only. One line per resolved ticket, order-insensitive. -->

## Not yet specified

- Each backend answers only the origins in its settings. A connected backend must already list the extension's origin. Whether every team shares one extension build or builds its own decides how a backend learns that origin. `[inferred]`
- What the sign-in control in the sidebar shows when the person is signed in to some connected backends and not to others. `[inferred]`
- How the Grooming sync and the sprint-goal records choose the backend for the current repository. `[inferred]` {off: ticket-04-overlap-winner.md}
- What happens to a backend's sign-in record and the kept repository list when the person removes that backend's connection. `[inferred]`

## Out of scope

- A hosted directory of backends, or any shared multi-tenant service. The product context rules out multi-tenant SaaS. `[inferred]`
- Changes to the GitHub App's permissions. `[inferred]`
- Copying sprint goals or synced records from one backend to another. `[inferred]`
