---
title: "What happens to the build-time backend address and client ID, and to people already signed in?"
type: council
status: resolved
blocked_by: [ticket-01-connection-storage.md, ticket-02-client-id-source.md]
origin: none
claimed_by: sameera
claimed_at: 2026-12-05T02:05:27+00:00
resolved_at: 2026-12-05T02:05:28+00:00
---

## Question

Are `RAIDEN_BACKEND_URL` and `RAIDEN_GITHUB_CLIENT_ID` removed from the extension build, kept as a pre-filled first connection, or kept as a fallback? What does a person who is already signed in see after the update? `[asked: "What happens to the build-time RAIDEN_BACKEND_URL and client ID"]`

## Why it blocks

A migration stub cannot be stated until the build values' fate is decided. The answer also decides whether an existing install shows the first-load prompt at all.

## Evidence

From the session, 2026-12-05:

- The extension also stops needing its backend host permission and the `identity` permission.
- `infra/src/commands/build-extension.ts` reads the backend address and client ID from the deployment. It no longer needs to.

## Resolution

- **Decided:** The extension build drops `RAIDEN_BACKEND_URL` and `RAIDEN_GITHUB_CLIENT_ID`. The web view build keeps both. One extension build then works for every team. `RAIDEN_EXTENSION_KEY` stays, because it fixes the extension's ID. On update, the extension deletes its old sign-in record and old preferences. The person then sees the connect prompt, and signs in once in the web view.
- **Why:** The extension no longer calls a backend, so the values have no use there. The old sign-in record holds a token that nothing would read. Raiden has no users yet, so one extra sign-in is a small cost.
- **Refuted alternative:** Use a build value as a pre-filled first connection. It saves one entry per person. It lost because each team would again need its own build, and the old value is a backend address, not a web view address.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
