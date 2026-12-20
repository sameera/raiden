---
title: "Close Record: Groom across every project from one view"
epic: "#337"
feature: "All Projects"
date: 2026-12-19
nexus_version: 1.47.0
analyze: ran 2026-12-19 @ 5c89f7c65143cb839c036f8a3917ff7b60f0656d
record: "#346"
record_hash: 47ad28334b4c78f28ce2fcfd0f020d50e21b12b80e848f612f4db05aa5dc87de
range:
  - repo: sameera/raiden
    pr: 347
    base: 06508d1e571250c062ea284c2d7dfe40a99603a8
    head: e68b484077f0d7624ce72249b2d993b8a589617d
story_ranges:
  - story: "#338"
    ranges:
      - { repo: sameera/raiden, pr: 347, base: 06508d1e571250c062ea284c2d7dfe40a99603a8, head: e68b484077f0d7624ce72249b2d993b8a589617d }
  - story: "#339"
    ranges:
      - { repo: sameera/raiden, pr: 347, base: 06508d1e571250c062ea284c2d7dfe40a99603a8, head: e68b484077f0d7624ce72249b2d993b8a589617d }
  - story: "#340"
    ranges:
      - { repo: sameera/raiden, pr: 347, base: 06508d1e571250c062ea284c2d7dfe40a99603a8, head: e68b484077f0d7624ce72249b2d993b8a589617d }
  - story: "#341"
    ranges:
      - { repo: sameera/raiden, pr: 347, base: 06508d1e571250c062ea284c2d7dfe40a99603a8, head: e68b484077f0d7624ce72249b2d993b8a589617d }
landed_check:
  - story: "#338"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 347, result: unchanged }
  - story: "#339"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 347, result: unchanged }
  - story: "#340"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 347, result: unchanged }
  - story: "#341"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 347, result: unchanged }
---

# Close Record: Groom across every project from one view

## Key Decisions

