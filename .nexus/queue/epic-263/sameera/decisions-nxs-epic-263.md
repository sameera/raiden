## 2026-12-10 — Objective list keeps a revision attribute and the store gains PutGuarded
- **Choice:** Each sprint's list record holds a `rev` counter. `Records.PutGuarded(item, prev)` replaces it only while `rev` still equals `prev` (DynamoDB condition expression), and the handler retries 5 times, then answers a conflict.
- **Why:** The record's R1 needs a guarded save so two changes at the same moment keep both.
- **Refuted alternative:** A DynamoDB transaction per change; it needs a read of every item and costs more for a list this small.

## 2026-12-10 — Objective limit is read through the Grooming sync in Settings
- **Choice:** The Settings field loads the limit and the may-edit flag by calling the Grooming sync, and writes through `POST /grooming/limit`.
- **Why:** The sync answer already carries both, so no read route is added.
- **Refuted alternative:** A separate read route for the limit; one more route and one more failure path for no new data.

## 2026-12-10 — Card write queue for objectives only in this story
- **Choice:** The objective editor owns its queue; the sprint goal field keeps its own write path until #268 moves it onto the same queue.
- **Why:** The record assigns the goal field's move onto the shared queue to #268.
- **Refuted alternative:** Rework the goal field's saving here; it would build #268's work in #266's commit.
