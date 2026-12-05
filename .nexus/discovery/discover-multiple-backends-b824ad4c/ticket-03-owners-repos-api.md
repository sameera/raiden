---
title: "What does the backend API that lists a backend's owners and repos return?"
type: council
status: resolved
blocked_by: [ticket-08-framed-web-view.md]
origin: none
claimed_by: sameera
claimed_at: 2026-12-05T02:05:24+00:00
resolved_at: 2026-12-05T02:05:25+00:00
---

## Question

What does the new backend endpoint return: owners only, explicit repositories, or both? Where does the backend's operator configure that list, and does the endpoint answer before the person signs in? `[asked: "The new backend API that lists a backend's owners and repos"]`

## Why it blocks

The joined repository list and the overlap rule both depend on what a backend declares. The backend stub cannot be sized until the endpoint's shape and its configuration source are fixed.

## Evidence

## Resolution

- **Decided:** The API is not built. The person says which owner a web view address serves when they connect it. GitHub decides which repositories the person can open, through the team's GitHub App.
- **Why:** The extension needs only one fact: which address to show for the current repository's owner. The GitHub page already names that owner. A public list would also show private repository names.
- **Refuted alternative:** A backend endpoint that returns the owners it serves, so that one entry connects them all. It lost because each operator would have to keep the list up to date to save the person a few entries.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
