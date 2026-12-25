## 2026-12-25 — Sheet data through the page layout, not a sheet scope
- **Choice:** The Active Sprint page reports its sprint data to the issue sheet the way Grooming does, with `mayEdit: false`.
- **Why:** The sheet then follows the shell's repository and drops the data when the page closes.
- **Refuted alternative:** Wrap the rows in `SheetScope`, which would keep this page's data with a sheet opened from it.

## 2026-12-25 — Hidden items in the unfiltered project read
- **Choice:** Without the sprint filter, a hidden item is counted only when its iteration value names the current sprint; with the filter, every hidden item is counted.
- **Why:** The unfiltered read returns the whole project, and only the sprint's hidden issues belong in the note.
- **Refuted alternative:** Count every hidden item in the project.

## 2026-12-25 — Archived items checked on a real project (D2)
- **Choice:** The read sends `archivedStates: [ARCHIVED, NOT_ARCHIVED]` together with GitHub's item filter.
- **Why:** Checked read-only on 2026-12-25 on AwzmProject (project 4, 3 archived closed issues): with and without a filter, both states returned the archived items and the default left them out; that project has no iteration field, so the filter tried was not a sprint filter.
- **Refuted alternative:** A second read of the archived items only.

## 2026-12-25 — Property tests with a seeded generator
- **Choice:** Property tests generate worlds with a small seeded generator under vitest.
- **Why:** The repository has no property-testing library, and the story adds no dependency.
- **Refuted alternative:** Add fast-check.

## 2026-12-25 — "Issues with no epic" does not collapse
- **Choice:** Only an epic group with rows has a collapse control.
- **Why:** AC5 and D10's purpose speak of epic groups, and the last group has no epic to name the control after.
- **Refuted alternative:** Collapse the last group like the others.

## 2026-12-25 — Updates read as a new prefix query on the store
- **Choice:** `store.Records` gains `QueryNewest`, which reads one sort key prefix backwards in small pages until the caller stops it.
- **Why:** D7 reads each issue from its newest day and stops early, which the whole-partition `Query` cannot do.
- **Refuted alternative:** Query the whole updates partition once and filter in the handler.

## 2026-12-25 — Hidden epics above the sprint are skipped, not counted
- **Choice:** The ancestor read accepts a not-found or forbidden issue and ends the chain there, without adding to the hidden count.
- **Why:** G7 counts the sprint's issues only, and D3 says a hidden issue is no failure.
- **Refuted alternative:** Add hidden ancestors to the "not shown" note.

## 2026-12-25 — Pull request read fails as a whole
- **Choice:** Any GraphQL error, a missing node or a second page of closing pull requests fails the whole read, and every open issue falls back to its labels.
- **Why:** A partial answer could show a wrong badge with no warning.
- **Refuted alternative:** Keep the badges of the issues that did answer.

## 2026-12-25 — R1 check not run; no second sign of a missing permission
- **Choice:** The page treats only an error or unreadable answer from GitHub as "pull requests not read".
- **Why:** Checking what GitHub answers without the permission needs a change to the team's main App registration, which this checkout cannot make.
- **Refuted alternative:** Read the permission from `GET /user/installations` before anyone has seen GitHub stay silent.

## 2026-12-25 — R1 check run; GitHub reports the missing permission, so no second sign
- **Choice:** The page keeps treating a GraphQL error as "pull requests not read" and adds no other check.
- **Why:** A sign-in through an App with only Issues and Metadata read got `200` with `FORBIDDEN` "Resource not accessible by integration" and a null entry on two private repositories (awzmator #17, blackbox #2, merged closing PRs, `includeClosedPrs: true`), and got the pull requests with no error on public ones (including the open draft on raiden #384); the with-permission baseline was a `gh` OAuth sign-in, not the main App.
- **Refuted alternative:** Read the App's permissions from `GET /user/installations`.

## 2026-12-25 — A displaced same-day change is the last change
- **Choice:** When every shown entry is no change, a change that the same engineer's later update displaced from the shown day is returned as the last change, under that shown day.
- **Why:** The row must not say no change was reported when one was (385:AC3), although D7's mechanism speaks of an earlier day for the last change.
- **Refuted alternative:** Show the displaced change under its own saved date, which can be a day or two ahead of the lead's.

## 2026-12-25 — Save times and daily grouping (#392)
- **Choice:** Keep D8 and D10 for selecting updates. Use the latest save among the displayed day's engineers for freshness.
- **Why:** A timestamp answers when the server received the update while the engineer's day still identifies the daily report.
- **Refuted alternative:** Reorder reports by receipt time, which would let a backfill replace today's report.

## 2026-12-25 — Hidden pull requests skipped by item type, filter unchanged
- **Choice:** The sprint read skips a hidden item only when GitHub types it `PULL_REQUEST`; a `REDACTED` item still counts.
- **Why:** `is:issue` could not be shown to keep hidden issues, and `is:open is:issue` was seen to drop them, so an unreadable `REDACTED` pull request may still be counted.
- **Refuted alternative:** Add `is:issue` to the page's sprint filter.
