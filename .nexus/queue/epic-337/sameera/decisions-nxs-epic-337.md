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
