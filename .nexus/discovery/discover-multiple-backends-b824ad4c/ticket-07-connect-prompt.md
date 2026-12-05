---
title: "What does the person do to connect a backend, on first load and on the settings page?"
type: interview
status: open
blocked_by: [ticket-02-client-id-source.md]
origin: none
surface: "connect-a-backend prompt and settings page"
claimed_by:
claimed_at:
resolved_at:
---

## Question

What does the first-load prompt ask the person for, what does the settings page list for each connected backend, and in what order do connecting and signing in happen? `[asked: "on first load the extension asks the user to connect a backend"]`

## Why it blocks

The prompt and the settings page are the stubs a person sees first. They cannot be sized until the input, the order of steps and the per-backend controls are fixed.

## Evidence

From the `nxs-architect` agent, 2026-12-05, while the storage question was worked:

- github.com scripts can embed the extension page that holds the iframe. The agent advised that the person enter addresses only on a page that github.com cannot frame.

## Resolution
