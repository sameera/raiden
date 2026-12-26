## 2026-12-26 — Row order after joining the two reads
- **Choice:** The joined set keeps the open-items read's order, holding the current-sprint read's copy, and the current project sprint's rows are sorted back into the current-sprint read's order.
- **Why:** An ended project sprint can hold issues that a Raiden current sprint's assignment read also returned, and their project order must survive the join.
- **Refuted alternative:** Current-read answers first, then the rest, which puts those issues ahead of their project order.

## 2026-12-26 — The issue sheet's sprint changes in #415
- **Choice:** #415 passes the sheet each issue's placed sprint, ahead of #416.
- **Why:** Listing carried issues would otherwise make the sheet say they are in the current sprint.
- **Refuted alternative:** Leave the line for #416 and ship a false sprint name in between.
