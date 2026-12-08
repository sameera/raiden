---
title: Web View Connections
aliases: [saved addresses, settings page, connections, owner addresses, options page, toolbar icon]
touches: [owner-web-view-frame, raiden-tab-storage, extension-build, built-in-web-view-addresses]
last_updated_by: "#251"
status: active
verification: verified
---

# Web View Connections

The extension keeps a local map from each repository owner to the address of that owner's web view. A person lists, adds, replaces and removes these addresses on the extension's settings page. Content scripts on github.com cannot read or write the map. A build may also carry built-in addresses, which the page lists but cannot remove.

## How It Works

The saved addresses are one record in the extension's local storage, on this browser only. Each entry is keyed by the owner in lower case and holds the owner as typed and one address. One address may serve several owners.

Save checks that the owner is a valid GitHub owner name. The address must be a full address that uses https, or http on the host name localhost. It must carry no user name or password, and its fragment is dropped. A rejected value saves nothing, and the page says why. When the owner already has an address, the page names the current address, and Save replaces it.

Remove deletes only that owner's entry and sends no request to the web view. A note beside the list says the person stays signed in and should sign out in the Raiden tab first on a shared computer.

The settings page opens from Connect, with the owner filled in, from the toolbar icon, and as the extension's options page. An owner filled in this way saves nothing until the person presses Save. github.com can neither load nor frame the settings page.

The worker closes extension storage to content scripts on install and on every start-up.

The settings page also lists the built-in addresses the build carries.

## Key Invariants

1. Owners that differ only in letter case share one entry, and each owner has at most one address.
2. Only https addresses and addresses on localhost, with no user name or password, are saved.
3. A content script on github.com cannot read or write the saved addresses.
4. Opening the settings page saves nothing until the person presses Save.
5. Remove deletes only the entry.

## Integration Points

- [owner-web-view-frame](owner-web-view-frame.md) — the frame page reads the saved addresses and opens the settings page from Connect.
- [raiden-tab-storage](raiden-tab-storage.md) — the github.com content script has no access to the saved addresses.
- [extension-build](extension-build.md) — the build may carry built-in addresses; saved addresses tell the extension where every other web view is.
- [built-in-web-view-addresses](built-in-web-view-addresses.md) — the settings page lists built-in addresses beside the saved ones, and a saved address replaces a built-in one.

## Decision Log

### 2026-12-05 — #169 — One local record of owner addresses, closed to content scripts
A single record keyed by the lower-case owner gives case-insensitive matching and one address per owner, and a replace is one atomic write. Closing extension storage to content scripts keeps github.com from choosing or reading an address. That closing is a call made at run time, so a failure is logged. Dropping credentials and the fragment keeps a saved address from carrying data or clashing with the fragment the extension writes. Only the host name localhost is accepted, so a team that serves on 127.0.0.1 must use localhost. The manifest gains no host permission, so one shared build can serve every team. Refuted alternative: one storage key per owner. Per-key change events are slightly simpler, but listing needs a scan, and a key prefix is a weaker boundary than one record.

### 2026-12-05 — #171 — Reciprocal link from extension-build
The new extension-build page names this page as a neighbour, so this page names it back.

### 2026-12-08 — #251 — The settings page lists built-in addresses
A build may now carry built-in addresses, and the settings page lists them beside the saved ones so a person sees every address in effect. The rules for built-in addresses live on their own page, because they come from the build and are never saved. A saved address still replaces a built-in one for the same owner, so the saved-address rules here are unchanged.
