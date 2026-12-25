---
title: Backend Sign-In Settings
aliases: [aws settings, client secret store, sign-in settings store, terminal secret store]
touches: [aws-deployment, web-view-hosting, sign-in-exchange, terminal-sign-in, backend-settings-command]
last_updated_by: "#362"
status: active
verification: verified
---

# Backend Sign-In Settings

On AWS, the backend's GitHub App settings live in three secret stores in the team's account, in Secrets Manager or SSM Parameter Store. One store holds only the main App's client secret. One holds only the terminal App's client secret, and may be empty. The third holds both client IDs, the extension ID, the allowed return addresses and the allowed origins. A settings command writes them from the terminal and restarts the backend so the new values apply at once.

## How It Works

A production setting picks the service, defaulting to Secrets Manager, and each backend deploy applies it. The deployment creates empty Secrets Manager stores. It creates no parameters; the settings command does. It never writes a value, so a later deploy cannot reset the lead's.

A backend instance reads all three stores once when it starts. When the main App's settings are missing, sign-in stays off and health answers ok. When only the terminal App's settings are missing, saving daily updates stays off and everything else works. When a store cannot be read, the instance fails to start, so health fails. A local backend keeps reading its environment and needs no AWS account.

## Key Invariants

1. Neither client secret appears in a repository file, build output, deployment template, function configuration, command output or log line.
2. ~~The settings command never takes the client secret as an argument and never writes it to disk.~~ Moved to backend-settings-command.
3. The web view update never reads either client secret store.
4. ~~After the settings command reports success, the next backend request uses the new values, with no code rebuilt.~~ Moved to backend-settings-command.
5. Missing main App settings leave sign-in off with health ok. Missing terminal App settings leave only saving off with health ok. A store that cannot be read makes health fail.
6. ~~The settings command refuses a malformed extension ID before it writes either store.~~ Moved to backend-settings-command.
7. An unknown store choice stops the backend deploy.

## Integration Points

- [aws-deployment](aws-deployment.md) — the backend part creates the three empty stores when they are in Secrets Manager, and the web view update reads the client ID and extension ID from the sign-in settings store.
- [sign-in-exchange](sign-in-exchange.md) — the backend's code exchange uses the client secret, client ID, return addresses and origins these stores hold, never the terminal App's secret.
- [web-view-hosting](web-view-hosting.md) — the hosting's framing rule is built from the stored extension ID.
- [terminal-sign-in](terminal-sign-in.md) — saving daily updates is on only when these stores hold the terminal App's client ID and secret.
- [backend-settings-command](backend-settings-command.md) — the command checks and writes every value these stores hold, then restarts the backend.

## Decision Log

### 2026-11-28 — #96 — Settings in two secret stores, applied by restarting the backend
A secret passed through the deployment would sit in the generated templates, and an environment value would show in the function's configuration, so the settings live in Secrets Manager entries the deployment creates empty. The client secret has its own store, so the web view update can read the client ID without fetching the secret, and the web view's client ID always matches the backend's. A settings change restarts the backend instead of waiting for a timed re-read, so a lead who fixes a return address sees it work at once. Refuted alternative: SSM Parameter Store, which costs nothing. CloudFormation cannot create its secure values, so the command would create one outside the repository, and a plain parameter's template value would overwrite the lead's setting on a later deploy.

### 2026-12-05 — #170 — The sign-in settings store also holds the extension ID
The hosting needs the team's extension ID to say who may frame the web view. The ID lives in the sign-in settings store, because the web view update already reads that store without reading the client secret. The command refuses a malformed ID, because the ID goes into a response header. The new reciprocal edge to web-view-hosting records that the hosting depends on this value. Refuted alternative: a third store, or a deployment tool setting kept on disk. Either adds a copy that can go stale.

### 2026-12-05 — #171 — Reciprocal link from extension-build
The new extension-build page names this page as a neighbour, so this page names it back. The backend's code exchange moved from github-sign-in to sign-in-exchange, so that edge now points at the new page.

### 2026-12-05 — #203 — A team may keep the settings in SSM Parameter Store
Secrets Manager bills per secret, so a deployment can now keep both stores as encrypted parameters in SSM Parameter Store. This reverses the 2026-11-28 choice of Secrets Manager as the only service. Secrets Manager stays the default, so an existing deployment sees no change. CloudFormation cannot create an encrypted parameter, so with Parameter Store the deployment creates no store and the settings command creates both. A store's identifier says which service holds it: a name that starts with a slash is a parameter, and anything else is a secret. The backend and the commands therefore need no extra setting to keep in step. An unknown store choice stops the deploy, because a typo must not silently pick a service.

### 2026-12-24 — #362 — A third store holds the terminal App's secret
GitHub's check of a terminal sign-in needs the client ID and client secret of the App that issued it. The client ID joins the sign-in settings store, and the secret gets a store of its own. The backend reads the existing secret store as one plain value, so putting two secrets there would change its format, and going back to an earlier backend would break the web view's sign-in. Settings stored earlier still load. A local backend reads the same two optional values from its environment. Trade-off: each deployment gains a third secret, which AWS may charge for. The rules for the settings command, with the edge to extension-build, moved to the new backend-settings-command page, because this page passed the word cap. The new neighbour terminal-sign-in is recorded in this entry. Refuted alternative: keep both client secrets in the existing store. It needs no new store or right, but it lost because of that format change.
