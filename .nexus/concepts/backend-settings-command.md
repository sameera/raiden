---
title: Backend Settings Command
aliases: [settings command, settings prompts, change backend settings, restart backend, turn saving on]
touches: [backend-settings, extension-build, aws-deployment]
last_updated_by: "#362"
status: active
verification: verified
---

# Backend Settings Command

A lead runs one command in a terminal to enter the backend's GitHub App settings. The command checks them, stores them, and restarts the backend so they apply at once.

## How It Works

The settings command takes no arguments. It asks for the client ID, an extension ID that may be blank, and the client secret at a hidden prompt. It then asks for the terminal App's client ID, which may be blank, and its client secret at a hidden prompt. A confirmed production environment file supplies these instead. It suggests the allowed origins and return addresses from the web view address and the extension ID. Piped standard input answers the prompts line by line.

After it writes the stores, the command changes one configuration value of the backend function that holds no secret. Lambda then starts fresh instances. The command waits for that update and checks health. It reports the stored extension ID, or says that no site may frame the web view. It ends by saying whether saving daily updates is on.

A blank terminal client ID on a later run turns saving off. The command refuses a terminal App when the deployed backend has no store for its secret, and tells the lead to update the backend first.

## Key Invariants

1. The settings command never takes a client secret as an argument and never writes one to disk.
2. After the settings command reports success, the next backend request uses the new values, with no code rebuilt.
3. The settings command refuses a malformed extension ID, half of the terminal App's settings, or the same client ID for both Apps, before it writes any store.

## Integration Points

- [backend-settings](backend-settings.md) — the command writes the three stores that page describes, and restarts the backend that reads them.
- [extension-build](extension-build.md) — teams enter the shared extension build's ID through this command.
- [aws-deployment](aws-deployment.md) — the command needs a deployed backend, and an older deployment needs a backend update before it can store a terminal App.

## Decision Log

### 2026-12-24 — #362 — split from backend-settings
The command now also takes the optional terminal App's settings. Only one half, or the main App's client ID again, is an entry mistake, so the command refuses it before it changes anything. Saving can be off without any error, so the last line says whether it is on. Trade-off: a lead who leaves the new question blank on a later run turns saving off. These rules and the third store pushed backend-settings past the word cap, so the command has its own page. A task that changes the prompts or the restart loads this page, and a task about what is stored and how the backend starts loads backend-settings. Refuted alternative: none.
