---
title: Raiden Tab Storage
aliases: [extension storage, content script storage, raiden preferences on github.com]
touches: [raiden-page-host, web-view-connections, web-view-sign-in-record]
last_updated_by: "#362"
status: active
verification: verified
---

# Raiden Tab Storage

On github.com, the extension keeps no preferences, and its content script has no access to extension storage. The framed web view keeps its own preferences.

## How It Works

The content script on github.com writes nothing to github.com's storage and never reads or writes extension storage. Extension storage is closed to content scripts, so only the extension's own pages read the saved addresses. The sidebar and backlog-width choices the Raiden tab used to keep in extension storage are no longer read, so each person's choices reset once.

On install and on update, the extension deletes what versions without the frame stored: the sign-in record, the layout choices, the Grooming band filters, the remembered repository and the kept repository list. It deletes only these named items, so saved addresses and anything added later survive. With none present it writes nothing. A failure is logged and the extension keeps running. The web view, framed or not, keeps its own preferences in its own address's storage.

## Key Invariants

1. Raiden preferences and the saved addresses are never written to github.com's own storage, and the content script never reads or writes extension storage.
2. After an install or update whose cleanup succeeds, extension storage holds no old sign-in record, token or old preference.
3. The cleanup never removes the saved addresses, and running it again changes nothing.

## Integration Points

- [raiden-page-host](raiden-page-host.md) — the page host's content script follows this page's storage rule.
- [web-view-connections](web-view-connections.md) — the saved addresses live in extension storage, closed to the content script.
- [web-view-sign-in-record](web-view-sign-in-record.md) — the sign-in record an older version stored is among the items deleted.

## Decision Log

### 2026-12-05 — #169 — Split from raiden-page-host: the content script keeps no storage
Split from raiden-page-host, which this epic's storage rule pushed past the word cap. This reverses the earlier choice that Raiden preferences on github.com live in the extension's own storage. Extension storage can be closed to content scripts only once the content script stops mounting the shell with a storage-backed preference store. The old layout keys stay in storage until #171 clears them. Refuted alternative: keep the extension's own pages as a fallback when no owner is connected, which would keep the content script's storage use.

### 2026-12-05 — #171 — Install and update delete the old sign-in data by name
People who signed in under the old extension would keep an unused token in their browser, so install and update now delete the old items by name. Deleting by name protects the saved addresses and any later item. The cost is that an item missing from the list survives. The pending sign-in attempt is not on the list, because the old extension held it in memory only. Refuted alternative: delete everything except the saved addresses, gated on the previous version. It catches unlisted items, but the version check can be wrong, and a forgotten keep-list entry would silently delete new data.

### 2026-12-24 — #362 — Reciprocal link from web-view-sign-in-record
Where a sign-in is kept moved from github-sign-in to web-view-sign-in-record, so this page's edge now points there.
