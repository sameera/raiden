---
title: "Close Record: Objective owners"
epic: "#265"
feature: "Roadmap"
date: 2026-12-11
nexus_version: 1.30.0
analyze: ran 2026-12-11 @ a3a622372d51ae45d73e8679c6ec7d6874615b40
record: "#285"
record_hash: 821adb86f574a601819f174dba7d11ebb116285847ac31b75d046c24c30603d7
range:
  - repo: sameera/raiden
    pr: 286
    base: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53
    head: c895f0c3583a6ac1e2bfa9f71bebd4cc7459fdcb
story_ranges:
  - story: "#281"
    ranges:
      - { repo: sameera/raiden, pr: 286, base: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53, head: c895f0c3583a6ac1e2bfa9f71bebd4cc7459fdcb }
  - story: "#282"
    ranges:
      - { repo: sameera/raiden, pr: 286, base: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53, head: c895f0c3583a6ac1e2bfa9f71bebd4cc7459fdcb }
  - story: "#283"
    ranges:
      - { repo: sameera/raiden, pr: 286, base: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53, head: c895f0c3583a6ac1e2bfa9f71bebd4cc7459fdcb }
  - story: "#284"
    ranges:
      - { repo: sameera/raiden, pr: 286, base: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53, head: c895f0c3583a6ac1e2bfa9f71bebd4cc7459fdcb }
landed_check:
  - story: "#281"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 286, result: unchanged }
  - story: "#282"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 286, result: unchanged }
  - story: "#283"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 286, result: unchanged }
  - story: "#284"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 286, result: unchanged }
---

# Close Record: Objective owners

## Key Decisions

