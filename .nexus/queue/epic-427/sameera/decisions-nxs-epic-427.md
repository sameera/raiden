## 2026-12-27 — "Blocked" badge wraps its pill in a button
- **Choice:** A native `button.rd-issue-sheet__blocked` around the pill span, rendered only for the blocked badge.
- **Why:** A native button gives focus, Enter and Space without key handlers, and the pill keeps its own markup and style.
- **Refuted alternative:** Put the `rd-pill` classes on the button itself.
