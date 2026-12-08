---
title: Built-in Web View Addresses
aliases: [built-in addresses, RAIDEN_WEB_VIEWS, preset web views, out-of-the-box backends, default connections]
touches: [extension-build, web-view-connections, owner-web-view-frame]
last_updated_by: "#251"
status: active
verification: verified
---

# Built-in Web View Addresses

A team may build web view addresses into the extension, so the Raiden tab shows those web views with no setup. A built-in address is read-only and is never saved to storage. A saved address for the same owner replaces it.

## How It Works

The build reads a list of owner and address pairs from the extension's settings file. Each pair must pass the same owner and address rules as the settings page. A malformed pair or an owner listed twice fails the build.

Each time the extension reads the addresses, it combines the built-in ones with the saved ones. For an owner with both, the saved address is in effect. The frame page looks the owner up in that combined list.

The settings page lists every address in effect. A built-in entry is marked as built in and has no Remove button. A saved entry that replaces a built-in one names the built-in address. Removing that saved entry returns the owner to the built-in address, and the page says so. When the person types an owner that has a built-in address, the page names that address before Save replaces it.

## Key Invariants

1. Built-in addresses are never written to storage.
2. A person cannot remove a built-in address.
3. A saved address replaces the built-in address for the same owner, and removing the saved address restores the built-in one.
4. Every built-in address passes the same owner and address rules as a saved one.

## Integration Points

- [extension-build](extension-build.md) — the build checks the built-in addresses and puts them in the frame page and the settings page.
- [web-view-connections](web-view-connections.md) — the settings page lists built-in addresses beside the saved ones, and a saved address replaces a built-in one.
- [owner-web-view-frame](owner-web-view-frame.md) — the frame page looks the owner up in the built-in addresses as well as the saved ones.

## Decision Log

### 2026-12-08 — #251 — Built-in addresses merged at read time, read-only
A team can ship several web view addresses in the extension so they work out of the box, and run-time addresses keep working. Built-in addresses are merged with the saved ones each time the addresses are read, and never written to storage. Writing them to storage would either miss addresses a later build adds or bring back ones the person replaced, and the merge keeps the build as the one source of built-in addresses. A built-in address cannot be removed, so nothing a team built in can be lost from one browser. A person can still point an owner elsewhere with a saved address. Refuted alternative: write the built-in addresses to storage on install. Every page would then read one list, but a later build could not add or change an address without overwriting the person's own choices.
