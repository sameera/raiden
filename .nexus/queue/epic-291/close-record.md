---
title: "Close Record: Manage a personal repository's sprints in Raiden"
epic: "#291"
feature: "Raiden Projects"
date: 2026-12-13
nexus_version: 1.34.0
analyze: ran 2026-12-13 @ 0a2b33b158c049fc94e5bb6e91db660fae2b13e7
record: "#295"
record_hash: 7f3df80b8292326ec15478113eede77e6f74e4033798e397d88d31f546685c3a
range:
  - repo: sameera/raiden
    pr: 307
    base: bde600e115f72818c2b19747952e863c9d2d5eef
    head: 684ad482bef1f9b79a3ec9a5023c8c426fba7b5f
story_ranges:
  - story: "#292"
    ranges:
      - { repo: sameera/raiden, pr: 307, base: bde600e115f72818c2b19747952e863c9d2d5eef, head: 684ad482bef1f9b79a3ec9a5023c8c426fba7b5f }
  - story: "#293"
    ranges:
      - { repo: sameera/raiden, pr: 307, base: bde600e115f72818c2b19747952e863c9d2d5eef, head: 684ad482bef1f9b79a3ec9a5023c8c426fba7b5f }
  - story: "#294"
    ranges:
      - { repo: sameera/raiden, pr: 307, base: bde600e115f72818c2b19747952e863c9d2d5eef, head: 684ad482bef1f9b79a3ec9a5023c8c426fba7b5f }
landed_check:
  - story: "#292"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 307, result: unchanged }
  - story: "#293"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 307, result: unchanged }
  - story: "#294"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 307, result: unchanged }
---

# Close Record: Manage a personal repository's sprints in Raiden

## Key Decisions

