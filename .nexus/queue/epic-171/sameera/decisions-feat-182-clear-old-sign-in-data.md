## 2026-12-05 — Key list has no pending-attempt key
- **Choice:** `OLD_SIGN_IN_KEYS` lists the seven keys the pre-#169 content script and worker wrote: raiden.signin, sidebarCollapsed, groomBacklogWidth, groomSheetWidth, groomBandFilters, repository, repositories.
- **Why:** The old worker held the pending sign-in attempt in memory only, so it never reached storage.
- **Refuted alternative:** Add a guessed "raiden.signin-pending" key; the web view's key of that name lives in its own origin, not extension storage.

## 2026-12-05 — Read present keys, then remove only those
- **Choice:** `clearOldSignInData` gets the listed keys and calls remove only when some exist.
- **Why:** An empty storage then sees no write (G13).
- **Refuted alternative:** Call remove with the whole list every time.
