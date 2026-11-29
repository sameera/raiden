---
title: "Close Record: Persist sprint moves and order"
epic: "#149"
feature: "Sync"
date: 2026-11-29
nexus_version: 1.24.2
analyze: ran 2026-11-29 @ 25c493ddcf82aaa07f0d72da5959678921c9d7b5
record: "#154"
record_hash: 344a0bbc8970b6a128e760b25e07cf4574a502ccf7dd20fa46640e9309e14087
range:
  - repo: sameera/raiden
    pr: 157
    base: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6
    head: 2d8f3c3b1114ca7652498567a98768d4bb73e680
story_ranges:
  - story: "#150"
    ranges:
      - { repo: sameera/raiden, pr: 157, base: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6, head: 2d8f3c3b1114ca7652498567a98768d4bb73e680 }
  - story: "#151"
    ranges:
      - { repo: sameera/raiden, pr: 157, base: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6, head: 2d8f3c3b1114ca7652498567a98768d4bb73e680 }
  - story: "#152"
    ranges:
      - { repo: sameera/raiden, pr: 157, base: 1f108ad05dc3130a4d6527b734b2cbf0d068f9d6, head: 2d8f3c3b1114ca7652498567a98768d4bb73e680 }
landed_check:
  - story: "#150"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 157, result: unchanged }
  - story: "#151"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 157, result: unchanged }
  - story: "#152"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 157, result: unchanged }
---

# Close Record: Persist sprint moves and order

## Key Decisions

