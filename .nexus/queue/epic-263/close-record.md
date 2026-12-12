---
title: "Close Record: Sprint objectives in Grooming"
epic: "#263"
feature: "Roadmap"
date: 2026-12-11
nexus_version: 1.30.0
analyze: ran 2026-12-11 @ 25e1a6619f41ceec6dc6bd0fdc8efee2a15f2e2c
record: "#269"
record_hash: 0ed2e04b5d35c7203c49634dc48659bb674a4df64bdf69cbe0eaadfe08284b33
range:
  - repo: sameera/raiden
    pr: 271
    base: 00de046b170fa63ae695e8e1e0164b6ffddcc3ef
    head: e5aed1258f146a53791481dbbb3b07b4671f5504
story_ranges:
  - story: "#266"
    ranges:
      - { repo: sameera/raiden, pr: 271, base: 00de046b170fa63ae695e8e1e0164b6ffddcc3ef, head: e5aed1258f146a53791481dbbb3b07b4671f5504 }
  - story: "#267"
    ranges:
      - { repo: sameera/raiden, pr: 271, base: 00de046b170fa63ae695e8e1e0164b6ffddcc3ef, head: e5aed1258f146a53791481dbbb3b07b4671f5504 }
  - story: "#268"
    ranges:
      - { repo: sameera/raiden, pr: 271, base: 00de046b170fa63ae695e8e1e0164b6ffddcc3ef, head: e5aed1258f146a53791481dbbb3b07b4671f5504 }
landed_check:
  - story: "#266"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 271, result: unchanged }
  - story: "#267"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 271, result: unchanged }
  - story: "#268"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 271, result: unchanged }
---

# Close Record: Sprint objectives in Grooming

## Key Decisions

