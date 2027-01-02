## 2027-01-02 — Carry-over split lives in its own list component
- **Choice:** `CarrySplitList` renders two `ActiveList`s, used by the single-repository page only.
- **Why:** Story #474 gives All Projects sections the same component; splitting inside `ActiveList` would have built it early.
- **Refuted alternative:** split inside `ActiveList`, which changes both pages at once.

## 2027-01-02 — Section-to-page parity tests ignore place until #474
- **Choice:** the parity tests in `allprojectssprint.test.tsx` compare rows, headings, updates and notes whatever their place, and current-sprint rows in order.
- **Why:** the single-repository page has the carry-over section and project sections do not yet.
- **Refuted alternative:** drop carried issues from the generated worlds, which would stop checking them.
