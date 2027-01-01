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
