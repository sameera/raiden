## 2026-12-25 — One access function for both update reads
- **Choice:** `readableUpdates` takes each read's own GraphQL query and decides who may read from the repository's identity.
- **Why:** The history needs the issue's identity from the same request, and #393 can still narrow both reads in one place.
- **Refuted alternative:** Ask `identityQuery` first and the issue's identity in a second request.

## 2026-12-25 — The size limit is measured on the whole response
- **Choice:** Marshal the whole API Gateway response and refuse with `history-too-long` above 6,000,000 bytes.
- **Why:** Lambda's limit counts the body after it is escaped again, so the body's own length understates it.
- **Refuted alternative:** Cap the number of updates or the body's length.

## 2026-12-25 — The history answer is keyed by the shown issue and the person
- **Choice:** `IssueSheetProvider` holds the answer and takes the signed-in login as `person`.
- **Why:** The provider stays mounted across sign-out, and its gateway keeps one identity, so the login is what tells people apart.
- **Refuted alternative:** Remount the provider when the login changes, which would close the open sheet.

## 2026-12-25 — The sprint check takes the sheet's Sprint fact as its input
- **Choice:** `historySprint` reads the `sprintAnswer` result and its band, and `gapRange` turns it into a date range for `dayList`.
- **Why:** The tab and the Sprint fact cannot disagree, and the chart can reuse the check.
- **Refuted alternative:** Look up the issue in `sprintData.assigned` again inside the tab.

## 2026-12-25 — The chart reads the same step walk as the list
- **Choice:** `walk` also records each step's updates and end date, and `chart.ts` turns those into values and lines.
- **Why:** The rules for when a step starts and ends stay in one place, so the list, the top of the tab and the chart cannot disagree.
- **Refuted alternative:** Walk the updates again inside the chart module.

## 2026-12-25 — A closed issue with an unknown closing day is drawn to its last update
- **Choice:** The solid lines stop at the shown day of the newest update.
- **Why:** The list claims no gap day in this case, and the chart should not claim the days either.
- **Refuted alternative:** Draw to today, or show no chart.

## 2026-12-25 — The chart is one focusable group with a live text under it
- **Choice:** The plot takes the arrow keys, its SVG is hidden from screen readers and the day's values sit in a `role="status"` block.
- **Why:** Screen readers then hear exactly the text the lead sees.
- **Refuted alternative:** A `slider` role with the values in `aria-valuetext`.