- **D1 — All Projects is a third value of the one shared repository holder (#346).** the shared repository holder can hold a repository, "none" or the All Projects choice. Every existing read of the current repository returns "none" for All Projects. Only the shell, the banner breadcrumb and the repository menu see the third value. The option lives only in the banner's repository menu. **Why:** with one holder, the selection cannot disagree with itself, for example a repository and an All Projects flag both set. Every page that reads the current repository today already treats "none" safely, so no page can misread All Projects as a repository. The framed web view and the extension have no banner menu, so the option cannot appear there. **Refuted alternative:** keep the holder unchanged and hold an All Projects flag in the shell beside it. That touches no shared shape. But two holders can disagree after a pick, a remembered-value read or a list refresh, and each of those paths would then need a rule for which one wins.
- **D2 — Picking All Projects opens Grooming, and every other page asks for a repository (#346).** picking All Projects switches the shell to the Grooming page. While All Projects is chosen, every page other than Grooming shows the existing pick prompt. **Why:** #338 asks for Grooming to open on the pick and for the other pages to ask for a repository. The shell's single check above every page already shows the prompt, so no page needs its own branch. **Refuted alternative:** none
- **D3 — The All Projects choice is remembered in the existing remembered value (#346).** the choice is stored in the same login-tagged value as the remembered repository. A fresh repository list never clears it. **Why:** sign-out already removes this value, and a value written by another login is already ignored. So "signing out clears that choice" needs no new sign-out code. The rule that a complete list without the current repository clears it must skip All Projects, or the first list load would undo the choice. **Refuted alternative:** a separate stored key for All Projects. It keeps the repository value's shape. But it needs its own sign-out removal, its own login check and a rule for which key wins when both are set.
- **D4 — Discovery is a backend check over the person's reachable list, confirmed with GitHub as the person (#346).** the web view sends the reachable list to a new sprint-records check. The backend confirms each repository with GitHub as the signed-in person, in batches of up to 100. It reads only the partitions of confirmed repositories. It answers with those that hold a sprint record their own page would show. **Why:** names come only from GitHub reads made as the person, so a repository the person cannot read never shows. The GitHub confirmation also proves the token, so no caller can ask whether an arbitrary repository has Raiden records. The check reads one small slice per repository and writes nothing, so a repository nobody has opened in Grooming stays out. **Refuted alternative:** the backend scans the whole table for partitions with sprints, then confirms each one with GitHub. It finds repositories even if the person's list were incomplete. But it reads every team record on every load, it handles identities of repositories the person may not be allowed to know about, and it still needs one GitHub check per repository.
- **D5 — Each repository's data comes from the same fresh Grooming sync and reads its own page uses (#346).** for every repository in the answer, All Projects runs the existing Grooming sync and the existing backlog and sprint-value reads. It does not read stored records directly. **Why:** the epic's second success metric requires each origin to match its own Grooming page, and that page syncs on every open. Reusing the same reads and the same sprint rule makes the match hold by construction. **Refuted alternative:** a backend read that returns the stored partitions with no sync. It saves about four GitHub requests per repository. But it shows sprints that a visit to the repository's own page would correct, which breaks the match.
- **D6 — Group by the sync's backlog project, with one lead repository per origin (#346).** the origin is the backlog project the sync names, else the repository. Repositories that name the same project form one origin. Its backlog and sprint values are read once, through the lead repository, and the lead repository's sprints and row order are used. **Why:** the sync already names the backlog project by the one rule that both the backlog and the sprints use. Reading the project once halves the cost for shared projects, and each issue appears once. **Refuted alternative:** load each repository fully and remove duplicate issues afterwards. Every repository then stays exactly its own load. But it reads the same project once per repository, and two loads taken a moment apart can disagree on an issue's sprint.
- **D7 — Date bands by exact start and end, with Grooming's ended-sprint rules applied per origin (#346).** sprints with the same start and end date share one band, and bands follow date order. Inside a band there is one group per origin's sprint, headed by the origin's name and that sprint's name. Grooming's rules for hiding ended sprints, for the carry-over band and for the band filters apply within each origin, and the band filters use the same stored choices as Grooming. Milestone headers, goals and progress bars are not drawn. **Why:** #340 asks for exact-date bands, and the epic's assumption keeps Grooming's ended-sprint rules. Exact-date matching is simple and predictable. **Refuted alternative:** bands by calendar overlap, so sprints that overlap share a band. It fits teams with offset cadences. But the epic asks for exact dates, and overlap makes band edges depend on which origins are loaded.
- **D8 — A separate read-only page that reuses Grooming's rules and row parts (#346).** All Projects is its own page. It reuses Grooming's loads, its sprint rule, its row and band parts, its filters and the side sheet. It has no drag, move, order, sprint, milestone or goal controls. **Why:** the single-repository band page carries a large amount of edit, drag and form logic built around one repository. Threading origins through it would put the single-repository Grooming page at risk. A separate page cannot show an edit control by mistake, because it has none. **Refuted alternative:** run the existing band page with editing turned off. It needs less new layout code. But every edit path must be proven off, the out-of-scope parts such as goals, progress and milestone headers must be hidden one by one, and the single-origin structure still needs rewiring.
- **D9 — Each origin group, and the sheet opened from it, sees its lead repository as current (#346).** everything inside an origin group, and the issue sheet opened from a row in it, reads the origin's lead repository as the current repository. **Why:** issue links, short references and the sheet's reads take their repository from the shared holder, which reads "none" in All Projects. Setting it per origin makes them behave exactly as on that repository's own page, with no change to those parts. Issues from other repositories keep their repository label, as they do today. **Refuted alternative:** pass the repository to each link and sheet part. It is explicit. But it reverses the #50 decision that no parent passes the repository down, in about six parts.
- **D10 — Bounded, all-at-once loading, with a silent drop for a refused repository and a named note for other failures (#346).** at most four repositories load at once. The view shows when every load has answered, with "loaded N of M" until then. A repository GitHub refuses is dropped silently. A repository that fails for another reason is named in a note whose Try again reloads only the failed repositories, and the rest still show. The view writes no saved copy and reads none. **Why:** four at a time stays well under GitHub's limit on concurrent requests. Showing everything at once keeps bands from shifting while the lead reads, which is the layout shift #155 rejected. A refused repository must leave no trace. The person can read the name of a repository that failed for another reason, so naming it is safe and explains a missing origin. Raiden already lets one part of a page fail apart from the rest, as #127 and the lookup failure note do. **Refuted alternative:** show each origin as soon as its load lands. Content appears sooner. But bands and groups move while the lead reads, and a slow origin looks like an empty one.
- **D11 — The filter narrows loaded issues across origins, and a typed number does not search GitHub (#346).** the text filter matches loaded issues in every origin. Matches stay under their origin, and origins with no match are hidden. Grooming's typed-number GitHub lookup is not run in All Projects. A typed number matches loaded issues by number in every origin, with the same partial-number match as Grooming. The field's hint says it searches loaded issues only and that picking a repository finds closed issues. **Why:** the lookup searches one repository, and All Projects has none. #312 scoped the lookup to the current repository, and #341 needs only the filter. The hint keeps the rule from #312 that a lookup that finds nothing tells the lead why. **Refuted alternative:** none
- **POST /grooming/records confirms up to 100 repositories per aliased GraphQL request and reads a partition only for a returned alias** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** one request confirms 100 repositories, and a hidden repository comes back null **Refuted alternative:** one identity read per repository
- **useRepoList returns complete, and All Projects starts discovery only then** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** a kept or failed list looks empty and would show the no-sprints message wrongly (G10) **Refuted alternative:** infer completeness from loading being false
- **Loaded N of M counts answered syncs, and the per-repository reads are an injectable Reads set** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** the sync is the per-repository step, and injection lets tests pin grouping and failure rules **Refuted alternative:** count a repository only when its origin finished
- **the issue sheet's open() takes an optional scope repository, kept for issues reached inside the sheet** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** the provider sits above the origin group, so a per-group context never reaches the sheet (D9) **Refuted alternative:** read the repository from the clicked link's address
- **the origin name list stays as a legend above the bands** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** it keeps story #339's tests and shows an origin whose sprints are all filtered out **Refuted alternative:** remove the list once bands exist
- **one Backlog section below the bands, one group per origin with unplanned issues** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** an origin with nothing unplanned has nothing to show **Refuted alternative:** a backlog column beside the bands as on Grooming's page
- **SheetScope takes the origin's read-only sprint data and passes it through open(), so the open sheet holds it beside its scope and prefers it over the page-reported data** (a decision stub the verdict on sameera/raiden#347 confirmed). **Why:** the scope and its data then cannot disagree, and Back or a click inside the sheet keeps both together **Refuted alternative:** the page reports a map of sprint data per lead repository through the layout, and the sheet looks it up by its scope

## Deviation Rationale

none

## Guarantee Evidence

- G1 — tested
- G2 — tested
- G3 — tested
- G4 — tested
- G5 — tested
- G6 — judged
- G7 — tested
- G8 — tested
- G9 — tested
- G10 — tested
- G11 — tested
- G12 — tested
- G13 — tested
- G14 — tested
- G15 — tested
- G16 — tested
- G17 — tested
- G18 — tested
- G19 — tested
- G20 — tested
- G21 — tested
- G22 — tested
- G23 — tested
- G24 — judged
- G25 — tested

## Waived Stories

none

## Deferred Scope

none
