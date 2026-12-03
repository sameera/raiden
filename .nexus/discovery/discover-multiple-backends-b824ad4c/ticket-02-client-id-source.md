---
title: "Does each backend tell the extension its GitHub client ID?"
type: research
status: open
blocked_by: none
origin: none
claimed_by:
claimed_at:
resolved_at:
---

## Question

When the person adds a backend, does the extension ask that backend for its GitHub client ID, and if so, which unauthenticated endpoint answers and what else it returns? `[asked: "Whether each backend tells the extension its GitHub client ID"]`

The backend already reads the client ID from its sign-in settings store. The answer must say whether exposing it to any caller is safe, and how the backend's origin check applies to a caller that is not yet connected.

## Why it blocks

The connect prompt asks for different input depending on the answer: an address alone, or an address and a client ID. The per-backend sign-in cannot be stated until the extension knows where the client ID comes from.

## Evidence

## Resolution
