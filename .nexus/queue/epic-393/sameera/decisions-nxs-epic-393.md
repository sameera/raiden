## 2026-12-25 — TRIAGE_PLUS counts as the moderate role
- **Choice:** The access rule accepts `TRIAGE_PLUS` beside `MODERATE`.
- **Why:** GitHub's schema says `TRIAGE_PLUS` was renamed to `MODERATE` and goes away on 2027-04-01, so either name can mean the same role until then.
- **Refuted alternative:** Accept only the five names in the record, which could shut a moderator out with a failure.

## 2026-12-25 — The updates reads have their own repository query
- **Choice:** The sprint read sends a new `UpdatesRepo` query, and both reads take the judged fields from one constant.
- **Why:** The planning requests share `identityQuery`, and they must neither ask for nor carry anything about who may read updates.
- **Refuted alternative:** Add the visibility to `identityQuery`.

## 2026-12-25 — An error that hides the role does not fail a private repository
- **Choice:** `readableUpdates` judges the role and then drops GitHub's error on `viewerPermission`.
- **Why:** The history did not ask for the role before, so a private repository's history must not start to fail when GitHub cannot give it.
- **Refuted alternative:** Treat every error beside the repository as an unusable answer.

## 2026-12-25 — A missing list of issues is still a bad request
- **Choice:** Only an explicit empty `issues` list asks the access question. An absent or null list is refused as before.
- **Why:** A malformed request keeps its own cause.
- **Refuted alternative:** Read an absent list as an empty one.

## 2026-12-25 — One refused request hides the whole repository's updates
- **Choice:** When one of a repository's batched sprint reads is refused as not a member, every issue of that repository says that its updates are not shown.
- **Why:** A role can change between two requests, and the note says that the repository's updates are not shown.
- **Refuted alternative:** Mark only the issues of the refused request.

## 2026-12-25 — A sprint row says only that its updates are not shown
- **Choice:** Rows, epic headings and collapsed groups read "Updates are not shown", and the one note above the list gives the repository and the reason.
- **Why:** The reason is the same for every row of a refused repository, so repeating it adds length and no information.
- **Refuted alternative:** Repeat the explanation on each row.