- **D1 — The backend writes to GitHub inside the move request (#154).** The backend makes the iteration write inside the existing move request, with the signed-in lead's token. **Why:** The move request already checks the editor role and the issue's repository. Putting the write behind those checks keeps the write's scope enforced in one place, next to the sync source. The browser's path to GitHub accepts any query, so a write made from the browser would keep its scope only by convention. The standards already allow the backend to send the lead's token to GitHub. **Refuted alternative:** Write from the page, the same way the backlog reads already reach GitHub. That saves a round trip through the backend and needs no new backend code. It lost because the write's scope could then be checked only in page code, and the project would come from the page instead of from the sync source.
- **D2 — The write targets only the sync source, in three forms (#154).** The iteration write has exactly three forms: add the issue to the project, set its iteration, clear its iteration. The request never names a project, field, item or iteration; the backend takes them from the sync source and the target sprint's record. A clear never adds the issue to the project and never removes its item. **Why:** #151's second criterion needs the add. Its third criterion needs a clear, not a removal, because removing the item would lose the issue's other project fields, which the epic puts out of scope. Taking the target from Raiden's own records means the page cannot point the write anywhere else. **Refuted alternative:** Move an issue to no sprint by removing it from the project. That takes one call, and some teams treat project membership as meaning "planned". It lost because it deletes the item's other field values, such as status, which the epic does not let Raiden write.
- **D3 — With a linked project, GitHub's iteration decides the band (#154).** In a repository with a linked project, the issue's GitHub iteration decides its band, and a move into a project sprint writes no saved assignment. Saved assignments made before this epic are ignored for project sprints; they are not deleted or copied. A repository with no linked project keeps saved assignments as its only record. **Why:** #151's fourth criterion says the band follows GitHub, whatever Raiden saved. Keeping the sprint in both GitHub and Raiden makes two copies, and one can go stale. The epic puts copying old assignments out of scope. **Refuted alternative:** Write both GitHub and Raiden on each move, and let Raiden's copy win on load. That keeps the band during a GitHub outage at read time. It lost because the two copies drift whenever someone changes an iteration in GitHub, which breaks the success metric that GitHub and Raiden agree.
- **D4 — Raiden sprints stay drop targets after a project is linked (#154).** In a repository with a linked project, a move into a Raiden sprint clears the issue's GitHub iteration first, then writes the saved assignment. A move into the no-sprint band also records a no-sprint mark. On load, an iteration that names a project sprint wins; otherwise a saved assignment to a Raiden sprint decides; otherwise the issue has no sprint. The lead chose this at the clarification gate. **Why:** Raiden sprints made before a project was linked stay editable, so these bands exist and leads drop into them today. Without the clear, a leftover iteration would pull the row out of the Raiden sprint band on reload. **Refuted alternative:** Refuse drops into Raiden sprints once a project is linked. That is simpler, and every move in such a repository would be one GitHub write. It lost because it takes away a drop target leads use today.
- **D5 — A refused write shows one fixed cause (#154).** GitHub may refuse because the App lacks the permission or because the lead lacks write access to the project. Both map to one new failure cause. Its text names both: ask the team to grant Raiden permission to change project items, or ask for write access to the project. The existing rollback and notice are reused. **Why:** GitHub tells these two refusals apart only in free-form message text, which is fragile to parse and must never reach the page. **Refuted alternative:** Two failure causes, told apart by GitHub's error message. The lead would get a more precise next step. It lost because it depends on message text GitHub does not document.
- **D6 — The page records the new GitHub sprint after a confirmed write (#154).** After a confirmed iteration write, the page records the issue's new GitHub sprint. **Why:** Without this, the out-of-sync flag from #115 compares the new band against the sprint GitHub had at load time, and flags every successful move as out of sync. **Refuted alternative:** none
- **D7 — The App asks for read and write on Projects, and no other write (#154).** The GitHub App asks for read and write on Projects, and for no other new write. #150 confirms on real GitHub which permission entry a project-item write needs. The organization-level Projects entry is expected; the repository-level entry changes only if that check shows it is needed. The setup guide states the change, the organization owner's approval step, and that leads sign in again afterwards. **Why:** The App's registration is the real limit on what a lead's token can do, so it must allow exactly this write. The standards and the product context already say the same. **Refuted alternative:** none
- **D8 — One saved order per band, overwritten whole, editors only (#154).** Band order is one band order record per band that is not a project sprint: Raiden sprints and the no-sprint band, with or without a linked project. Each save overwrites the whole list. Only a lead with the maintain or admin role may write one. The backend refuses a project-sprint band, caps the list's length, and does not check each row with GitHub. The page ignores rows it does not show. The Grooming sync returns the records and never changes or deletes one. **Why:** This matches Raiden's existing records for goals and saved assignments: one set of records per repository, the same editor check, and records the sync does not own. Refusing project-sprint bands keeps the store clean for the deferred epic. **Refuted alternative:** Store a rank on each issue's own record, such as a fractional position, so a reorder writes one record. Writes are smaller and two editors clash less often. It lost because the page already holds whole-band lists, and fractional positions need periodic rebalancing, which costs more than this team size justifies.
- **D9 — Save order after each reorder; only editors reorder (#154).** The page saves a band's order after each reorder and after each drop into a band that is not a project sprint. At most one save is in flight per band, and the newest order waits behind it. A failed save keeps the order on screen and shows a notice; it does not roll back. The page offers reordering only to a lead with the maintain or admin role. The lead chose this at the clarification gate. **Why:** The per-band queue mirrors the per-row queue moves already use, so the stored order is always the newest one. Rolling back an order would disturb the lead more than the failure does. Turning reordering off for everyone else means nobody sees an order that vanishes on reload. **Refuted alternative:** Save the order once after a pause in editing. That makes fewer writes. It lost because closing the page during the pause loses the order, and the per-band queue already merges bursts of edits.

## Deviation Rationale

none

## Guarantee Evidence

- G1 — judged
- G2 — judged
- G3 — judged
- G4 — judged
- G5 — judged
- G6 — judged
- G7 — judged
- G8 — judged
- G9 — judged
- G10 — judged
- G11 — judged
- G12 — judged
- G13 — judged
- G14 — judged
- G15 — judged
- G16 — judged
- G17 — judged
- G18 — judged
- G19 — judged
- G20 — judged
- G21 — judged
- G22 — judged
- G23 — judged
- G24 — judged
- G25 — judged
- G26 — judged

## Waived Stories

none

## Deferred Scope

none
