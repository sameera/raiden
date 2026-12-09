
## 2026-12-09 — Waiting note on rows through the existing Tooltip
- **Choice:** While the edit gate is shut, an editor's rows get `aria-description` plus the existing Tooltip around the row reference; headers get a title and `aria-description`.
- **Why:** Tooltip already shows on hover and focus; the description reaches screen readers.
- **Refuted alternative:** A native `title` alone, which shows on hover but not on focus.

## 2026-12-09 — Clear saved copies inside the sign-in record store
- **Choice:** `webRecordStore(local, saved)` clears every saved copy whenever its `set(null)` runs; Sign out, a refused renewal and the 401 path all pass through it. `clear` takes no lock because those callers already hold it; `put` takes the lock and checks the stored login.
- **Why:** One place covers every path that removes the sign-in, and the lock is not reentrant.
- **Refuted alternative:** Clearing only inside the Sign out step, which misses a refused renewal.