- **D1 — One ordered objective list per sprint (#269).** Each sprint's objectives are kept as one objective list record, in rank order. Each entry holds an objective identity and its text. **Why:** One replace makes "remove, and the ones below move up one rank" a single write, so a failure leaves the saved objectives unchanged. Band order already uses a one-record ranked list. The record is keyed to a sprint, so the sync never touches it. Each entry is a structured item, so #265 can add one owner per objective without changing the shape, and #264 reads the same lists. **Refuted alternative:** One record per objective, with a sortable rank key. It keeps edits to different objectives apart. It lost because a rank change or a removal becomes several record writes that can fail halfway, which breaks "the saved objectives are unchanged", and because every reader must sort.
- **D2 — The sprint goal stays a separate record (#269).** The sprint goal stays the existing goal record, with the same write and the same rules. The objectives are a separate record. **Why:** A goal save then cannot touch the objectives, as #268 requires. The shipped goal write, the last-seen copy and the sprint-goals page stay valid. A goal that already exists shows as the sprint goal with no move. So the initiative split's story "Existing goals move to the new shape" is not needed, even if a goal exists. The epic puts that move out of scope, and this record follows the epic. A sprint still has at most one goal. **Refuted alternative:** One "sprint plan" record that holds the goal and the objectives. It gives one record per sprint and one shape for #264. It lost because a goal save from a stale page would overwrite the objectives, and because it would change the shipped goal write, the sync answer and the last-seen copy, and need a move of existing goals.
- **D3 — Change-based objective writes with a guarded save (#269).** The page sends one objective change: add, change text, remove or move. The server applies the change to the saved list, makes a guarded save with a few retries, and answers with the saved list. Each write checks the caller's role with GitHub. **Why:** A page that has been open since before a teammate's save can still edit safely. Its change applies to the current list and never erases objectives it did not touch. This protects the success metric that every reader sees the objectives in the order the goal editor saved. The role check follows the sprint-goals page's invariant 2. An unknown sprint or a gone objective is answered as a conflict, never a not-found, because the client reads a not-found as "not allowed" (github-client, #82). **Refuted alternative:** The page sends the whole list, and the last save wins, as band order and the goal do today. It is one simple replace. It lost because, with a list, a stale page silently deletes the objectives a teammate added, and nobody sees an error.
- **D4 — The page chooses the objective identity (#269).** The page makes the objective identity when the goal editor adds an objective. The server checks that the identity has the right form and is unique within the list. **Why:** When an answer is lost, Try again sends the same add again. The server sees the identity already in the list and keeps one objective, not two. An edit to a new row can be queued before the add's answer returns. **Refuted alternative:** The server makes the identity and returns it, as it does for a Raiden sprint. That keeps all identity creation in the server. It lost because a retried add would make a duplicate.
- **D5 — Objectives per sprint are limited, 3 by default (#269).** A sprint holds at most the repository's objective limit. With no saved limit, the limit is 3. The limit may be set from 1 to 50. The server refuses an add that would pass the limit. The card keeps the typed text and says the sprint holds the most objectives the repository allows. Lowering the limit deletes no objective. **Why:** The lead set the default of 3 and the ceiling of 50 at the clarification gate. The epic assumed any number, but the design needs a limit: every write and every sync reads the whole list, and a saved record has a size limit that about 480 long objectives would pass with a generic error. The ceiling of 50 keeps the list well inside that size. **Refuted alternative:** No product limit, as the epic assumes, with only a technical limit of about 400 and its own message. It keeps the epic's "any number". It lost because the lead chose a default of 3 and a ceiling of 50.
- **D11 — The objective limit is a repository setting in Settings (#269).** The objective limit is one saved record per repository. Settings shows an "Objectives per sprint" field for the current repository. Only a goal editor can change it, through the same role check as the objectives. Grooming's load carries the limit, so a card at the limit shows no add row. **Why:** The lead asked for the limit to be set in Settings. All goal editors of one repository share one set of sprints, so the limit belongs to the repository, not to one person or one sprint. The server enforces the limit, so the limit must be saved where the server reads it. **Refuted alternative:** One limit for the whole deployment, kept in the server's own settings and set from the terminal by the lead who runs the deployment. It needs no new saved record and no Settings field. It lost because a team could not change its own limit from Raiden, and because different repositories on one deployment may want different limits.
- **D6 — One write queue per card (#269).** Each card has one ordered card write queue, shared by the goal record and the objectives. A failure stops the queue. Try again sends the failed change again, then the rest in order. Unsaved text lives only in the open page. A write in flight still lands on the repository and sprint it was typed for. **Why:** The story notes ask for "one write at a time per card", and the sprint-goals page says "Each card sends one write at a time". An ordered queue also stops an edit of a new objective from arriving before its add. **Refuted alternative:** A separate queue for each record. The records are independent, so a goal save would not wait. It lost because it breaks the page's stated rule and the epic's note, for little gain.
- **D7 — The card shows the saved list after each save (#269).** After each successful change, the card shows the saved list from the answer. A row with unsaved typed text keeps that text. **Why:** The goal editor's next move or edit is then worked out against the list that is actually saved, not a stale copy. **Refuted alternative:** Keep the page's own view and show teammates' changes only after a reload, as goals do today. It means a calmer card. It lost because the card could disagree with the saved list without any sign.
- **D8 — Card layout for goal editors and readers (#269).** A goal editor's card shows a field labelled "Sprint goal" on top. Under it, "Objectives" is an ordered list of one-line fields, each with its rank number and a move handle, and the add row is last. Enter on the add row saves the text as the lowest-ranked objective and leaves a new empty add row focused. Enter in an existing row saves it, and so does leaving a row. Leaving an emptied row removes that objective. Unchanged text sends nothing. Line breaks become spaces, and text stops at 200 characters. A reader's card shows the sprint goal line only when a goal is saved, then the ordered list as plain text, and shows neither when both are empty. The side sheet shows no goal and no objectives. **Why:** These are the acceptance criteria of #266 and #268. An ordered list gives screen readers each objective's position. **Refuted alternative:** Put the objectives behind a "3 objectives" disclosure, to keep bands short. It lost because the epic says the card shows all of them, and readers need them in view.
- **D9 — Rank changes by drag and by Alt+Up and Alt+Down (#269).** A goal editor changes rank by drag within the same card, or with Alt+Up and Alt+Down on the focused objective. Both send one move. On failure, the card returns to the saved order. A status message announces the new rank, such as "Rank 2 of 4". A hint line under the list names the keys. A drag is accepted only inside its own card. **Why:** Alt+Up and Alt+Down are already Grooming's keys for reordering rows within a band. Alt+Shift stays the key for moving between sprints. **Refuted alternative:** Move up and Move down buttons on each row. They are visible to everyone. They lost because they add two controls per row in a narrow column and depart from Grooming's existing keys.
- **D10 — Grooming loads the objectives with the sprint goals (#269).** The sync answer carries every sprint's objective list and the repository's objective limit. The page keeps saved changes in its session record and its last-seen copy. Objective edits obey the edit gate. **Why:** There is no extra request and no extra failure path. This is the same reasoning the grooming-sync page recorded for goals in #82. **Refuted alternative:** none
- **Records.PutGuarded(pk, item, was) compares a rev attribute; the handler retries 5 times, then answers a conflict.** (a decision stub the verdict on sameera/raiden#271 confirmed). **Why:** The record's R1 asks for a guarded save, and a revision compare works the same in DynamoDB and the test store. **Refuted alternative:** A DynamoDB transaction over a read and a write; it needs a second request kind in the store for no gain.
- **Settings reads the limit from the cached sync, or runs one sync when none is cached.** (a decision stub the verdict on sameera/raiden#271 confirmed). **Why:** The limit rides on the sync answer (D10), so no new read route is needed. **Refuted alternative:** A separate read route for the limit.
- **The move change carries after: "top" or the id of the objective it now sits directly below. Drag and keys both compute it with one function, moveTarget.** (a decision stub the verdict on sameera/raiden#271 confirmed). **Why:** The record's Mechanism states the new place this way, and one function makes a drag and a key step save the same order. **Refuted alternative:** A numeric target index; it goes wrong when a teammate adds or removes an objective before the move lands.
- **Pending moves are applied over the saved list for display; on a failed save the card shows the saved order, and Try again shows them again.** (a decision stub the verdict on sameera/raiden#271 confirmed). **Why:** G17 asks the card to return to the saved order on failure, and a drag should feel immediate. **Refuted alternative:** Wait for the answer before reordering; the card would lag behind the drag.
- **CardQueue (cardqueue.ts) holds a card's pending saves; SprintGoalAndObjectives makes one per card and passes it to the goal field and the objective editor. A goal save carries the key "goal", so a newer goal text replaces one that has not started.** (a decision stub the verdict on sameera/raiden#271 confirmed). **Why:** The goal and the objectives must share one write at a time (D6, G24), and a queue that lives with the card cannot leak a halted state between cards or tests. **Refuted alternative:** A module-level queue keyed by repository and sprint; it outlives the card and carries a failure into the next page.

## Deviation Rationale

none

## Guarantee Evidence

- G1 — judged
- G2 — tested
- G3 — judged
- G4 — judged
- G27 — tested
- G34 — judged
- G5 — judged
- G6 — tested
- G7 — judged
- G8 — judged
- G9 — judged
- G10 — judged
- G11 — judged
- G33 — judged
- G35 — judged
- G36 — tested
- G12 — tested
- G13 — tested
- G14 — tested
- G15 — tested
- G16 — tested
- G18 — tested
- G19 — tested
- G20 — tested
- G21 — tested
- G22 — tested
- G17 — tested
- G23 — tested
- G24 — tested
- G25 — tested
- G26 — tested
- G28 — tested
- G29 — tested
- G30 — judged
- G31 — judged
- G32 — tested

## Waived Stories

none

## Deferred Scope

none
