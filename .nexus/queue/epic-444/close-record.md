---
title: "Close Record: See how features and concepts connect on a Features page"
epic: "#444"
feature: "Feature Graph"
date: 2027-01-01
nexus_version: 1.54.1
analyze: ran 2027-01-01 @ 6fd3a2881f75a0ff2317b0926c690336fc2624bc
record: "#454"
record_hash: 655f7fd564aa4d9210fc9d54b7ecfe1f5ab432f5ff96b02493eca4a3461d89bb
range:
  - repo: sameera/raiden
    pr: 455
    base: e20005bcb3dfc3880c4ce1d52457c0863565cd17
    head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d
story_ranges:
  - story: "#445"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#446"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#447"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#448"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#449"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#450"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
  - story: "#451"
    ranges:
      - { repo: sameera/raiden, pr: 455, base: e20005bcb3dfc3880c4ce1d52457c0863565cd17, head: 5e7bd91b02fd80f2ce6e4c929d722fe4bf2c6a1d }
landed_check:
  - story: "#445"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#446"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#447"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#448"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#449"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#450"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
  - story: "#451"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 455, result: unchanged }
---

# Close Record: See how features and concepts connect on a Features page

## Key Decisions

- **D1 — A third partition holds the kept graph (#454).** Keep each repository's graph in a partition of its own, keyed by GitHub's permanent identity for the repository. The project standards, the stack page and the setup guide name it. **Why:** Every planning request reads the whole planning partition, so a graph there would add its full size to every Grooming load. The permanent identity keeps the graph reachable after a rename or a transfer. **Refuted alternative:** Object storage. One object is written in one step and has no small size limit. It lost because it adds a second store to create, secure and explain for about 113 KB per repository.
- **D2 — Compressed parts, then one switch (#454).** Compress the graph, split it into parts, write them under the build's own name, and switch the current record with one guarded save. Keep the previous build's parts until the next switch. Treat a damaged graph or an unknown format as no kept graph. **Why:** The graph would outgrow one record as epics are added. Readers see a build only after the switch, so a build that dies halfway is never served. The format version lets a later release change the graph without showing a broken page. **Refuted alternative:** One compressed record. It is simpler and fits today at 113 KB. It lost because it fails at about 220 epics, with no warning before that.
- **D3 — The backend builds, as the person who asked, in one request (#454).** Build in the backend, with the token of the person whose opening asked, inside one request that stops itself at 25 seconds. The token is dropped when the request ends. **Why:** The kept graph is shared, so its content must come from GitHub and not from a browser. The record for #81 refused browser-supplied data for the same reason. Two measured reads cover 98 pages and 79 issues, so one request is enough. **Refuted alternative:** The browser reads GitHub, builds the graph and posts it. It needs no time limit on the backend. It lost because any browser could replace the team's graph with invented content.
- **D4 — Ask first, build second, one build at a time (#454).** The first request returns the kept graph and says whether a build is due. A second request builds. A claim lets one build run. File access is checked before the claim is taken, and the kept graph is read again after it. **Why:** The page can show the earlier graph while the new one is built. The claim keeps two openings from building twice. Checking access first keeps a person without it from blocking a colleague who has it. **Refuted alternative:** No claim, and the last finished build wins. It needs much less code and is still correct. It lost because two openings at once would build twice, which the epic's success metric excludes.
- **D5 — Distill merges come from the list of merged pull requests (#454).** On each opening, read the 100 closed pull requests updated last. When they do not reach back to 24 hours before the last build, ask GitHub's search for the merged distill pull requests since then. Ask GitHub whether the kept commit contains each new distill merge. Build only when one is missing. A merge that the newest commit lacked is checked again for 24 hours after the build. When GitHub refuses the list, say that pull request access is missing. On any other failure, say that the check failed. The kept graph shows in both cases. **Why:** The list is one request, and search is needed only after a long gap. Without it, the list would grow until no check or build could finish. Search returns only distill merges, so the rule that only they bring a new graph holds after any gap. GitHub does not say how late search can be, so the list comes first. The mark does not move until a build, so a merge that search lacks is found on a later opening. The 24 hours catch a merge that GitHub lists late or that a late commit answer lacked. Installations from before Active Sprint can lack pull request access, and #445 asks that the page never fails without a reason. **Refuted alternative:** Walk the commits since the kept commit and look up each one's pull request. It proves containment directly. It lost because it costs more requests on a busy branch and has no answer after the branch's history was rewritten.
- **D6 — The graph names the commit its pages were read at (#454).** Read the newest commit once, after the list of merges, and read every concept page at that commit. Record it and the time the issue read started. Before reading the pages, check that the commit contains each distill merge of the last 24 hours. **Why:** The commit on the page is then exactly the state of the concept pages. The order of reads makes a listed merge part of the commit, and the check covers a late answer from GitHub. After 10 minutes the build goes on, so that a merge removed from history cannot block every build. **Refuted alternative:** none
- **D7 — GitHub confirms access on every request (#454).** Ask GitHub, as the caller, for the repository before any graph record is read. Everyone who can read the repository gets the graph. Only this first read can report a rejected sign-in or no access, and it needs no permission beyond Metadata. **Why:** Access follows GitHub at once when it changes. GitHub's documentation gives 401 for a GraphQL request that lacks a permission, and Raiden reads 401 as a rejected sign-in. Without this rule, a missing permission could sign a person out. The Metadata limit keeps the access check itself from meeting a missing permission. **Refuted alternative:** For a public repository, show the graph to its members only, as daily updates do. It keeps strangers from causing builds. It lost because the epic gives the graph to everyone who can read the repository, and its content is public there.
- **D8 — Read-only file access on the main App, told apart by the commit read (#454).** Add read-only repository Contents to the main App, and to no other. Report missing file access when GitHub refuses the newest commit or a comparison, the refusal is not a rate limit, and GitHub names file access as the missing permission. A kept graph is still shown. Existing installations follow the upgrade steps the setup guide already uses: change the App, an owner approves, each person signs out and in again. The same steps say to check that Pull requests is read-only. **Why:** The main App signs people in to the pages. GitHub names the missing permission on this kind of request, and until an owner approves, an installation keeps the permissions it has. GitHub's documentation also lets an App read public repositories for a person without the permission. **Refuted alternative:** A separate read-only App for files. The main App's sign-in would stay as narrow as today. It lost because each person would have to sign in twice and each team would have to register another App.
- **D9 — A feature number that is not a feature counts as no feature (#454).** When an epic's `feature_issue` names an issue that is not a feature, place the epic by the feature numbers in its body, as if it named none. Read the number only from the field's own line. **Why:** The prototype does this, and the epic says that an epic naming no feature is placed as in the prototype. None of today's 61 epics names an issue that is not a feature, and 9 have no `feature_issue`. The prototype's pattern can run past an empty field into the next line, which would be a wrong match. Today's data has no such case. **Refuted alternative:** Leave such an epic out. A wrong number would then show as a missing epic. It lost because it drops an epic that the prototype places, and an epic without the field is already placed by the same guess.
- **D10 — A build that did not read everything keeps nothing (#454).** An error, a cut-off page or an unfinished list fails the build. A concept page without a title shows its file name and has no other names. **Why:** A graph with missing items looks complete, and nobody would notice until the next distill merge replaced it. A missing title is not a failed read, so it must not block the whole graph. **Refuted alternative:** Keep what was read and name what is missing. People would see most of the graph sooner. It lost because that graph would stay for everyone until the next distill merge.
- **D11 — An empty graph is kept (#454).** Keep the graph of a repository with no features and no concepts like any other. The page shows its commit and build time and says that it updates after the next distill merge. A repository with no commit has no graph to keep. **Why:** Building again on each opening would break the rule that only a distill merge brings a new graph. **Refuted alternative:** Build again on every opening while the graph is empty. A new team would see its first feature issues at once. It lost because #446 promises zero new builds without a distill merge.
- **D12 — The prototype's page inside Raiden's shell (#454).** Add Features below Timeline in the Planning group. Draw the graph, legend, panel and controls, and keep the pointer behaviour, as the prototype does. Six things differ: **Why:** The lead has seen the prototype and asked for that page. A refit on every resize would lose the place the person was looking at. **Refuted alternative:** none
- **D13 — Raiden's own placing code, in short slices (#454).** Carry over the prototype's placing rules as Raiden's own code, and run them in short slices. The panel works before the picture is ready. **Why:** The rules are about 30 lines, give the picture the lead has seen, and add nothing to what the page loads. Preact is the only library the pages load today. **Refuted alternative:** The d3-force library. It is well tested and much faster above a few hundred items. It lost because it draws a different picture and adds a second library. It is the way out if graphs grow past about 500 items.
- **D14 — Two new color tokens, and the prototype's shapes (#454).** Add one design-system color for features and one for concepts, with the prototype's values: #b8470a and #00809f in light, #e0743a and #12a5b5 in dark. Everything else uses existing tokens. The design system notes what the two shapes mean on this page. **Why:** The existing tokens cannot carry three of the four values. Only the light feature color equals one, the decision record orange. The prototype's pairs were adjusted to pass a color check, and the existing tokens were not checked as a pair. **Refuted alternative:** Use the brand teal and the decision record orange. It adds no token. It lost because both already have a meaning in Raiden, and their dark values differ from the checked ones.
- **D15 — No keyboard features (#454).** A link is selected by clicking its line in the picture. Buttons, links and fields are ordinary elements and keep what the browser gives them. The page adds no key handlers, no shortcuts and no focus management. No code or test suppresses the browser's own behaviour. Messages about building and failures are announced to screen readers, and the picture is one labelled image to them. **Why:** The lead removed keyboard features from this epic as superfluous. No story asks for them. **Refuted alternative:** Select links from buttons in the panel's rows, move focus to the panel's heading, and pan and zoom with keys. A person without a pointer could then use the whole page. It lost because no story asks for it, and it adds code and controls that the prototype does not have.
- **D16 — Lists are ordered by all links (#454).** Order features and concepts by the number of all their links, and show that number beside each. **Why:** #450 says most linked first, and the picture sizes items by all links. The list and the picture then agree. **Refuted alternative:** Order concepts by their features only, as the prototype does. It puts the most shared concepts first. It lost because a large circle could then sit low in the list.
- **D17 — The graph lives in page memory (#454).** Hold the graph only while the Features page shows it. Drop it on a repository change, a sign-out or a change of person. When a newer graph arrives, keep the selection, the search text and the filters, and start items from their current places. Lower the minimum number of epics when the new graph has no link that reaches it. **Why:** A stored copy would show content before GitHub confirmed access. Keeping the selection lets a person continue reading while the graph is replaced. **Refuted alternative:** Keep a copy in the browser. The page would open at once. It lost because a person who lost access could still open it.
- **D18 — Repository text is plain, and concept links point at the graph's commit (#454).** Show all text from issues and concept pages as plain text, with markdown marks removed as in the prototype. Link each concept to its page at the graph's commit. **Why:** The text comes from many authors and shows beside the person's sign-in. A page that was renamed or deleted later still opens, and it matches what the graph shows. **Refuted alternative:** none
- **D19 — Filters hide links, and steps follow visible links (#454).** The concept links switch and the minimum number of epics hide links only. Steps count over the links that are showing. Each change places the visible items again and fits them. Show all items and a click on the background clear the selection. A match is selected by clicking it. **Why:** This is what the prototype does, and the numbers of steps then match what the person sees. **Refuted alternative:** none
- **A 403 that is not a rate limit, whose `x-accepted-github-permissions` header names `contents` and whose message is "Resource not accessible by integration".** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** The header lists what the endpoint accepts, so another 403 such as an IP allow list could carry it too; the hand check of record risk R1 has not yet confirmed either value. **Refuted alternative:** The header alone, which survives a change of GitHub's message text.
- **`POST /features/graph` with `"build": true` builds; without it the request is an opening.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** Both need the same origin, token and repository checks, and the route is already listed for preflight. **Refuted alternative:** A second route for builds.
- **`QueryConsistent`, a consistent `Query` by sort key prefix.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** The Lambda role already has `dynamodb:Query`, so existing deployments need no new permission. **Refuted alternative:** `GetItem`, which needs `dynamodb:GetItem`.
- **The state stays `missing-file-access` and `alsoMissing` holds `pull-request-access`.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** Every field of an answer without a graph stays a string, as the #445 answer and its tests have it. **Refuted alternative:** A list of the missing accesses.
- **Sizes, placing, fit, zoom and name positions are pure functions in `graphlayout.ts`; `graphview.tsx` only draws and reads the pointer.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** jsdom measures nothing, so the rules are testable only apart from the SVG. **Refuted alternative:** One component holding both, as the prototype's script does.
- **A line under the title, on every answer that carries a graph, with the time in the person's zone and the `en-US` form the other pages use.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** An empty graph has no picture or toolbar, and D11 still shows its commit and build time. **Refuted alternative:** Beside Fit to view, which an empty graph does not have.
- **After a wait, `build-due` with the same graph reads as the other build failing; with a newly kept graph, the page builds as on an opening.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** The page must start no build after another's failed one (G15), but a merge can land after a build that succeeded. **Refuted alternative:** Treat every `build-due` after a wait as a failure.
- **An opening that cannot check answers state `check-failed` with the kept graph, also on a rate limit.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** The kept graph has to stay on the page, and an error response carries none. **Refuted alternative:** An error response, with the page holding the graph from an earlier answer, which a first opening does not have.
- **The drawn picture stays mounted, so the view and the items' places carry over; selection, search and filters do not exist yet and belong in state below the same mount (#450, #451).** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** G31 names state that later stories add, including lowering the minimum number of epics. **Refuted alternative:** Build selection and filter state here, which is another story's work.
- **Linked items with epics keep the prototype's order, most epics first, and show epic counts; linked concepts are ordered by all their links and show that number.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** G33 shows numbers of epics on linked items, and a linked concept has no epics to count. **Refuted alternative:** Order every list by all links, which puts the numbers shown out of order.
- **Show all items and a click on the background ship with selection, ahead of the search and filters of #451.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** Without them a person cannot return to the full lists once something is selected. **Refuted alternative:** Leave both to #451, which D19 names.
- **Matches are ordered by all their links and show that number, as the other lists do; the item's shape tells its kind.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** D16 orders lists of items by all links and shows the number beside each. **Refuted alternative:** The prototype's graph order with the kind beside each match.
- **An item's size, tooltip count and name rank use all its links; the placing pulls by the links that show.** (a decision stub the verdict on sameera/raiden#455 confirmed). **Why:** This is what the prototype does, and filters hide links only. **Refuted alternative:** Size by the links that show, which shrinks items as filters change.

## Deviation Rationale

none

## Named-Test Results

- G1 — named test passed at the head
- G2 — named test passed at the head
- G3 — named test passed at the head
- G47 — named test passed at the head
- G48 — named test passed at the head
- G4 — named test passed at the head
- G5 — named test passed at the head
- G6 — named test passed at the head
- G7 — named test passed at the head
- G8 — named test passed at the head
- G9 — named test passed at the head
- G10 — named test passed at the head
- G11 — named test passed at the head
- G12 — named test passed at the head
- G52 — named test passed at the head
- G13 — named test passed at the head
- G14 — named test passed at the head
- G15 — no named test result shown
- G16 — named test passed at the head
- G17 — named test passed at the head
- G18 — named test passed at the head
- G19 — named test passed at the head
- G20 — named test passed at the head
- G53 — named test passed at the head
- G51 — named test passed at the head
- G21 — named test passed at the head
- G22 — named test passed at the head
- G23 — named test passed at the head
- G24 — named test passed at the head
- G25 — no named test result shown
- G26 — named test passed at the head
- G49 — no named test result shown
- G27 — named test passed at the head
- G28 — no named test result shown
- G29 — named test passed at the head
- G30 — named test passed at the head
- G31 — named test passed at the head
- G32 — named test passed at the head
- G33 — named test passed at the head
- G34 — named test passed at the head
- G35 — named test passed at the head
- G36 — named test passed at the head
- G38 — no named test result shown
- G39 — named test passed at the head
- G50 — named test passed at the head
- G40 — named test passed at the head
- G41 — named test passed at the head
- G42 — named test passed at the head
- G43 — named test passed at the head
- G44 — named test passed at the head
- G45 — named test passed at the head
- G46 — named test passed at the head

## Waived Stories

none

## Deferred Scope

none
