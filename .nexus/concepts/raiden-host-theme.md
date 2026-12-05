---
title: Raiden Host Theme
aliases: [theme, color mode, host colors, light and dark]
touches: [raiden-page-host, raiden-web-view, framed-web-view]
last_updated_by: "#168"
status: active
verification: verified
---

# Raiden Host Theme

Each host decides whether the Raiden pages use light or dark colors. On github.com they follow GitHub's color mode. The standalone web view follows the system preference, and the framed web view follows the theme in its address fragment.

## How It Works

On github.com, colors follow GitHub's color mode. When that mode is "auto", the system preference decides. The standalone web view follows the system preference only. The framed web view uses the theme named in its fragment, and uses the system preference only when the fragment names no valid theme. While the fragment names a theme, a system preference change does not change the frame's colors. The result is set on the host and changes live when its source changes.

## Key Invariants

1. On github.com, the host's colors always match GitHub's resolved color mode. In the web view, they match the system color preference, or, in framed mode, the theme in the address fragment.

## Integration Points

- [raiden-page-host](raiden-page-host.md) — the extension host sets the colors from GitHub's color mode.
- [raiden-web-view](raiden-web-view.md) — the standalone web view sets the colors from the system preference.
- [framed-web-view](framed-web-view.md) — the framed web view sets the colors from its fragment.

## Decision Log

### 2026-12-05 — #168 — Split from raiden-page-host: the framed web view takes its theme from the fragment
Split from raiden-page-host, which the framed theme pushed past the word cap. The page host's invariant 3 moves here and gains the framed case. The frame cannot read GitHub's color mode, so the extension sends a theme already resolved to light or dark in the fragment. Refuted alternative: none.
