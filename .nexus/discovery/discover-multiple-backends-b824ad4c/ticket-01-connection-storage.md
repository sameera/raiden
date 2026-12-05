---
title: "Where does the extension store its backend connections?"
type: research
status: open
blocked_by: [ticket-08-framed-web-view.md]
origin: none
claimed_by:
claimed_at:
resolved_at:
---

## Question

Which extension storage area holds the list of connected backends and each backend's sign-in record, and which parts of the extension may read it? `[asked: "Where connections are stored (the extension background worker has no localStorage)"]`

Today the worker keeps one sign-in record in extension storage under one key, and only the worker reads it. The answer must say whether that pattern extends to one record per backend, and whether connections sync across the person's browsers.

## Why it blocks

The settings page, the first-load prompt and the migration of people already signed in all read and write these connections. None of them can be stated as a stub until the storage area and the record shape are known.

## Evidence

From the `Explore` agent, 2026-12-03:

- The extension uses only `chrome.storage.local`. The manifest asks for `storage` and `identity` and has no `unlimitedStorage` (`apps/extension/manifest.json:20-23`). The worker wires `local` at `apps/extension/src/background.ts:10-15`. The sign-in record sits under `raiden.signin` (`apps/extension/src/worker.ts:17`).
- The content script uses the same `chrome.storage.local` as its preference store (`apps/extension/src/content.ts:28-35`) and passes that store to the app bundle. No `setAccessLevel` call exists. So the content script can read `raiden.signin` today. Only convention keeps the token in the worker. The github.com page itself cannot reach `chrome.storage`.
- The extension has no options page, no popup and no `action`. Every Raiden surface lives inside the github.com tab.
- `SignInRecord` is `{accessToken, expiresAt?, refreshToken?, login}` with no backend field. `RecordStore` holds one record with no key (`libs/shared/src/signin.ts:12-23`).
- Single-backend assumptions: the build-time define (`apps/extension/build.ts:15-20`, applied only to `background.js` at `:72`); one backend origin added to the manifest's host permissions (`apps/extension/src/team.ts:12-13`); one worker, one GitHub client, one sign-in pair (`background.ts:6`, `worker.ts:63,69,75`); one `backendUrl` in `startAttempt`, `backendPost`, `exchangeCode`, `refreshTokens`, `createGitHubClient` and `apiAddress` (`libs/shared/src/signin.ts`, `libs/shared/src/github.ts:35-66,110`). The web host repeats the pattern (`apps/web/src/signin.ts`, `apps/web/src/gateway.ts`).
- Chrome facts: `local` holds about 10 MB and stays on the device. `sync` holds about 100 KB and copies to every Chrome profile signed in with sync on, so a refresh token there would reach other machines. `session` is memory only and is closed to content scripts by default. Chrome's documentation says `chrome.storage` is not encrypted.
- A connection to a backend whose origin was not in the build-time host permission needs a runtime host-permission grant. The agent did not check this; it follows from `team.ts:12-13`.

## Resolution
