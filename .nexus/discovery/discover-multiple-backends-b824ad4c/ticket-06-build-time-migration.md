---
title: "What happens to the build-time backend address and client ID, and to people already signed in?"
type: council
status: open
blocked_by: [ticket-01-connection-storage.md, ticket-02-client-id-source.md]
origin: none
claimed_by:
claimed_at:
resolved_at:
---

## Question

Are `RAIDEN_BACKEND_URL` and `RAIDEN_GITHUB_CLIENT_ID` removed from the extension build, kept as a pre-filled first connection, or kept as a fallback? What does a person who is already signed in see after the update? `[asked: "What happens to the build-time RAIDEN_BACKEND_URL and client ID"]`

## Why it blocks

A migration stub cannot be stated until the build values' fate is decided. The answer also decides whether an existing install shows the first-load prompt at all.

## Evidence

## Resolution
