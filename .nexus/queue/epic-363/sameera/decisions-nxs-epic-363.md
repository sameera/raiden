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
