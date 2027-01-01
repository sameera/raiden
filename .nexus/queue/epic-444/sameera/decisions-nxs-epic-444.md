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
