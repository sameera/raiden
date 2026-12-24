## 2026-12-24 — A second tree walk for the follow rule
- **Choice:** `followersOf` serves moves to another band; `subtreeOf` stays for the drop on the parent's own band.
- **Why:** The two drops now take different children (373:D1, 373:G17).
- **Refuted alternative:** one walk with a filter flag.

## 2026-12-24 — Sprint of an open parent the backlog did not list
- **Choice:** Reuse the found-issue placement rule (`foundBand`): a move made on the page, else the saved Raiden sprint, else none.
- **Why:** A second definition of "sprint" could move a child the page shows as out of step (373:D2).
- **Refuted alternative:** read only the saved assignments.

## 2026-12-24 — Epic #143 parent-drop tests
- **Choice:** The tests that move a whole subtree to another band use a fixture with every child in step; the shared fixture is unchanged.
- **Why:** The record retires 143:G1 for a move to another band, and the own-band and leaf tests still need a child out of step.
- **Refuted alternative:** edit the shared fixture.
