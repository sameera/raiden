## 2026-12-26 — Row order after joining the two reads
- **Choice:** The joined set keeps the open-items read's order, holding the current-sprint read's copy, and the current project sprint's rows are sorted back into the current-sprint read's order.
- **Why:** An ended project sprint can hold issues that a Raiden current sprint's assignment read also returned, and their project order must survive the join.
- **Refuted alternative:** Current-read answers first, then the rest, which puts those issues ahead of their project order.

## 2026-12-26 — The issue sheet's sprint changes in #415
- **Choice:** #415 passes the sheet each issue's placed sprint, ahead of #416.
- **Why:** Listing carried issues would otherwise make the sheet say they are in the current sprint.
- **Refuted alternative:** Leave the line for #416 and ship a false sprint name in between.

## 2026-12-26 — How the page tells a carried issue
- **Choice:** An issue is marked when its placed sprint ended before today, and only listed issues have a placed sprint.
- **Why:** The rule needs no current sprint, so it also holds between sprints (#417), and an unlisted epic or initiative can never be marked.
- **Refuted alternative:** Mark every listed issue whose sprint is not the current one.

## 2026-12-26 — One read path with and without a current sprint
- **Choice:** `loadActiveSprint` takes a null sprint through the same reads, join and placement, and the page draws one branch with the message above it.
- **Why:** Notes, retries, the list and the failure causes then cannot differ between sprints (417, D9).
- **Refuted alternative:** A separate carried-only load and page branch for days without a sprint.