- **D1 — Each objective entry holds an optional owner record (#285).** The owner record lives inside the objective's entry in the sprint's one objective list. It holds the kind, GitHub's numeric id and the handle at assignment, and no full name, email or avatar. Objectives saved before this epic read as having no owner, and no data moves. **Why:** The id lets a renamed person or team still resolve to the same owner (#282). The saved handle lets a person who lost access, or a deleted team, still show as assigned (#283). Keeping the owner on the list entry means rank changes and removals still need one write, which the #263 decision log already planned: each entry can later take an owner without a new shape. **Refuted alternative:** Also save the full name or team name, so the roadmap could show a full name beside the handle. It lost because it stores personal names in the team's table, which no criterion needs, and the people copy already supplies a current name when one is wanted.
- **D2 — The shown handle comes from the people copy when it holds the owner (#285).** Grooming and the roadmap look the owner's id up in the people copy for that person and repository, if one exists, and show the current handle. Otherwise they show the saved handle. Showing never asks GitHub and never writes anything. **Why:** A renamed login still resolves for anyone who has a copy, and an owner who left is simply absent from the copy, so the saved handle keeps showing. The roadmap stays a read-only page with no new request. **Refuted alternative:** Rewrite the saved handle when a goal editor's page sees a rename, so every reader sees the same handle. It lost because displaying a page would cause writes, and those writes would race the revision guard.
- **D3 — An owner is saved through the add change and a new edit change (#285).** The add change may carry an owner record. Today's text change becomes an edit change, which names new text, a new owner or no owner, or both, and leaves what it does not name as saved. Text and owner typed together save in one change. Unchanged text with an unchanged owner sends nothing. The edit joins the card's one save queue, and the backend applies it under the same role check, revision guard and retries as today. **Why:** One change per Enter means the text without the @owner can never be saved without its owner. Because an edit leaves alone what it does not name, an owner-only edit cannot overwrite a teammate's text saved a moment earlier, and the reverse holds too. The change-based write from #263 already means the backend never takes a whole list from a page, which is what protects owners from older pages (D4). **Refuted alternative:** A separate set-owner change sent after the text change, which keeps each change kind single-purpose. It lost because one Enter becomes two saves, and if the second fails, the text is saved with the @owner removed and no owner.
- **D4 — Older pages cannot drop owners, and a newer page detects an older backend (#285).** An older page that knows no owners sends text changes with no owner, so the backend keeps the saved owner, and it ignores owners in answers. A newer page checks, after any save that carried an owner, that the saved list in the answer carries that owner; if not, the row shows "Not saved". The upgrade guide says to update the backend before the web view. **Why:** The write is already change-based, so the older-page case needs no new mechanism. A newer page in front of an older backend is the only way an owner can be silently lost, because the older backend ignores fields it does not know. **Refuted alternative:** none
- **D5 — The backend checks the owner record's shape only (#285).** The backend refuses an owner record with an unknown kind, a missing or non-positive id, or a handle that is not a valid GitHub login or org/team form, or is too long. It does not check with GitHub that the owner exists or has access. **Why:** Only a goal editor, whose maintain or admin role is checked with GitHub, can write objectives at all, and that person can already type any name into the text, so a checked owner adds no protection. Checking would make the backend use the new members permission on every save, add GitHub reads to each save, and refuse team owners until the organization owner approves the permission. This does not reverse the grooming-sync reasoning that the backend could not tell real data from forged data, because owners, like objective text, are written only after the role check. **Refuted alternative:** Check the owner against GitHub on each save, which guarantees a real owner with current access. It lost on the cost and coupling above, and it protects against nobody the role check does not already stop.
- **D6 — The page reads people and teams from GitHub itself (#285).** All people and teams reads go from the page through the existing gateway with the signed-in person's token, as the backlog reads do. Raiden's backend gets no new endpoint and stores no people list. **Why:** The epic says the list is a copy of GitHub, never a record of Raiden's own. Each lead sees only what GitHub shows them, and there is no new endpoint, token path or table record. **Refuted alternative:** The backend reads the list once and keeps it in the team's table for all leads, so GitHub is read once per team, not once per browser. It lost because it turns GitHub's people data into a Raiden record, needs a new endpoint, and would show one lead's view of GitHub to another lead.
- **D7 — People from collaborators, teams from the organization's teams, and one new permission (#285).** People are the repository's collaborators, covering every kind of access, with full names. This needs repository metadata read, which the App already holds; GitHub also requires the caller to have push access, which every goal editor has. Teams are the organization's teams the lead can see, read in pages, keeping only those with access to the repository; this needs organization members read. A repository owned by a personal account sends no organization read, and its copy holds people only. When the teams read is refused, the copy holds people with the teams-missing mark, and the menu's last line says that teams are not available yet. The setup guide gets one new organization permission, members read-only, and an upgrade section: the organization owner approves, then every lead signs out and in again. The product context's permission row gains the read. **Why:** This is the only route that meets #281's "no other new permission" and the lead's settled choice of organization members read. It needs no write permission, so the standards' ban on new write permissions is untouched. **Refuted alternative:** GitHub's direct read of a repository's teams, which is one read per repository. It lost because it needs repository administration read, a second new and broad permission that #281 and the product context's minimal-permissions rule rule out.
- **D8 — The people copy lives in its own browser database (#285).** The host supplies a second store, in a database separate from the Grooming saved copy, behind the same host-agnostic store contract. It serves both hosts, because the extension frames the web view. Entries are keyed by signed-in person and repository and carry a shape version and a read time; an entry with an unreadable or older shape is dropped. A new release does not drop a valid copy. Only the copies of the most recently used repositories are kept, five as for the Grooming copy. **Why:** The Grooming copy's table would not do: its five-copy cleanup would treat people entries as the oldest and delete them first, and its release rule would drop every people copy at each deploy, which breaks the success metric that the menu shows people at once whenever a copy under 30 days old exists. A second table in the same database would need a version upgrade of that database, which any tab still open on the old release would block, and the Grooming saved copy would then fail too. **Refuted alternative:** A second table in the existing Grooming database, so one clearing covers both. It lost because of the version upgrade that open tabs on an older release block.
- **D9 — The freshness rule for the people copy (#285).** A fresh copy answers and GitHub is not asked. An ageing copy, or one with the teams-missing mark, answers at once, GitHub is asked in the background, and an open menu updates when the answer comes. An expired copy is dropped and the list waits for GitHub. A failed or refused read leaves the copy as it was. A read replaces the copy only after every page has arrived. **Why:** Revision 6 of the roadmap design settled stale-while-revalidate with the one-day and 30-day limits, so the menu opens at once. Checking a teams-missing copy again on every use means teams appear soon after the organization owner approves, at the cost of one small refused read per menu opening until then. **Refuted alternative:** none
- **D10 — Sign-out removes the people copy (#285).** The web view's sign-out clears every people copy together with the Grooming copies before it reloads. The start-up sweep with no stored sign-in clears both. A people copy is written only while the stored sign-in names that copy's person, under the existing sign-in lock. **Why:** The copy holds names and team membership as one person's token saw them. The #253 decisions already set this rule for saved GitHub data. **Refuted alternative:** Keep the copy across sign-out, because it is only a copy of GitHub, so the menu opens at once after signing in again. It lost because the next person on that browser could read another person's view of the organization.
- **D11 — The @ menu is a new design-system part inside the objective field (#285).** Only a goal editor's objective fields offer the menu, in the add row and in the existing rows, and never while Grooming shows last-seen data. @ at the start of a word opens the menu under the cursor; an @ inside a word does not. Teams come first, and typing narrows by login, team name or full name. Up and Down move, Enter or Tab picks, Esc closes the menu and keeps the text. The last line says how old the copy is, or that teams are not available yet. The field holds at most one owner token; a second pick replaces it, and removing the token and saving clears the owner. On save the owner is the picked entry, or else an exact match; that @owner leaves the saved text, and any other @name stays in it. Text that is empty without the owner is not saved, and the row asks for the objective's text. No avatar and no hover card are built. **Why:** Focus stays in the objective field, so the lead names an owner without leaving it, as the success metric asks. The design system has no inline combobox. The search menu's look and list meaning carry over, but its behaviour does not. **Refuted alternative:** Reuse the search menu as it is, opened from the @, which needs no new part. It lost because it moves focus into its own search box and closes on Tab, which breaks "Tab picks" and takes the lead out of the field.
- **D12 — Where owners show (#285).** The owner shows beside the objective text on Grooming's sprint card, as text for everyone and as the token for goal editors; on the roadmap's sprint card; and in the roadmap's narrow-window list, in rank order. The small sprint block on the axis shows no owners. An objective with no owner shows nothing in the owner's place. Handles show as plain text. **Why:** The narrow-window list replaces the card at narrow widths, so leaving owners out there would hide them on small screens. The block has room for three lines and already cuts to "N more". **Refuted alternative:** Owners on the small block too, so they are visible without hovering. It lost because it crowds the block and cuts objective text sooner.
- **D13 — Settings gets a Cache section with Refresh now (#285).** The Settings placeholder becomes a page with a Cache section, using the design's text and naming the current repository. Refresh now runs the same read as the background check and replaces the copy only after a complete answer. On no answer, or a refusal, Settings says so with the cause, and the old copy stays in use. With no current repository, the button is disabled. The section is shown to everyone who is signed in and sends no write to GitHub and nothing to Raiden's backend. **Why:** One read path means one place where a partial answer could replace a good copy. A refusal is treated like no answer, because a person who is not a goal editor and presses Refresh now is refused by GitHub. **Refuted alternative:** none
- **Collaborators (with full names) and teams (with their repositories in the same request) are read through GraphQL, in pages of 100. If the combined teams read fails for a reason other than a refusal, each team is checked on its own by REST.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** REST collaborators carry no full names, and only GraphQL returns a team's repositories in the team request (R3). **Refuted alternative:** REST collaborators and a REST access check for every team, which needs one request per team.
- **When a read ends with the teams refused but the stored, unexpired copy holds teams, the copy stays as it was.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** G25 says a refused read never replaces a usable copy, and a people-only copy would drop teams the lead had. **Refuted alternative:** Always save the people-only result with the teams-missing mark.
- **The change body names the objective's owner as objectiveOwner (missing = not named, null = clear), and a saved list entry holds it as owner.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** The request already uses owner for the repository's owner, so the same word cannot carry both. **Refuted alternative:** Rename the repository's owner field, which would break every older page.
- **A saved field with an @name waits for the people copy (read if none is held yet) before it decides whether the @name is an exact match.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** The exact-match rule needs the list, and a fast typist may leave the field before the menu ever loaded it. **Refuted alternative:** Skip the exact-match rule when no copy is loaded, which would turn a typed owner into plain text by timing.
- **The display reads the browser's copy with a new peekPeople that only reads the store, and matches by kind and GitHub number.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** loadPeople may ask GitHub and may delete a copy, and showing an owner must do neither (G4). **Refuted alternative:** Call loadPeople from each card, which would send GitHub reads when the roadmap only shows text.
- **The field shows the copy's current handle, and a row counts as changed only when the owner's kind or number differs.** (a decision stub the verdict on sameera/raiden#286 confirmed). **Why:** Leaving an untouched row after a rename must not send a save that rewrites the saved handle. **Refuted alternative:** Compare the handle too, which would write on every blur after a rename and race the revision guard.

## Deviation Rationale

none

## Guarantee Evidence

- G1 — tested
- G2 — tested
- G3 — tested
- G4 — tested
- G5 — tested
- G6 — tested
- G7 — tested
- G8 — tested
- G9 — tested
- G10 — tested
- G11 — tested
- G12 — tested
- G13 — tested
- G14 — tested
- G15 — tested
- G16 — tested
- G17 — tested
- G18 — tested
- G19 — tested
- G20 — tested
- G21 — tested
- G22 — tested
- G23 — tested
- G24 — tested
- G25 — tested
- G26 — tested
- G27 — tested
- G28 — tested
- G29 — tested
- G30 — tested
- G31 — tested
- G32 — tested
- G33 — tested
- G34 — tested
- G35 — tested
- G36 — tested
- G37 — tested
- G38 — tested
- G39 — tested
- G40 — tested
- G41 — tested

## Waived Stories

none

## Deferred Scope

none
