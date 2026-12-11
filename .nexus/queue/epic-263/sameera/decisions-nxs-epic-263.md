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

## 2026-12-10 — A drag starts from a handle span and carries its own marker type
- **Choice:** Each row has a draggable handle that sets only `application/x-raiden-objective`; the row and its field are not draggable. A drop is taken only while the same card's drag is running.
- **Why:** Issue drop targets accept only the issue-row marker, so an objective drag cannot move an issue, and a text field inside a draggable row would lose text selection.
- **Refuted alternative:** Make the whole row draggable with the issue marker's type; it would let band drop targets take an objective.

## 2026-12-10 — A move while a failed change waits is drawn at once and queued
- **Choice:** After a failure the card shows the saved order; a later move is drawn over the rows shown and queued behind the failure, and Try again sends the failed change, then the rest in order.
- **Why:** The record says later changes wait and Try again sends the rest in order (D6).
- **Refuted alternative:** Ignore moves while a failure is open; it would break "later changes wait".

## 2026-12-10 — One shared CardQueue object per card, tasks coalesce only for the goal
- **Choice:** `CardQueue` (cardqueue.ts) runs generic write tasks one at a time and stops on a failure until `retry`. A `SprintPlan` wrapper in bands.tsx gives the goal field and the objectives the same instance. A goal write not yet started takes the newest text instead of queueing another.
- **Why:** D6 asks for one queue per card shared by both, and the goal's existing "last text left in the field wins" rule must hold.
- **Refuted alternative:** A lock each editor takes around its writes; it cannot keep the order between a goal save and later objective changes.

## 2026-12-10 — A change refused for good leaves the card queue; Try again re-adds its kept text
- **Choice:** A change the server refuses as gone or past the limit leaves the card queue at once; its row keeps the text as an unsaved row, and Try again (or leaving the edited row) sends it as an add.
- **Why:** Resending the same change is refused again, so holding it blocked every later change, the sprint goal included (analyze F1).
- **Refuted alternative:** Move the refused text into the add row, which loses the text when the sprint is at its limit and the add row is hidden.
