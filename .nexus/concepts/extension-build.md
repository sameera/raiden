---
title: Extension Build
aliases: [shared extension build, extension key, extension id, release extension, extension permissions]
touches: [web-view-hosting, web-view-connections, built-in-web-view-addresses, backend-settings-command]
last_updated_by: "#362"
status: active
verification: verified
---

# Extension Build

By default one extension build works for every team. It holds no backend address and no GitHub client ID. Its build inputs are the extension key, which fixes the extension ID, and an optional list of built-in web view addresses.

## How It Works

With the key set, the built extension carries it, so every build made with that key has the same ID. A local build also succeeds without a key, and the browser then assigns an ID from the folder.

The extension asks for the storage permission only. It asks for no host permission and no identity permission. Its background worker holds no sign-in, token-renewal or GitHub-request code.

A team may list built-in web view addresses in the extension's settings file, as owner and address pairs. The build checks each pair with the same owner and address rules as the settings page. A malformed pair, or an owner listed twice, fails the build and names the bad pair. The addresses are built into the frame page and the settings page only. The github.com content script and the background worker never hold them. A build with built-in addresses is specific to the teams it lists, and each listed web view must still allow that build's extension ID.

The release build command reads only the key and the built-in addresses. It needs no deployed backend, no sign-in settings and no AWS read. It still requires the production settings file. It fails when the key is missing or a built-in address is malformed, and so does its check mode, which the release runs before deploying.

Each team still builds its own web view with its backend address, client ID and return address. A person tells the extension where that web view is on the settings page, unless the build already has its address.

One team builds the extension. Every team whose people use that build enters its extension ID in the team's own settings.

## Key Invariants

1. The built extension holds no backend address and no client ID.
2. Two builds made with the same key have the same extension ID.
3. The extension asks for no host permission and no identity permission.
4. A release build cannot be made without the key.
5. A malformed built-in address fails the build and the release check.
6. Built-in addresses reach only the frame page and the settings page.

## Integration Points

- [web-view-hosting](web-view-hosting.md) — the hosting lets a web view be framed only by the extension ID this build's key fixes.
- [web-view-connections](web-view-connections.md) — team addresses reach the extension as saved addresses at run time, or as built-in addresses from the build.
- [built-in-web-view-addresses](built-in-web-view-addresses.md) — the build checks the built-in addresses and puts them in the frame page and the settings page.
- [backend-settings-command](backend-settings-command.md) — each team enters the shared build's extension ID through the settings command.

## Decision Log

### 2026-12-05 — #171 — One build with the extension key as its only input
The extension no longer calls a backend, so a built-in backend address and client ID had no use and forced each team to build its own copy. The key stays because each team's web view allows framing only by one extension ID. The host permission and identity permission served only backend sign-in. The release command keeps its name and place, so the release and the guides keep one entry point, although its name still mentions a deployment. One team builds and the others enter that ID, because a person with one installed extension fails framing on a team whose rule names another ID. The settings command still suggests the extension's return address and origin, which an administrator may delete. Refuted alternative: keep a build-time backend address as a pre-filled first connection. It saves one entry per person, but each team would again need its own build. A second refuted alternative: retire the release command and call the plain build plus a key check, which changes the release flow for no behaviour gain.

### 2026-12-08 — #251 — Optional built-in web view addresses
A team can now build several web view addresses into the extension, so they work with no setup, and addresses saved at run time keep working. This relaxes the #171 rule that no team value is built in: a build with built-in addresses is specific to the teams it lists, and each listed web view must still allow that build's extension ID. Without built-in addresses, one build still serves every team. The addresses are one setting of owner and address pairs, because the settings file holds flat strings, and one setting gives one build input and one exported override. The check runs where the settings file is loaded, so the build and the release check share it and a malformed pair fails both early. Only the frame page and the settings page hold the addresses.

### 2026-12-24 — #362 — Reciprocal link from backend-settings-command
The settings command moved from backend-settings to backend-settings-command, so this page's edge now points there.
