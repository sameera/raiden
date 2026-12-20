## 2026-12-19 — The sprint-records check confirms repositories with one aliased GraphQL query per 100
- **Choice:** `POST /grooming/records` sends up to 100 aliased `repository(owner, name)` reads per GitHub request, with the caller's token, and reads a partition only for an alias GitHub returned.
- **Why:** one request confirms 100 repositories, and a repository GitHub hides comes back null, so its partition is never read.
- **Refuted alternative:** one identity read per repository, which is the same proof but hundreds of requests.

## 2026-12-19 — The reachable list carries a complete flag, and All Projects waits for it
- **Choice:** `useRepoList` returns `complete`, true only after a fresh complete load. The All Projects page starts discovery only then.
- **Why:** a kept list or a failed load looks like an empty list, and that would show the no-sprints message wrongly (G10).
- **Refuted alternative:** infer completeness from `loading` being false, which cannot tell a failed load from an empty one.

## 2026-12-19 — The progress count follows syncs, and the loads take their reads as a parameter
- **Choice:** "Loaded N of M" counts repositories whose sync has answered. The per-repository reads are an injectable `Reads` set that defaults to Grooming's own.
- **Why:** the sync is the per-repository step, and origin reads follow it. Injection lets tests pin grouping and failure rules without faking GitHub's GraphQL.
- **Refuted alternative:** count a repository only when its origin finished, which holds the count at 0 while the first syncs finish.

## 2026-12-19 — The issue sheet takes its scope from the row that opened it
- **Choice:** `open()` on the sheet api takes an optional scope repository, kept in the shown sheet and for every issue reached from inside it; the sheet is wrapped in that scope.
- **Why:** the provider sits above the origin group, so a context set per group never reaches the sheet (D9).
- **Refuted alternative:** read the repository from the clicked link's own address; it fails for short references that carry no repository.

## 2026-12-19 — Origins legend kept above the bands
- **Choice:** the origin name list from story #339 stays as a small legend, and the group headings use `data-group`.
- **Why:** it keeps story #339's tests and shows an origin whose sprints are all hidden by the filters.
- **Refuted alternative:** remove the list once bands exist.

## 2026-12-19 — The backlog lists only origins with unplanned issues, under one heading
- **Choice:** one "Backlog" section below the bands, with one group per origin that has open issues with no sprint, in origin-name order, reading the origin's stored backlog order.
- **Why:** an origin with nothing unplanned has nothing to show, and the filter then hides origins with no match by the same rule.
- **Refuted alternative:** a backlog column beside the bands as on Grooming's page; All Projects has no goals column or divider to share it with.

## 2026-12-19 — The sheet's per-origin sprint data travels with its scope
- **Choice:** `SheetScope` takes the origin's read-only sprint data and passes it through `open()`, so the open sheet holds it beside its scope and prefers it over the page-reported data.
- **Why:** the scope and its data then cannot disagree, and Back or a click inside the sheet keeps both together.
- **Refuted alternative:** the All Projects page reports a map of sprint data per lead repository through the layout, and the sheet looks it up by its scope.
