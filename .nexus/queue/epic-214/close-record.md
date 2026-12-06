---
title: "Close Record: Create milestones and sprints from Grooming"
epic: "#214"
feature: "Release Planning"
date: 2026-12-06
nexus_version: 1.24.0
analyze: ran 2026-12-06 @ b64c0d7325fb577793bad4e8b420c42be80c37bf
record: "#222"
record_hash: 8341738dadfc6b902f8a2ceafe4187a58ead31670f2e09dbb5ba0290cf1c76b9
range:
  - repo: sameera/raiden
    pr: 223
    base: 302b5356d61eb88436ec1e3489aea0180964e71c
    head: 5ce502fc5b1b656d037d9976371873bbcc645816
story_ranges:
  - story: "#215"
    ranges:
      - { repo: sameera/raiden, pr: 223, base: 302b5356d61eb88436ec1e3489aea0180964e71c, head: 5ce502fc5b1b656d037d9976371873bbcc645816 }
  - story: "#216"
    ranges:
      - { repo: sameera/raiden, pr: 223, base: 302b5356d61eb88436ec1e3489aea0180964e71c, head: 5ce502fc5b1b656d037d9976371873bbcc645816 }
  - story: "#217"
    ranges:
      - { repo: sameera/raiden, pr: 223, base: 302b5356d61eb88436ec1e3489aea0180964e71c, head: 5ce502fc5b1b656d037d9976371873bbcc645816 }
landed_check:
  - story: "#215"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 223, result: unchanged }
  - story: "#216"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 223, result: unchanged }
  - story: "#217"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 223, result: unchanged }
---

# Close Record: Create milestones and sprints from Grooming

## Key Decisions