- **D1 — The planning choice is one Raiden-owned record among the repository records (#295).** Save the planning choice under GitHub's permanent identity for the repository, apart from every kind of record that a sync replaces or deletes. A repeated switch leaves the same single record and succeeds. The record has no expiry and no off value. **Why:** The permanent identity stays the same through a rename and a transfer, and all of Raiden's other repository records already use it. A lead who loses the answer to a click can click again safely. **Refuted alternative:** Store an "in Raiden" value in the sync source. It adds no new record. It lost because a sync may replace or delete that record, so an ordinary load could undo the lead's choice.
- **D2 — The backend alone decides who may switch (#295).** The backend checks the owner type and the role with GitHub on every switch request, using the person's own sign-in. It accepts only a user-account owner and the maintain or admin role. Any other or unreadable answer is a refusal. The check runs before any write. The page uses the sync's answer only to decide whether to show the button. **Why:** A request can be sent without the page. The role check already works this way for goals, sprints and moves. **Refuted alternative:** none
- **D3 — On a personal repository the iteration warning no longer waits for a first sprint (#295).** On a personal repository, the iteration warning shows when Grooming has loaded, no sync source was found and the planning choice is absent. Organization repositories keep today's rule and get no button. The text beside the button says that sprint changes will not be sent to GitHub and that Raiden offers no way back. The button cannot be clicked again while the switch saves. A failure shows inside the warning with a fixed cause, and the button works again. If GitHub refuses the list of linked projects for a personal repository, the sync treats it as no linked project. Any other error still fails the load. **Why:** The lead must be able to switch before making a sprint. One click has a lasting effect, so the text must say so. The warning already has a place in both hosts. **Refuted alternative:** Put the button on the Settings page and keep the warning as it is. That page suits a lasting setting. It lost because the lead would have to leave the warning to find the fix.
- **D4 — The backend stops all project traffic, and the browser follows its answer (#295).** The Grooming sync, the sprint create and the issue move read the planning choice before any project step. If it is present, they ignore any recorded sync source and send no project request. If the repository records cannot be read, the request fails before any project step. The Grooming sync asks for the repository's identity in its own request, so it no longer asks for linked projects before it knows the choice. The browser reads a project only when the sync names one. "Try again" on sprint progress is the one browser project read that does not follow a fresh sync, so it first repeats the choice read and goes on only after a clear "not on" answer. **Why:** A page opened before the switch, or an older copy of the web view, does not know about the choice. The backend does. A failure must stop planning, not restart GitHub project traffic. **Refuted alternative:** Block project requests in the browser's shared GitHub connection. One check would cover every page. It lost because it does not cover the backend's project reads and writes, and an old page would not have the check.
- **D5 — Switching copies and converts nothing, and later syncs leave sprint records alone (#295).** The switch writes the planning choice and no other record. On a Raiden Project, a sync updates synced milestones only. It does not add, change or delete any sprint or the recorded sync source. A leftover synced sprint stays stored, is not shown and cannot receive issues. **Why:** Today's sync deletes synced sprints when it finds no sync source. It never touches Raiden-owned records. Skipping the sprint step removes the only path that could delete a sprint. **Refuted alternative:** Delete leftover synced sprints and the sync source at the switch. The records would be cleaner. It lost because the switch would then delete data and could fail part way.
- **D6 — The backlog uses the existing read of the repository's open issues (#295).** A Raiden Project uses the backlog read that Grooming already uses when no project is linked. It reads up to 1,000 issues, then the parents it still needs. When more issues exist, the existing note says how many are not shown. **Why:** Personal repositories already use this read, and it sends no project request. **Refuted alternative:** List issues directly from the repository, which has no 1,000 limit. It lost because it adds a second way to read the same backlog for a rare repository size.
- **D7 — A Raiden Project shows no GitHub sprint comparison and no progress bar (#295).** On a Raiden Project, Grooming shows no out-of-sync mark on any row and no progress bar on any sprint card. The current sprint's card keeps its glow. **Why:** Raiden has not read GitHub's sprint, so today's mark would read "In GitHub: no sprint" on every planned row. Progress is counted only from a GitHub project, so today's bar would read "0 of 0 closed" even for a sprint that holds issues. Both would report something wrong. The lead chose to hide the bar. **Refuted alternative:** Count progress from the moves saved in Raiden. It gives the lead a real figure. It lost because it needs a new read of closed issues, which makes #293 much larger.
- **D8 — The indicator is the Raiden R icon in a shared eyebrow (#295).** Make the eyebrow a design-system component, with its own guideline page, and use it on all four pages, the unbuilt ones included. The indicator is the Raiden R icon beside the repository name in the eyebrow, sized to the eyebrow's text. Its tooltip and its text alternative read "Raiden Project". The icon takes keyboard focus so that the tooltip also shows without a pointer. It does nothing when clicked and cannot be dismissed. Each host supplies the icon, as the web view already does for its top bar. The web view supplies it inside the extension too, where no top bar shows. Once a repository is known to be on a Raiden Project, a late "not on" answer cannot remove the indicator. Only a change of repository or person does. The choice is kept in page memory only. **Why:** The icon sits beside the name of the repository it describes and takes no page height. A shared eyebrow gives every page the same style and the indicator, including pages built later. Only Grooming runs the sync, so the other pages need their own small read. The lead chose the place and the icon. **Refuted alternative:** Show a full-width line of text above every page. It is harder to miss and always states that sprint changes are not sent to GitHub. It lost because it takes height from every page permanently.
- **D9 — A choice that cannot be read is shown as unknown (#295).** While the choice read runs, the indicator's place is empty. If it fails and no other answer has given the choice, a neutral line in the eyebrow says that Raiden could not check whether the repository is on a Raiden Project, and offers Try again. It never says "on" or "not on". **Why:** With an empty space, a person on a Raiden Project could assume that their changes reach GitHub. #294 exists to prevent that mistake. **Refuted alternative:** Show nothing after a failure. It is simpler. It lost because the person cannot tell a failure from a repository that is not on a Raiden Project.
- **A saved Grooming copy stores neither onRaiden nor ownerUser; a view from it takes the choice from the page-memory choice read and hides marks and progress while it is unknown.** (a decision stub the verdict on sameera/raiden#307 confirmed). **Why:** G23 bars the choice from browser storage, and a default of not-on would flash the G9 banner and G18 marks on a Raiden Project. **Refuted alternative:** Revise G23 to let the saved copy keep onRaiden.
- **A Grooming view shown from the saved copy shows no red banner; the banner comes with the fresh sync.** (a decision stub the verdict on sameera/raiden#307 confirmed). **Why:** The saved copy holds no ownerUser, so a banner from it could show for a personal repository without its switch button. **Refuted alternative:** Keep ownerUser in the saved copy.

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
- G32 — judged
- G25 — judged
- G26 — judged
- G27 — judged
- G28 — judged
- G29 — judged
- G30 — judged
- G31 — judged

## Waived Stories

none

## Deferred Scope

none
