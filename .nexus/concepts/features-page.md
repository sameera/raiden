---
title: Features Page
aliases: [features, features view, graph commit, graph build time, feature graph page]
touches: [raiden-sidebar, raiden-app-shell, feature-graph-build, feature-graph-freshness, repository-file-access, feature-graph-picture, feature-graph-details]
last_updated_by: "#444"
status: active
verification: verified
---

# Features Page

The Features page shows the current repository's feature graph: a picture with a details panel beside it. It names the commit the graph comes from and when it was built. It writes nothing to GitHub.

## How It Works

The page asks Raiden for the graph each time it opens. A kept graph shows at once. When a build is due, the page asks for one, and the earlier graph stays usable meanwhile.

While another person's build runs, the page asks again every 3 seconds and shows the new graph when it is ready. If that build fails, the page says so and starts none by itself.

Being built, could not be loaded, missing access and nothing to show each have their own message. With no graph to show, a failed load offers Try again. Beside an earlier graph, the page says whether the check or the build failed, and the next opening tries again.

The short commit id opens that commit on GitHub. The build time beside it is in the person's local time. Titles and states of issues come from that time, not from the commit.

With All Projects selected, the page shows the prompt to pick one repository.

## Key Invariants

1. An earlier graph always shows with its own commit and build time.
2. A graph that arrives for an earlier repository or person never shows.
3. The browser stores no graph. The page drops it on leaving, on a repository change and on a change of person.
4. When a newer graph arrives, the selection, search text and filters stay, unless the selected item or link is gone.
5. Messages about building and failures are announced to screen readers.

## Integration Points

- [raiden-sidebar](raiden-sidebar.md) — the Features item selects this page.
- [raiden-app-shell](raiden-app-shell.md) — the shell shows this page to a signed-in person and gives it the gateway for its requests.
- [feature-graph-build](feature-graph-build.md) — the page asks for the kept graph, and asks for a build when one is due.
- [feature-graph-freshness](feature-graph-freshness.md) — an opening triggers the check for newer distill merges.
- [repository-file-access](repository-file-access.md) — the page names the missing access and says that an organization owner must approve it.
- [feature-graph-picture](feature-graph-picture.md) — the page draws the graph there once it has one.
- [feature-graph-details](feature-graph-details.md) — the panel sits beside the picture, or under it on a narrow page.

## Decision Log

### 2027-01-01 — #444 — The graph lives in page memory, and the earlier one stays during a build
A lead can keep reading while a newer graph is built. A copy in the browser would show content before GitHub confirmed access. The cost is that each opening waits for an answer, and a page already open keeps its graph after access is lost. The build time shows beside the commit because issue titles and states are newer than the commit. Refuted alternative: keep a copy in the browser, which opens at once but stays readable for a person who lost access.
