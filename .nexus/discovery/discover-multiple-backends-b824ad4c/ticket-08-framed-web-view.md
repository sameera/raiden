---
title: "Does the Raiden tab frame each team's web view instead of connecting to backends itself?"
type: task
status: resolved
blocked_by: none
origin: none
claimed_by: sameera
claimed_at: 2026-12-05T01:27:38+00:00
resolved_at: 2026-12-05T01:38:37+00:00
---

## Question

Does the Raiden tab show the team's own web view in an iframe, chosen by the repository's owner, instead of the extension signing in to each backend? `[asked: "just have the extension create an iframe in github tab"]`

A small spike must answer two things first:

- Does a web view load on github.com inside an iframe of an extension page?
- Can a person sign in through a popup, and does the framed web view receive that sign-in and keep it after a reload?

## Why it blocks

If the answer is yes, the extension stores only a map from owner to web view address. The questions about client IDs, the owners and repos API, overlapping backends and the web view's connect flow then fall away. The storage, migration and connect-prompt questions shrink. If the answer is no, all seven stand as written.

## Evidence

From the session that raised this ticket, 2026-12-03. Nothing here has been tried in a browser.

- GitHub's repository pages send a `frame-src` policy that allows only GitHub's own hosts. A web view framed directly is blocked. Chrome normally exempts an extension page from the host page's policy, so the extension page would frame the web view.
- GitHub's authorize page sends `X-Frame-Options: deny`. The web view signs in with a full-page redirect (`apps/web/src/signin.ts`), which fails inside a frame.
- The web view keeps its sign-in in local storage. Chrome separates a frame's storage by the top-level site, so a sign-in saved by a popup does not reach the frame on its own.
- The web view picks its own repository and theme. The framed version must take both from the extension.
- No `frame-ancestors` header was found in the repository. Without one, any site can frame the web view.
- Every team must deploy the web view as well as the backend.
- A map keyed on owner gives each owner one backend. Two teams under one organization cannot split its repositories.

From the session's spike, 2026-12-05. It ran in headless Chrome for Testing 159 with storage partitioning on, against the live github.com:

- The built web view loads on a github.com repository page inside an iframe of an extension page. It shows its "Sign in to Raiden" screen. It also survives its own navigation, which sign-out needs.
- A frame that the content script adds directly also loads. GitHub's policy blocks it when the frame navigates itself. The extension page is therefore required. This corrects the first bullet above.
- A popup opened by the frame reached GitHub's login page and kept its link to the frame. The popup then returned to the web view's origin and passed the code back with `postMessage`.
- The frame saved the value in its own local storage, and the value was still there after a page reload. The popup's own local storage did not reach the frame.
- The result was the same with the preference that blocks third-party cookies set. The spike did not confirm that Chrome applied that preference.
- Not tested: a real GitHub sign-in with an account, the code exchange with a backend, and a browser restart. The spike moved the popup to the return address itself.
- The web view needs a new popup sign-in path. Today it signs in with a full-page redirect.

## Resolution

- **Decided:** The Raiden tab shows the team's own web view in an iframe. The extension keeps a map from repository owner to web view address and uses it to choose the web view. The iframe sits inside an extension page, not directly in the GitHub page. The web view signs in through a popup and keeps its own sign-in. The extension no longer signs in to a backend.
- **Why:** The spike showed that the web view loads on github.com and that a popup sign-in reaches the frame and survives a reload. The extension then needs no client ID, no joined repository list and no sign-in per backend. The accepted costs are that every team must deploy the web view and that each owner gets one backend.
- **Refuted alternative:** The extension signs in to each backend and joins their repository lists. Teams would need only a backend, and two teams could split one owner's repositories. It lost because it needs all of the work above.
- **Resolved by:** sameera on 2026-12-05
