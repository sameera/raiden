
## 2026-12-09 — Waiting note on rows through the existing Tooltip
- **Choice:** While the edit gate is shut, an editor's rows get `aria-description` plus the existing Tooltip around the row reference; headers get a title and `aria-description`.
- **Why:** Tooltip already shows on hover and focus; the description reaches screen readers.
- **Refuted alternative:** A native `title` alone, which shows on hover but not on focus.
