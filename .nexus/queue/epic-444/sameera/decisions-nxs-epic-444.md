## 2027-01-01 — How a refusal is read as missing file access (#445)
- **Choice:** A 403 that is not a rate limit, whose `x-accepted-github-permissions` header names `contents` and whose message is "Resource not accessible by integration".
- **Why:** The header lists what the endpoint accepts, so another 403 such as an IP allow list could carry it too; the hand check of record risk R1 has not yet confirmed either value.
- **Refuted alternative:** The header alone, which survives a change of GitHub's message text.

## 2027-01-01 — `POST /features/graph` before any graph exists (#445)
- **Choice:** The route makes the access read and reads the newest commit, then answers `missing-file-access` or `build-due`.
- **Why:** With no kept graph a build is always due, and the commit read is the build's first file read, so the story can answer for file access now.
- **Refuted alternative:** Reader functions only, with no route until #446.

## 2027-01-01 — How the page asks for a build (#446)
- **Choice:** `POST /features/graph` with `"build": true` builds; without it the request is an opening.
- **Why:** Both need the same origin, token and repository checks, and the route is already listed for preflight.
- **Refuted alternative:** A second route for builds.

## 2027-01-01 — Which part of the distill merge list #446 builds (#446)
- **Choice:** A build lists the distill merges of the last 24 hours, checks its commit against them and stores the merge marks; an opening with a usable graph answers current and checks nothing.
- **Why:** D6 and the claim's second read (G14) need the list in a build, while finding that a build is due is D5, delivered by #449.
- **Refuted alternative:** Leave the list and the marks to #449, so a build checks nothing.

## 2027-01-01 — Strongly consistent reads of the graph partition (#446)
- **Choice:** `QueryConsistent`, a consistent `Query` by sort key prefix.
- **Why:** The Lambda role already has `dynamodb:Query`, so existing deployments need no new permission.
- **Refuted alternative:** `GetItem`, which needs `dynamodb:GetItem`.

## 2027-01-01 — Naming both missing accesses (#446)
- **Choice:** The state stays `missing-file-access` and `alsoMissing` holds `pull-request-access`.
- **Why:** Every field of an answer without a graph stays a string, as the #445 answer and its tests have it.
- **Refuted alternative:** A list of the missing accesses.

## 2027-01-01 — What the page does while another build runs (#447)
- **Choice:** The page says the graph is being built and asks nothing more until it opens again.
- **Why:** The 3 second re-ask is D4's page part, which #449 delivers.
- **Refuted alternative:** Poll in #447, which builds another story's work.

## 2027-01-01 — Where the picture's rules live (#447)
- **Choice:** Sizes, placing, fit, zoom and name positions are pure functions in `graphlayout.ts`; `graphview.tsx` only draws and reads the pointer.
- **Why:** jsdom measures nothing, so the rules are testable only apart from the SVG.
- **Refuted alternative:** One component holding both, as the prototype's script does.

## 2027-01-01 — Where the commit shows and how its time reads (#448)
- **Choice:** A line under the title, on every answer that carries a graph, with the time in the person's zone and the `en-US` form the other pages use.
- **Why:** An empty graph has no picture or toolbar, and D11 still shows its commit and build time.
- **Refuted alternative:** Beside Fit to view, which an empty graph does not have.

## 2027-01-01 — What a poll that finds a build due does (#449)
- **Choice:** After a wait, `build-due` with the same graph reads as the other build failing; with a newly kept graph, the page builds as on an opening.
- **Why:** The page must start no build after another's failed one (G15), but a merge can land after a build that succeeded.
- **Refuted alternative:** Treat every `build-due` after a wait as a failure.

## 2027-01-01 — The answer for a check that failed (#449)
- **Choice:** An opening that cannot check answers state `check-failed` with the kept graph, also on a rate limit.
- **Why:** The kept graph has to stay on the page, and an error response carries none.
- **Refuted alternative:** An error response, with the page holding the graph from an earlier answer, which a first opening does not have.

## 2027-01-01 — What stays when a newer graph arrives (#449)
- **Choice:** The drawn picture stays mounted, so the view and the items' places carry over; selection, search and filters do not exist yet and belong in state below the same mount (#450, #451).
- **Why:** G31 names state that later stories add, including lowering the minimum number of epics.
- **Refuted alternative:** Build selection and filter state here, which is another story's work.

## 2027-01-01 — How the panel orders a selected item's linked lists (#450)
- **Choice:** Linked items with epics keep the prototype's order, most epics first, and show epic counts; linked concepts are ordered by all their links and show that number.
- **Why:** G33 shows numbers of epics on linked items, and a linked concept has no epics to count.
- **Refuted alternative:** Order every list by all links, which puts the numbers shown out of order.

## 2027-01-01 — Which story clears the selection (#450)
- **Choice:** Show all items and a click on the background ship with selection, ahead of the search and filters of #451.
- **Why:** Without them a person cannot return to the full lists once something is selected.
- **Refuted alternative:** Leave both to #451, which D19 names.

## 2027-01-01 — How search matches are listed (#451)
- **Choice:** Matches are ordered by all their links and show that number, as the other lists do; the item's shape tells its kind.
- **Why:** D16 orders lists of items by all links and shows the number beside each.
- **Refuted alternative:** The prototype's graph order with the kind beside each match.

## 2027-01-01 — Item sizes while filters hide links (#451)
- **Choice:** An item's size, tooltip count and name rank use all its links; the placing pulls by the links that show.
- **Why:** This is what the prototype does, and filters hide links only.
- **Refuted alternative:** Size by the links that show, which shrinks items as filters change.
