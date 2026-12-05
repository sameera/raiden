---
title: Raiden Tab Storage
aliases: [extension storage, content script storage, raiden preferences on github.com]
touches: [raiden-page-host, web-view-connections]
last_updated_by: "#169"
status: active
verification: verified
---

# Raiden Tab Storage

On github.com, the extension keeps no preferences, and its content script has no access to extension storage. The framed web view keeps its own preferences.

## How It Works

The content script on github.com writes nothing to github.com's storage and never reads or writes extension storage. Extension storage is closed to content scripts, so only the extension's own pages read the saved addresses. The sidebar and backlog-width choices the Raiden tab used to keep in extension storage are no longer read, so each person's choices reset once. The web view, framed or not, keeps its own preferences in its own address's storage.

## Key Invariants

1. Raiden preferences and the saved addresses are never written to github.com's own storage, and the content script never reads or writes extension storage.

## Integration Points

- [raiden-page-host](raiden-page-host.md) — the page host's content script follows this page's storage rule.
- [web-view-connections](web-view-connections.md) — the saved addresses live in extension storage, closed to the content script.

## Decision Log

### 2026-12-05 — #169 — Split from raiden-page-host: the content script keeps no storage
Split from raiden-page-host, which this epic's storage rule pushed past the word cap. This reverses the earlier choice that Raiden preferences on github.com live in the extension's own storage. Extension storage can be closed to content scripts only once the content script stops mounting the shell with a storage-backed preference store. The old layout keys stay in storage until #171 clears them. Refuted alternative: keep the extension's own pages as a fallback when no owner is connected, which would keep the content script's storage use.