- **D1 — Milestone creation uses repository Issues write (#222).** The GitHub App gains read and write on repository Issues, used only to create milestones. Organization Projects read and write, granted by #149, already covers adding an iteration. No other permission changes. **Why:** GitHub's permissions reference lists the milestone create only under repository Issues write and Pull requests write, and offers nothing narrower. GitHub's GraphQL API has no mutation that creates a milestone. Issues write is the smaller of the two. The lead chose it at the clarification gate. **Refuted alternative:** Pull requests read and write, which some teams see as further from issue editing. It lost because it allows the same issue edits plus pull request writes, so it grants more.
- **D2 — State five GitHub writes, in the product context and the project standards (#222).** Raiden's GitHub writes are stated as exactly five: add a moved issue to the linked project, set its iteration, clear its iteration, create a milestone, and add an iteration to the linked project. #215 rewrites the project standards' prohibition on other writes to the same list. **Why:** #215's list of four leaves out the existing add-to-project write, which the project-iteration-write page's invariant 1 records. A list that leaves out a real write defeats the story's own aim, to grant exactly what Raiden uses. The project standards forbid both new writes and the new permission today, so a build without that update would break a documented standard. **Refuted alternative:** none
- **D3 — The backend makes both creates, as the lead, after the role check (#222).** Both creates are backend requests that use the lead's token. They write to GitHub only after the role check passes, and never with the App's own installation access. The page never writes to GitHub itself. **Why:** This follows #149. The role check and the write's scope are enforced in one place that a script cannot skip. With the lead's token, GitHub applies the lead's own access, so Raiden adds no access of its own, as the epic assumes. **Refuted alternative:** The page writes to GitHub directly, as the backlog reads do. It saves one trip. It lost, as in #149, because the role check and the scope could then be enforced only in page code, which a script can skip.
- **D4 — One sprint request, which the backend branches on the recorded sync source (#222).** The existing sprint create request branches on the recorded sync source. With a source, it makes an iteration create in that source's project and field. Without one, it makes a Raiden sprint as today. The page shows New sprint to every lead who may edit and sends the same fields in both cases. **Why:** The backend already reads the recorded sync source on every create, and the page's copy can be one load old. One request means one form, one set of input rules and one place that decides. A linked project with no iteration field never gets a recorded source, so it takes the Raiden-sprint path, as #217 requires. **Refuted alternative:** A separate request for project sprints, chosen by the page. It leaves today's Raiden-sprint request untouched. It lost because the page would have to know which kind to send, a stale page could send the wrong kind, and the backend would still have to check and refuse.
- **D5 — Add an iteration by sending the whole list, read fresh, with identities kept (#222).** The iteration create sends GitHub the full iteration list, current and completed, read from GitHub in the same request and not from Raiden's records. Every existing iteration keeps its identity, name, start and length. The one new entry has no identity. The field's default length and first start date are sent as GitHub reports them, or taken from the earliest iteration when GitHub reports none. The new iteration's dates are sent as entered, with no overlap check in Raiden; a GitHub refusal names a fixed cause. **Why:** GitHub adds an iteration only by replacing the field's settings, and its schema says an included identity preserves "the iteration's identity during replacement updates". An issue points at an iteration by its identity, so a kept identity keeps the iteration's issues. Completed iterations must be included, or the replace deletes them. A fresh read carries forward changes made in GitHub since the last sync instead of reverting them. The lead chose to send overlapping dates as entered, as Raiden sprints allow today. **Refuted alternative:** Build the list from Raiden's synced sprint records, which saves one GitHub read. It lost because those records are only as fresh as the last sync, so an iteration renamed or added in GitHub since then would be reverted or deleted, and its issues would lose their sprint.
- **D6 — Check after the replace that every earlier iteration survived, without a lock (#222).** After the replace, the backend compares GitHub's returned list with the list it read. If an earlier iteration is missing or changed, or exactly one new iteration does not appear, the request names a fixed cause, logs an error with no names and no token, and records no sprint. Raiden does not lock its own saves against each other. The lead chose this at the clarification gate. **Why:** GitHub offers no conditional update on field settings. This check is the only way to notice a lost change or an identity GitHub did not keep. Without it the lead would see success while GitHub lost data. **Refuted alternative:** A short lock per repository in Raiden's table, so two Raiden saves cannot collide. It lost because it cannot stop a change made in GitHub during the same second, it needs expiry handling for a backend that stops mid-write, and two Raiden saves in the same second are rare for one team.
- **D7 — Record the created item as the sync would, and answer success once GitHub accepts (#222).** After GitHub accepts a create, the backend writes the new milestone or iteration as a synced record, the same record the next sync would write, and returns it. If that Raiden write fails, the answer is still success, and the next sync records the item. **Why:** A move into a sprint needs a sprint record Raiden holds, so without the record a move into the new band fails until a reload. Writing exactly what the sync would write means the next sync sees no change, so Raiden keeps no copy that differs from GitHub, as the epic requires. Reporting failure after GitHub accepted would invite a retry and a duplicate. **Refuted alternative:** Run a full Grooming sync inside the create and return its whole answer. It keeps the sync as the only writer of synced records. It lost because it adds every sync read to each create, and a failure after GitHub accepted would show "failed" for an item that exists.
- **D8 — Fixed failure causes for both creates (#222).** Milestone create has two new fixed causes. "Title taken" is chosen when GitHub's structured validation code says the title exists. "Milestone write refused" covers a missing App permission or a lead without write access. Iteration create reuses the existing project write refusal, because the permission and the access are the same as for a move. Anything else is the general GitHub failure. GitHub's text never reaches the page. **Why:** A duplicate title is the most likely refusal, and the lead can fix it in the form. GitHub reports it with a documented code, not free text. A permission refusal and an access refusal cannot be told apart reliably, so each create maps them to one cause, as #149 decided. **Refuted alternative:** One cause for every refusal, as the move does. It is simpler, but the lead gets no hint that only the title needs changing.
- **D9 — The milestone form follows the sprint form's rules (#222).** The New milestone form checks its fields and names the one to fix. Save sends one request and stays disabled until the answer comes. The backend checks the inputs again. The page sends a calendar date, and the backend alone turns it into GitHub's time value, so GitHub stores the entered day. The milestone is created open. **Why:** The sprint form's rules already keep one Save to at most one create. Converting the date in one place avoids a one-day shift between hosts in different time zones. **Refuted alternative:** none
- **The two doc tests now pin the five writes and exactly two write permissions** (a decision stub the verdict on sameera/raiden#223 confirmed). **Why:** Story #215 and D1/D2 reverse the old rule **Refuted alternative:** none
- **Send a milestone due date as noon UTC** (a decision stub the verdict on sameera/raiden#223 confirmed). **Why:** Same calendar day in UTC and US Pacific time; not yet tried (R3) **Refuted alternative:** Midnight Pacific time, which needs time zone data in the Lambda
- **Answer 200 with an empty body when an accepted create's answer is unreadable, and close the form** (a decision stub the verdict on sameera/raiden#223 confirmed). **Why:** G14 requires success once GitHub accepts; a failure would invite a duplicate **Refuted alternative:** Return a record built from the input, which has no GitHub identity
- **A new fixed cause, iterations-changed, for a failed preservation check** (a decision stub the verdict on sameera/raiden#223 confirmed). **Why:** The other causes would not tell the lead to check GitHub before saving again **Refuted alternative:** Reuse the general GitHub failure
- **Send the earliest iteration's start as the field's first start date, or the new one's when empty** (a decision stub the verdict on sameera/raiden#223 confirmed). **Why:** GitHub reports a weekday and no first start date; not yet tried (R1) **Refuted alternative:** none

## Deviation Rationale

- **Departs from record #222 Risks and dependencies (R1) — sameera/raiden#223 DV1.** The sprint create was built without the scratch-project trial that R1 requires first. Nothing shows that GitHub keeps iteration identities and their issues, accepts completed iterations or the chosen start date, or allows this with project write access. If identities are not kept, the first real save damages the project before the check reports it. **Why:** the R1 scratch-project trial is deferred until after merge; the sprint create ships behind the lead's own project write access and the trial will be run and recorded before the feature is announced **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/223#issuecomment-7456564509)
- **Departs from record #222 Risks and dependencies (R3) — sameera/raiden#223 DV2.** The due date is converted to noon UTC, but nothing shows that the scratch-repository test R3 requires has been run. **Why:** the R3 scratch-repository due-date trial is deferred until after merge; noon UTC keeps the entered day in UTC and US Pacific, and the trial will be recorded before announcement **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/223#issuecomment-7456564509)
- **Departs from record #222 Risks and dependencies (R2) — sameera/raiden#223 DV3.** R2 says the check after the write detects a change lost during a save. The check only compares with the list read before the write, so an iteration added in GitHub in between, a reverted rename, or the first of two simultaneous sprints is lost and the lead sees success. The code follows D6, which cannot deliver this claim of R2. **Why:** D6's post-write check compares only against the list read before the write, so a concurrent GitHub edit between read and write goes unreported; GitHub offers no compare-and-set on the iteration field, and this risk is accepted **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/223#issuecomment-7456564509)

## Waived Stories

none

## Deferred Scope

none
