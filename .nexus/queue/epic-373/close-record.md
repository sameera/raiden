---
title: "Close Record: Children in step with their parent follow it to another sprint"
epic: "#373"
feature: "Sync"
date: 2026-12-24
nexus_version: 1.54.0
analyze: ran 2026-12-24 @ cc1cac6e7e0059c22ff5115ef7e18c5efac00097
record: "#377"
record_hash: 7eedbac7b528487f7b0924dcac02c466f49ca77e1ffe4bd2ee4c64858631d76a
range:
  - repo: sameera/raiden
    pr: 381
    base: a5ff8d5cb62b72895d640c376268deeb7f9c0026
    head: 370076f4f89e551998e75139587bc5794d0012d7
story_ranges:
  - story: "#374"
    ranges:
      - { repo: sameera/raiden, pr: 381, base: a5ff8d5cb62b72895d640c376268deeb7f9c0026, head: 370076f4f89e551998e75139587bc5794d0012d7 }
  - story: "#375"
    ranges:
      - { repo: sameera/raiden, pr: 381, base: a5ff8d5cb62b72895d640c376268deeb7f9c0026, head: 370076f4f89e551998e75139587bc5794d0012d7 }
  - story: "#376"
    ranges:
      - { repo: sameera/raiden, pr: 381, base: a5ff8d5cb62b72895d640c376268deeb7f9c0026, head: 370076f4f89e551998e75139587bc5794d0012d7 }
landed_check:
  - story: "#374"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 381, result: unchanged }
  - story: "#375"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 381, result: unchanged }
  - story: "#376"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 381, result: unchanged }
---

# Close Record: Children in step with their parent follow it to another sprint

## Key Decisions

