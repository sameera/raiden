---
title: Owner Web View Frame
aliases: [frame page, connect prompt, owner web view, owner lookup]
touches: [raiden-page-host, framed-web-view, web-view-connections, built-in-web-view-addresses]
last_updated_by: "#251"
status: active
verification: verified
---

# Owner Web View Frame

In the Raiden tab, an extension page picks the web view of the repository's owner and frames it. When the owner has no built-in or saved address, the page shows a prompt with one Connect button. Nothing on github.com can choose which web view address is shown.

## How It Works

The page host places this frame page on the Raiden address, with the repository and the theme in its address fragment. The frame page takes the owner from the fragment's repository and looks the owner up in the built-in and saved addresses, ignoring letter case. A saved address replaces a built-in one for the same owner. It never reads a web view address from its own address.

When the owner has an address, the page frames that web view and copies the fragment onto it unchanged. A later change of repository or theme updates the web view in place while the address stays the same. A change to an owner with a different address loads that web view.

When the owner has no address, the page shows a prompt that names the owner. Connect opens the settings page in a new tab with the owner filled in. A missing or malformed repository shows neither the web view nor the prompt. Nothing shows until the first read of the saved addresses finishes, so a connected owner never flashes the prompt.

The page follows changes to the saved addresses made in another tab, with no reload by hand.

## Key Invariants

1. Only the owner, taken from the repository, reaches the frame page from github.com. The web view address always comes from the built-in or saved addresses.
2. The frame page only reads the saved addresses and never writes them.
3. A repository or theme change within one address updates the web view without reloading it.
4. A save, replace or remove for the current owner in another tab changes the open Raiden tab to match.
5. A missing or malformed repository shows no web view and no prompt.

## Integration Points

- [raiden-page-host](raiden-page-host.md) — the page host places the frame page and writes the repository and the theme into its address.
- [framed-web-view](framed-web-view.md) — the frame page frames the team's web view and copies the fragment onto it unchanged.
- [web-view-connections](web-view-connections.md) — the frame page reads the saved addresses, follows their changes, and Connect opens the settings page.
- [built-in-web-view-addresses](built-in-web-view-addresses.md) — the frame page also looks the owner up in the built-in addresses.

## Decision Log

### 2026-12-05 — #169 — An extension page chooses the web view from the owner
The address is chosen inside an extension page, so it never crosses into the github.com tab. Only an owner can be forged from github.com, and a forged fragment can at worst show a web view the person connected for that owner, or the prompt. The fragment is copied on unchanged, so the web view stays the only reader of its format. The page reloads the web view only when the owner's address differs, because one address may serve several owners and a reload throws away the web view's state. It follows the saved addresses through storage change events, which reach extension pages in every tab. Refuted alternative: rebuild the frame on every repository change. It is simpler, but every repository change would reload the web view. A second refuted alternative: repeat the lookup when the Raiden tab becomes visible again. It misses two tabs shown side by side.

### 2026-12-08 — #251 — The lookup includes built-in addresses
The frame page now looks the owner up in the built-in addresses as well as the saved ones, so an owner the build lists is framed with no setup. A saved address wins over a built-in one, so a person can still point an owner elsewhere. The built-in addresses come from the build, never from github.com, so only the owner still crosses from the github.com tab.
