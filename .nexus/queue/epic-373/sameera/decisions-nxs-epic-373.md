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

## 2026-12-24 — No child read without a linked project yet
- **Choice:** The page reads sub-issues after a move only when the sync names a source; story #376 removes that condition.
- **Why:** 373:D4 gives the no-project case to #376, with the remembered sprint it needs (373:D11).
- **Refuted alternative:** read in every repository now.

## 2026-12-24 — Child saves share the row saves' book
- **Choice:** Unlisted children are saved through `useMoves`, so each issue has one save in flight with the newest target waiting.
- **Why:** Two quick moves must land in order (373:G8).
- **Refuted alternative:** a separate save queue for children.

## 2026-12-24 — What outlives a visit to another page
- **Choice:** The save limit, the given sprints and the decision order are kept per signed-in connection (`childStore`), not per page instance.
- **Why:** A search goes on after the lead leaves Grooming, and a second limit would allow eight saves (373:G18).
- **Refuted alternative:** refs inside the Grooming page.

## 2026-12-24 — How a search knows the person left
- **Choice:** `LiveSource.watchPerson` counts sign-in changes, so signing back in as the same person does not revive a search.
- **Why:** 373:G16.
- **Refuted alternative:** compare the current login when a save starts.

## 2026-12-24 — Where the sheet gets a saved child's sprint
- **Choice:** The issue sheet reads the page's confirmed moves (`IssueSprintData.moved`) ahead of the synced assignments and the iteration reads.
- **Why:** Confirmed saves are already kept there and dropped once a newer load holds them (373:D11).
- **Refuted alternative:** a second memory of child sprints for the sheet.