- **D1 — A child follows only when it was in step before the move (#377).** Every move to another band uses one rule for all children, listed or not. An open issue below the dragged issue moves only when it is a follower. The comparison uses the sprints shown before the move, unsaved moves included. Closed issues never change, and their own sprint is ignored. The decision never waits for a save, so a follower whose save fails does not hold back the issues below it. **Why:** The lead asked for this rule. Using the shown sprints means the result matches what the lead saw when they moved the parent. Counting unsaved moves makes quick repeated moves behave like slow ones. **Refuted alternative:** Compare with the last saved sprints. Those are certain to be stored. It lost because a second move made while the first still saves would find the children out of step and leave them behind.
- **D2 — An issue's sprint is the one Raiden shows for it (#377).** The comparison uses the placement rule Grooming already has. An iteration that names a sprint Raiden holds counts. Otherwise a saved Raiden sprint counts, as that rule allows. An ended sprint is still a sprint. An iteration or saved sprint that Raiden no longer knows counts as no sprint. When an unlisted open issue sits between two listed ones, the listed rows are decided at once. Until its iteration is read, that issue counts with the sprint the page knows for it, or no sprint. **Why:** A second definition of "sprint" could move a child that the page shows as out of step. With a linked project, the backlog lists every open issue the project shows. So an open issue it did not list normally has no iteration there. **Refuted alternative:** Hold back listed rows below an unlisted open issue until its iteration has been read. That is exact in every case. It lost because those rows would jump about a second after the drop, and their order in the band would have to be placed and saved twice.
- **D3 — A drop, a header drop and each key press are each one move (#377).** The rule applies to a drop on another band, a drop on the side sheet, a header drop and each Alt+Shift key press. Every row in a dropped header's group is a dragged issue and always moves. The rule then applies below each of them. Each key press is its own move and compares with the sprints shown just before it. **Why:** The lead's rule compares parent and child just before a move, and a key press is a move that saves. What the page shows now then always explains what follows. A header drop already promises to move its whole group. **Refuted alternative:** Treat a run of key presses as one move, compared with the start of the run. That protects children in the sprints passed on the way. It lost because the page would need a rule for when a run ends, and the same screen could then give two different results.
- **D4 — The page finds unlisted children itself, after every move to another band (#377).** The page reads the sub-issues from GitHub as the signed-in lead. It does this for every move to another band, also when the moved issue shows no children. The backend keeps saving one issue per request and gains no new request. **Why:** Only the page knows the shown sprints and the lead's unsaved moves. It already reads sub-issues and the iterations of unlisted issues for the issue sheet. A row with no listed children can still have unlisted ones, so skipping the read would leave them behind silently. **Refuted alternative:** The backend finds the children and moves them in one request. The work would then survive a closed page. It lost because the page would have to send its unsaved sprints, and a large initiative could outlast one request. It also needs a new endpoint with its own failure report per issue, which is why epic #143 refused a batched save.
- **D5 — Listed rows move at once, and unlisted children follow when the read returns (#377).** The child read never delays the listed rows. Unlisted followers are saved after the read, behind the listed saves and inside the same limit of four. They do not appear as new rows until the next backlog load that includes them. If GitHub now puts a listed issue below the moved one, and the page did not know that, the same rule applies to it. **Why:** The immediate move keeps grooming fast, and the listed rows do not need the read. If the read fails, the listed part is already done, as #375 asks. **Refuted alternative:** Read first, then move everything together, with one complete result. It lost because every drop would wait for the network, and a failed read would block a move that needs no read.
- **D6 — Moves decide their unlisted children in the order the lead made them (#377).** When the lead makes a new move before an earlier child read has finished, the new move's listed rows still move at once. Its unlisted children are decided only after the earlier move has decided its own. The page remembers the newest sprint each unlisted issue was given, so the later move compares with that and not with an older value from GitHub. A sprint the lead gives a child after a move, for example from the issue sheet, wins over that move. **Why:** Suppose a lead presses Alt+Shift+Down twice quickly. Without this order, the second move sees the parent in the new sprint and the child still in the old one, and leaves the child behind. **Refuted alternative:** Cancel the earlier read when a new move starts. That is simpler. It lost because the later read would find the children in their first sprint, out of step with a parent that has already moved once.
- **D7 — An incomplete child read moves what it could decide and says the rest may be left behind (#377).** An unlisted child is moved only when its whole line up to the dragged issue, and its own sprint, were read. Everything decided that way still moves. If any part of the read fails, or GitHub counts more sub-issues than it lists, the move notice says that other children may have been left behind. **Why:** A child's result depends only on the issues above it and its own sprint. What was read is therefore safe to act on, even when another branch failed. Guessing the sprint of an unread child could overwrite the lead's own choice. **Refuted alternative:** Move no unlisted child unless the whole read succeeded. That is easier to explain. It lost because one failed branch would leave behind children that Raiden knew should follow.
- **D8 — A child in another repository is refused by the existing check and named (#377).** The page sends a save for such a follower like any other. The backend keeps its rule: an issue from another repository is accepted only when it already has an item in the linked project that supplies the sprints. "Another repository" means one other than the repository open in Grooming, also when the moved parent itself comes from another repository. The page shows that refusal with its own reason. **Why:** One place decides which issues may be written, and it is the place that enforces it. Today this refusal reaches the lead as "Something went wrong", which does not meet #375's "names that child and the reason". **Refuted alternative:** Let the backend add children from the moved parent's own repository. That matches the wording #375 had before this record. It lost because the lead's role is checked only on the repository open in Grooming. Raiden would then add issues from repositories where it has not checked the lead's role.
- **D9 — One notice reports everything a move left behind, with no new retry control (#377).** Failures of listed and unlisted children add up in the existing notice for that move, grouped by reason. An unlisted child is named by its number. A child in another repository is also named with its repository. Two reasons are added: the child is in another repository and not in the linked project, and GitHub's rate limit was reached. Raiden does not retry by itself, and the page gets no new button. **Why:** Today an issue the backlog did not load would be reported only as "the issue". The lead can already recover with existing actions. "Add all sub-issues" in the issue sheet sets direct children. Moving the parent back and then again repeats the whole move, because a child that kept the old sprint is then in step again. **Refuted alternative:** A "Try again" button that repeats only the missed part. It is quicker for the lead. It lost because the page would have to keep the state of an old move after rows and sprints have changed, and no story asks for it.
- **D10 — The status line covers the child read, and a repository switch does not stop it (#377).** While a child read runs, the status line says Raiden is checking for other children. It then counts the unlisted saves together with the listed ones. If the lead switches repository, the read and its saves continue for the repository and target of the move, and their results are not shown. If the lead signs out or another person signs in, the read stops and starts no further save. **Why:** Without this, the listed saves could finish and the line could clear while children were still to be found, and the lead might close the page. Epic #143 already sends every waiting save after a switch, so that a parent is not left half moved. A changed person is different, because a write must be made as the lead who made the move. **Refuted alternative:** Stop the read on a repository switch. It saves reads. It lost because it leaves the parent half moved with no message.
- **D11 — The page remembers the new sprint of an unlisted child (#377).** After a confirmed save, the page keeps that child's new sprint. It uses that sprint wherever Raiden shows the child's sprint, the issue sheet included, without waiting for a reload. **Why:** #376 asks that the child show the parent's sprint when the lead opens it, before a reload as well as after. Today the issue sheet reads an unlisted issue's saved sprint from the last sync, so it would show the old one. **Refuted alternative:** Run the sync again after each move. That needs no memory on the page. It lost because a full sync after each move is slow, and editing waits while a refresh runs.
- **`followersOf` serves moves to another band; `subtreeOf` stays for the drop on the parent's own band.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** The two drops now take different children (373:D1, 373:G17). **Refuted alternative:** one walk with a filter flag
- **The sprint of an open parent the backlog did not list reuses the found-issue placement rule (`foundBand`): a move made on the page, else the saved Raiden sprint, else none.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** A second definition of "sprint" could move a child the page shows as out of step (373:D2). **Refuted alternative:** read only the saved assignments
- **The tests that move a whole subtree to another band use a fixture with every child in step; the shared fixture is unchanged.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** The record retires 143:G1 for a move to another band, and the own-band and leaf tests still need a child out of step. **Refuted alternative:** edit the shared fixture
- **Unlisted children are saved through `useMoves`, so each issue has one save in flight with the newest target waiting.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** Two quick moves must land in order (373:G8). **Refuted alternative:** a separate save queue for children
- **The save limit, the given sprints and the decision order are kept per signed-in connection (`childStore`), not per page instance.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** A search goes on after the lead leaves Grooming, and a second limit would allow eight saves (373:G18). **Refuted alternative:** refs inside the Grooming page
- **`LiveSource.watchPerson` counts sign-in changes, so signing back in as the same person does not revive a search.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** 373:G16. **Refuted alternative:** compare the current login when a save starts
- **The issue sheet reads the page's confirmed moves (`IssueSprintData.moved`) ahead of the synced assignments and the iteration reads.** (a decision stub the verdict on sameera/raiden#381 confirmed). **Why:** Confirmed saves are already kept there and dropped once a newer load holds them (373:D11). **Refuted alternative:** a second memory of child sprints for the sheet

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

## Waived Stories

none

## Deferred Scope

none
