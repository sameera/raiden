---
title: "Close Record: Only repository members can see Active Sprint on a public repository"
epic: "#393"
feature: "Active Sprint"
date: 2026-12-25
nexus_version: 1.54.0
analyze: ran 2026-12-25 @ 128a2c1ba04a630307ed1f44bdcdd7088775c874
record: "#405"
record_hash: 3f683e89769f64286131b53e5fc0c16789a10481017b04a5c6b380fe3bfb31c4
range:
  - repo: sameera/raiden
    pr: 406
    base: 06c2cc68d979e932b7fa109d96ae15238fbdbfc2
    head: 167eaf1d0bbec4c3277c0a6e798a2dfd987ce7f1
story_ranges:
  - story: "#402"
    ranges:
      - { repo: sameera/raiden, pr: 406, base: 06c2cc68d979e932b7fa109d96ae15238fbdbfc2, head: 167eaf1d0bbec4c3277c0a6e798a2dfd987ce7f1 }
  - story: "#403"
    ranges:
      - { repo: sameera/raiden, pr: 406, base: 06c2cc68d979e932b7fa109d96ae15238fbdbfc2, head: 167eaf1d0bbec4c3277c0a6e798a2dfd987ce7f1 }
  - story: "#404"
    ranges:
      - { repo: sameera/raiden, pr: 406, base: 06c2cc68d979e932b7fa109d96ae15238fbdbfc2, head: 167eaf1d0bbec4c3277c0a6e798a2dfd987ce7f1 }
landed_check:
  - story: "#402"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 406, result: unchanged }
  - story: "#403"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 406, result: unchanged }
  - story: "#404"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 406, result: unchanged }
---

# Close Record: Only repository members can see Active Sprint on a public repository

## Key Decisions

