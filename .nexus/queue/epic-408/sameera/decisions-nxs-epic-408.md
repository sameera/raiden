## 2026-12-26 — One list of issues for badges, updates and the refusal note
- **Choice:** `headingsAndIssues` (sprint issues plus outside heading epics) feeds the pull request read, the updates read and the "not shown" note.
- **Why:** One list keeps the headings on the page and the issues read for them from drifting apart.
- **Refuted alternative:** Build a separate list of outside epics for the updates read alone.

## 2026-12-26 — Which rows never ask for an update
- **Choice:** A row asks only when its group has no epic (`group.epic === null`); `Updates` takes an `asked` flag that headings and initiative headers leave on.
- **Why:** The group already says whether an epic is above the issue, so the rows and the headings cannot disagree.
- **Refuted alternative:** Walk each row's parent chain again inside the row.
