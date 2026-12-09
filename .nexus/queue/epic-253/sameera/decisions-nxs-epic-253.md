
## 2026-12-09 — Waiting note on rows through the existing Tooltip
- **Choice:** While the edit gate is shut, an editor's rows get `aria-description` plus the existing Tooltip around the row reference; headers get a title and `aria-description`.
- **Why:** Tooltip already shows on hover and focus; the description reaches screen readers.
- **Refuted alternative:** A native `title` alone, which shows on hover but not on focus.

## 2026-12-09 — Clear saved copies inside the sign-in record store
- **Choice:** `webRecordStore(local, saved)` clears every saved copy whenever its `set(null)` runs; Sign out, a refused renewal and the 401 path all pass through it. `clear` takes no lock because those callers already hold it; `put` takes the lock and checks the stored login.
- **Why:** One place covers every path that removes the sign-in, and the lock is not reentrant.
- **Refuted alternative:** Clearing only inside the Sign out step, which misses a refused renewal.

## 2026-12-09 — Refused access drops the last-seen lists in the page, not only the saved copy
- **Choice:** On cannot-read, cannot-read-project or signed-out, the page skips the remembered-bands branch, drops the in-memory entry and shows today's failure; the failure notice for a passing cause also prints the cause message.
- **Why:** D6 says refused access must not keep private issue data on screen, and the in-page memory entry would otherwise keep re-seeding the view on Try again.
- **Refuted alternative:** Remove only the saved copy and leave the shown lists until reload.

## 2026-12-09 — Group header waiting note: tooltip around the whole header
- **Choice:** Wrap the whole group header in the shared Tooltip while moves wait, and drop its native title.
- **Why:** The header itself takes keyboard focus, so only a wrapper around it receives the focus event; wrapping just the label would never show on header focus.
- **Refuted alternative:** Wrap only the header's label, as rows do with their link; it shows on hover but not when the header is focused.

## 2026-12-09 — Refusal during a saved-copy read tracked by a per-store removal count
- **Choice:** `removeSaved` bumps a per-store, per-key removal count; `readSaved` skips its write-back and returns null when the count changed since it began (re-checked before and after the `openedAt` write).
- **Why:** Keeps the guard inside `savedcopy.ts`, so every caller gets it and `readSaved`'s signature stays unchanged.
- **Refuted alternative:** A removed flag in `bands.tsx` checked before seeding, which cannot stop the `openedAt` write inside `readSaved`.

## 2026-12-09 — Waiting note on a row's focused link
- **Choice:** Append the waiting note to the issue link's own aria-description through an optional `note` prop on IssueLink.
- **Why:** The link is the row's focus target and already carries an aria-description, so one string keeps both texts without adding ids to the tooltip.
- **Refuted alternative:** aria-describedby pointing at a hidden note element with a per-row id.
