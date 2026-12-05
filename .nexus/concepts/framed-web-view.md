---
title: Framed Web View
aliases: [framed mode, framed web view, address fragment, web view in the raiden tab]
touches: [raiden-web-view, framed-popup-sign-in, raiden-host-theme, web-view-sign-out, raiden-app-shell, web-view-hosting, owner-web-view-frame]
last_updated_by: "#170"
status: active
verification: verified
---

# Framed Web View

A team's web view runs in framed mode when the Raiden tab on github.com frames it. In framed mode it shows the repository and the theme of the GitHub page around it, hides the parts GitHub's header already shows, and puts the username and Sign out in its sidebar. Outside a frame, the web view works as it did before.

## How It Works

At start-up the web view checks one fact: whether it is the top-level page. It enters framed mode only when it is not. A fragment alone never turns framed mode on, and outside a frame the fragment is never read.

In framed mode the address fragment carries a repository and a theme, already resolved to light or dark. A missing or malformed repository gives the no-repository state. A missing or unknown theme gives the system preference. When the fragment changes, the page shows the new repository or theme without a reload.

The framed web view mounts the shell with no banner, so it shows no repository menu, and it neither loads nor remembers a repository list. The sidebar shows the username and Sign out. The person signs in through a popup.

## Key Invariants

1. Only running inside a frame turns framed mode on.
2. Outside a frame, the web view ignores the fragment and keeps its banner, repository menu, system theme, full-page sign-in and its sign-out reload without the fragment.
3. A framed web view does not load, store or show a repository list.
4. The fragment holds only the repository and the theme, never a token or a login.

## Integration Points

- [raiden-web-view](raiden-web-view.md) — framed mode is the web view running inside the Raiden tab.
- [framed-popup-sign-in](framed-popup-sign-in.md) — the framed web view signs in through a popup.
- [raiden-host-theme](raiden-host-theme.md) — in framed mode, the theme comes from the fragment.
- [web-view-sign-out](web-view-sign-out.md) — in framed mode, Sign out sits in the sidebar and the reload keeps the fragment.
- [raiden-app-shell](raiden-app-shell.md) — the framed web view mounts the shell with no banner and supplies a sign-out step.
- [web-view-hosting](web-view-hosting.md) — on AWS, the hosting lets only the extension with the stored ID, on github.com, frame the web view.
- [owner-web-view-frame](owner-web-view-frame.md) — the extension's frame page frames this web view and copies its fragment on unchanged.

## Decision Log

### 2026-12-05 — #168 — Split from raiden-web-view: framed mode keyed on being framed, fed by the fragment
Split from raiden-web-view, which framed mode pushed past the word cap. Framed mode depends only on the web view not being the top-level page, because the standalone web view must behave exactly as before, and a fragment that decided the mode would let any link strip its banner. The fragment carries the repository and the theme, because it survives a reload of the frame. The frame keeps no repository list, because the menu that uses it is hidden and the list holds private names. The fragment uses key and value pairs, so values can be added or reordered later. Refuted alternative: turn framed mode on with a marker in the fragment. It is easy to test in a plain tab, but any link could then flip the standalone web view into a mode without a repository menu.

### 2026-12-05 — #170 — Reciprocal link from web-view-hosting
The hosting's framing rule decides which page may frame the web view, and so where framed mode can run on AWS.

### 2026-12-05 — #169 — Reciprocal link from owner-web-view-frame
The new owner-web-view-frame page names this page as a neighbour, so this page names it back.
