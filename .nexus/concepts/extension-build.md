---
title: Extension Build
aliases: [shared extension build, extension key, extension id, release extension, extension permissions]
touches: [web-view-hosting, backend-settings, web-view-connections]
last_updated_by: "#171"
status: active
verification: verified
---

# Extension Build

One extension build works for every team. It holds no backend address and no GitHub client ID. Its only build input is the extension key, which fixes the extension ID.

## How It Works

With the key set, the built extension carries it, so every build made with that key has the same ID. A local build also succeeds without a key, and the browser then assigns an ID from the folder.

The extension asks for the storage permission only. It asks for no host permission and no identity permission. Its background worker holds no sign-in, token-renewal or GitHub-request code.

The release build command reads only the key. It needs no deployed backend, no sign-in settings and no AWS read. It still requires the production settings file. It fails when the key is missing, and so does its check mode, which the release runs before deploying.

Each team still builds its own web view with its backend address, client ID and return address. A person tells the extension where that web view is on the settings page.

One team builds the extension. Every team whose people use that build enters its extension ID in the team's own settings.

## Key Invariants

1. The built extension holds no backend address and no client ID.
2. Two builds made with the same key have the same extension ID.
3. The extension asks for no host permission and no identity permission.
4. A release build cannot be made without the key.

## Integration Points

- [web-view-hosting](web-view-hosting.md) — the hosting lets a web view be framed only by the extension ID this build's key fixes.
- [backend-settings](backend-settings.md) — each team enters the shared build's extension ID through the settings command.
- [web-view-connections](web-view-connections.md) — team addresses reach the extension through saved addresses at run time, not through the build.

## Decision Log

### 2026-12-05 — #171 — One build with the extension key as its only input
The extension no longer calls a backend, so a built-in backend address and client ID had no use and forced each team to build its own copy. The key stays because each team's web view allows framing only by one extension ID. The host permission and identity permission served only backend sign-in. The release command keeps its name and place, so the release and the guides keep one entry point, although its name still mentions a deployment. One team builds and the others enter that ID, because a person with one installed extension fails framing on a team whose rule names another ID. The settings command still suggests the extension's return address and origin, which an administrator may delete. Refuted alternative: keep a build-time backend address as a pre-filled first connection. It saves one entry per person, but each team would again need its own build. A second refuted alternative: retire the release command and call the plain build plus a key check, which changes the release flow for no behaviour gain.
