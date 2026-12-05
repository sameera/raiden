# Notes — nxs/epic-136

## 2026-11-29 — R1 check: panel and drawer on github.com and in the web view

- **Method:** Headless Chromium 1255 (Playwright). Raiden's real `tokens.css`, `components.css` and `app.css`, with the real shell, band-area and side-sheet classes, rendered in a shadow root:
  - github.com: `https://github.com/sameera/raiden?raiden`, signed out. Host placed the way `syncRaiden` places it, after `#repo-content-turbo-frame`, with that frame hidden.
  - Web view: a page with the web view's own `html, body { margin: 0 }` style. Host appended to the body, the way `boot` places it.
  - Each at 1280 × 800 (panel) and 600 × 800 (drawer, `left: 56px`), then the window scrolled 2000 px.
- **Result:** all four cases in place.

  | Host | Width | Layout | After a 2000 px scroll (top, bottom, left, right) | In place |
  |---|---|---|---|---|
  | github.com | 1280 | panel | 0, 800, 937, 1256 | yes |
  | github.com | 600 | drawer | 479, 800, 56, 600 | yes |
  | web view | 1280 | panel | 0, 800, 937, 1256 | yes |
  | web view | 600 | drawer | 479, 800, 56, 600 | yes |

  The drawer is 321 px tall: 40vh plus its 1 px top border.
- **Ancestors:** no box from the side sheet up to `<html>`, across the shadow boundary, has overflow other than visible, or a transform, filter, backdrop filter, perspective, `contain`, `container-type` or `will-change`.
- **Outcome:** GitHub's page breaks neither the panel nor the drawer, so R1's second, body-level Raiden mount is not built. `libs/app/src/sheetscroll.test.tsx` ("story #139, R1") fails if a Raiden rule above the side sheet gains one of those styles.
- **Limit:** the github.com page was loaded signed out, without the extension itself. A signed-in check with the built extension was not run. The probe used the same anchor `syncRaiden` uses.