- **D1 — On a public repository, the shared access rule needs the triage role or higher (#405).** The shared access rule asks GitHub for the repository's visibility and the person's role. On a public repository the role must be triage, moderate, write, maintain or admin. Private and internal repositories keep the read line. A person with the read role on a public repository gets the not-a-member refusal. This replaces #389 D6 and narrows #399 D2. **Why:** The published words reached any stranger who knew the team's address. #399 D2 put the rule in one place so that one change could narrow both reads. The visibility check removes the reason that #389 D6 refused the triage role: people with read access to a private repository keep their updates. **Refuted alternative:** Ask GitHub whether the person is a collaborator or an organization member. It could let invited read-only people in. It lost because it needs a second GitHub request and more access than the App has, and the epic leaves that distinction out.
- **D2 — Only a clear read role counts as not a member (#405).** The not-a-member refusal is given only when GitHub says "public" and "read". Any missing or unknown visibility, and any missing or unknown role on a public repository, is the existing failure for an unusable GitHub answer. **Why:** Both outcomes return no update, so both are safe. Telling a maintainer to ask for a role because GitHub gave a partial answer would be wrong. Trying again can fix a partial answer. **Refuted alternative:** Answer "not a member" for everything that is not clearly allowed. It is one branch shorter. It lost because it can give a member a false reason with no Try again.
- **D3 — The page asks the backend first, with the request it already has (#405).** On each load, Active Sprint sends an access question for the chosen repository together with the Grooming sync. The sprint read now accepts an empty list of issues. The not-a-member refusal wins over any other failure. Any other failure of the access question fails the load. **Why:** The page must explain itself even when no sprint is current. Using the same request means that the role rule is stated only in the backend, so no second copy can disagree with it. Sending both at once adds little waiting. The sync cannot answer the question, because for a stranger it often fails first, on a private linked project. **Refuted alternative:** Return a "may read updates" mark with the Grooming sync's answer, as the may-edit mark is. It needs no extra request. It lost because a failed sync carries no mark, so a stranger on a repository with a private project would see the project message and not the explanation.
- **D4 — Only a not-a-member refusal is partial (#405).** When a repository of the sprint gives the not-a-member refusal, the page shows all other updates and one note that names the refused repositories. An issue of a refused repository says that its updates are not shown. A collapsed group shows an update from its other rows. When they have none and one of its rows was refused, it says that updates are not shown. Every other failure still hides all updates. **Why:** This refusal is a lasting fact about one repository, and Try again cannot change it. Other failures say nothing certain about any repository. "No updates yet" would be a false claim about a refused issue. **Refuted alternative:** Show the updates of every request that succeeded, whatever failed elsewhere. It shows more during an outage. It lost because the lead kept today's rule, where a partly loaded page cannot look complete.
- **D5 — One explanation for the page and the tab, without Try again (#405).** Active Sprint and the History tab show the same text from one place. It names both ways to get access, the triage role and, on a personal repository, being added as a collaborator. The history's failure now says which of three kinds it is: too long, not a member, or anything else. **Why:** One text cannot drift apart. Naming both ways means that the page needs no knowledge of who owns the repository. Try again suggests a fault that may pass, and a missing role is not one. **Refuted alternative:** Show only the sentence that fits the repository's owner. It is shorter to read. It lost because the refusal would then have to carry the kind of owner, for one sentence.
- **D6 — The published page states the new rule (#405).** The section on who can read an engineer's words is rewritten for the new rule. It replaces the statement that #389 G35 required. The advice on what not to write and the note about save times stay. **Why:** Engineers decide from this page what to write, so it must match what Raiden does. **Refuted alternative:** none
- **D7 — The backend goes first (#405).** The backend is updated before the web view, and the deployment guide says so. The guide also says that rolling the backend back opens updates on a public repository to everyone again. The page has no special handling for an older backend. **Why:** The backend holds the rule, so updates are protected as soon as it is live. The release command already uses this order. Handling an older backend in the page would be code that nobody needs after one release. **Refuted alternative:** Let the page show the list when the access question fails. It would work with either order. It lost because a person who is not a member could then see the list after any passing fault.
- **Accepts TRIAGE_PLUS beside MODERATE** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** GitHub renamed TRIAGE_PLUS to MODERATE and removes the old name on 2027-04-01, so either can mean the same role **Refuted alternative:** Accept only the five names in the record
- **The updates reads have their own repository query, and both take the judged fields from one constant** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** The planning requests share identityQuery and must carry nothing about who may read updates **Refuted alternative:** Add the visibility to identityQuery
- **readableUpdates judges the role, then drops GitHub's error on viewerPermission** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** A private repository's history must not start to fail when GitHub cannot give the role **Refuted alternative:** Treat every error beside the repository as an unusable answer
- **Only an explicit empty issues list asks the access question; an absent or null list is a bad request** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** A malformed request keeps its own cause **Refuted alternative:** Read an absent list as an empty one
- **One refused batch hides the whole repository's updates** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** A role can change between two requests, and the note speaks of the whole repository **Refuted alternative:** Mark only the issues of the refused request
- **Rows, epic headings and collapsed groups say only that updates are not shown; one note gives the repository and the reason** (a decision stub the verdict on sameera/raiden#406 confirmed). **Why:** The reason is the same for every row of a refused repository **Refuted alternative:** Repeat the explanation on each row

## Deviation Rationale

none

## Named-Test Results

- G1 — named test passed at the head
- G2 — named test passed at the head
- G3 — named test passed at the head
- G4 — named test passed at the head
- G5 — named test passed at the head
- G6 — named test passed at the head
- G7 — named test passed at the head
- G8 — named test passed at the head
- G9 — named test passed at the head
- G10 — named test passed at the head
- G11 — named test passed at the head
- G12 — named test passed at the head
- G13 — named test passed at the head
- G14 — named test passed at the head
- G15 — named test passed at the head
- G16 — named test passed at the head
- G17 — named test passed at the head
- G18 — named test passed at the head
- G19 — named test passed at the head
- G20 — named test passed at the head
- G21 — named test passed at the head
- G22 — named test passed at the head
- G23 — named test passed at the head
- G24 — named test passed at the head
- G25 — named test passed at the head
- G26 — named test passed at the head

## Waived Stories

none

## Deferred Scope

none
