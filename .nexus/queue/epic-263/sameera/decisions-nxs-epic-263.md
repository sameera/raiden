## 2026-12-11 — Guarded save as a store method
- **Choice:** `Records.PutGuarded(pk, item, was)` compares a `rev` attribute; the handler retries 5 times, then answers a conflict.
- **Why:** The record's R1 asks for a guarded save, and a revision compare works the same in DynamoDB and the test store.
- **Refuted alternative:** A DynamoDB transaction over a read and a write; it needs a second request kind in the store for no gain.

## 2026-12-11 — Objective changes send the sprint's own save path, not the sync
- **Choice:** Settings reads the limit from the cached sync, or runs one sync when none is cached.
- **Why:** The limit rides on the sync answer (D10), so no new read route is needed.
- **Refuted alternative:** A separate read route for the limit.

## 2026-12-11 — A move names its place as "top" or the objective above it
- **Choice:** The move change carries `after`: "top" or the id of the objective it now sits directly below. Drag and keys both compute it with one function, `moveTarget`.
- **Why:** The record's Mechanism states the new place this way, and one function makes a drag and a key step save the same order.
- **Refuted alternative:** A numeric target index; it goes wrong when a teammate adds or removes an objective before the move lands.

## 2026-12-11 — The card shows queued moves applied and drops them on failure
- **Choice:** Pending moves are applied over the saved list for display; on a failed save the card shows the saved order, and Try again shows them again.
- **Why:** G17 asks the card to return to the saved order on failure, and a drag should feel immediate.
- **Refuted alternative:** Wait for the answer before reordering; the card would lag behind the drag.
