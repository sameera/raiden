## 2026-12-11 — Guarded save as a store method
- **Choice:** `Records.PutGuarded(pk, item, was)` compares a `rev` attribute; the handler retries 5 times, then answers a conflict.
- **Why:** The record's R1 asks for a guarded save, and a revision compare works the same in DynamoDB and the test store.
- **Refuted alternative:** A DynamoDB transaction over a read and a write; it needs a second request kind in the store for no gain.

## 2026-12-11 — Objective changes send the sprint's own save path, not the sync
- **Choice:** Settings reads the limit from the cached sync, or runs one sync when none is cached.
- **Why:** The limit rides on the sync answer (D10), so no new read route is needed.
- **Refuted alternative:** A separate read route for the limit.
