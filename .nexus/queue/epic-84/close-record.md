---
title: "Close Record: The lead creates and edits sprints in Grooming when GitHub has none"
epic: "#84"
feature: "Grooming Tab"
date: 2026-11-28
nexus_version: 1.23.0
analyze: ran 2026-11-28 @ 11f7965da55e664f542ac86c271522c80a545bc0
record: "#125"
record_hash: ae9c83274a6a0613b1af6e363a006149c6aafdd4ef323339c98564c89163a900
range:
  - repo: sameera/raiden
    pr: 129
    base: 2977601093caff42e138b227ac1c7d9140c0e5c9
    head: b501a2baa005a1f43efcbacc877693fad446a90d
story_ranges:
  - story: "#122"
    ranges:
      - { repo: sameera/raiden, pr: 129, base: 2977601093caff42e138b227ac1c7d9140c0e5c9, head: b501a2baa005a1f43efcbacc877693fad446a90d }
  - story: "#123"
    ranges:
      - { repo: sameera/raiden, pr: 129, base: 2977601093caff42e138b227ac1c7d9140c0e5c9, head: b501a2baa005a1f43efcbacc877693fad446a90d }
landed_check:
  - story: "#122"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 129, result: unchanged }
  - story: "#123"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 129, result: unchanged }
---

# Close Record: The lead creates and edits sprints in Grooming when GitHub has none

## Key Decisions

- **D1 — A sprint made in Raiden is an ordinary sprint record, marked Raiden-owned (#125).** A Raiden sprint is stored as the same kind of sprint record the sync writes, in the repository partition, marked Raiden-owned. The backend makes its sprint identity once, at creation, in a form that cannot match any identity built from a GitHub field and iteration. **Why:** The goal write, the move write, the band view and the sync's answer already work on any sprint record the partition holds. So a Raiden sprint gets goals, moves, band placement and the current-sprint rule with no change to those parts. The sync already skips records not marked synced, which is the marking rule the storage standard prescribes. A separate identity form means a later sync can never write a synced record over a Raiden sprint, or the reverse. **Refuted alternative:** A separate kind of record for Raiden sprints, kept apart from the sprint records. It would keep Raiden sprints away from the sync by their key alone instead of by a mark. It lost because the goal write, the move write, the sync's answer and the band view would each need to learn a second kind of sprint, and the mark already gives the same safety.
- **D2 — An edit keeps the sprint identity and rewrites only name, start and end (#125).** An edit keeps the sprint identity. It replaces only the name, the start date and the end date on the existing Raiden sprint. It never deletes and recreates the record, and it never touches a goal or an assignment record. **Why:** Goals and assignments are separate records that point at the sprint identity. A fixed identity keeps the goal and the issues with the sprint with no copying of those records. **Refuted alternative:** none
- **D3 — Only a lead with the maintain or admin role may create or edit a sprint (#125).** The sprint write checks the caller's role on every request. It asks GitHub with the caller's own sign-in, in the same repository query the goal and move writes make, and refuses a role below maintain. The page shows the New sprint control and the edit action only when the may-edit flag is true. The lead chose this rule at the clarification gate, over the epic's assumption. **Why:** The goal and move writes settled this rule for a reason that holds here too. The backend is reachable from the internet, and on a public repository anyone who signs in with GitHub can read the repository. Under the epic's rule, anyone could fill a team's Grooming with sprints, and with no delete nobody could remove them. One rule for every Raiden write in Grooming is also simpler to explain and to test. It needs no new GitHub App permission. **Refuted alternative:** The epic's rule, where any signed-in lead who can read the repository may create and edit sprints. It suits private repositories, where reading already means team membership. It lost on public repositories, where a stranger's sprints could not be deleted.
- **D4 — "No linked project" is the absence of a recorded sync source, and the backend enforces it on create only (#125).** The page offers New sprint when the sync's answer has no sync source. On create, the backend refuses when the partition holds a recorded sync source. An edit is allowed whether or not a sync source exists. **Why:** This is the rule that leaves Grooming with no bands today, as the epic's first assumption requires. The last sync already records it in the partition, so checking it costs no GitHub request. Checking it in the backend keeps the rule true for a request sent around the page. Edit ignores it because the epic says sprints made in Raiden stay editable after a project is linked. **Refuted alternative:** Read the repository's linked projects and iteration fields from GitHub again on every create. That is fresher, because a project linked since the last sync would block the create at once. It lost because it copies the sync's choice of project into a second place and adds the heaviest GitHub query to every create. A sprint created in the short gap is the kind of sprint the epic already says survives a later link.
- **D5 — Only a sprint made in Raiden can be edited (#125).** The edit action appears only on a Raiden sprint's card. The backend refuses an edit whose identity is a synced sprint or is not in this repository's partition. **Why:** A synced sprint belongs to GitHub, and the next sync would undo an edit to it. The broader rule that synced sprints and milestones are read-only everywhere in Raiden is deferred to the separate stub. This decision only keeps the new edit from becoming a way to change synced sprints. **Refuted alternative:** none
- **D6 — The form checks its fields, and the backend checks them again (#125).** The name must not be empty after trimming. The name is one line, with line breaks turned into spaces, and at most 100 characters. Both dates must be real calendar dates, and the end must not be before the start. The form names the failing field and sends nothing. The backend applies the same rules and refuses bad input before any write. Overlapping sprints are allowed. **Why:** The acceptance criteria want the form to name the field, so the check runs in the page. The backend is reachable directly, so it cannot rely on the page. The lead chose the 100-character cap at the clarification gate, to keep a sprint card readable. Overlap is allowed because the current-sprint rule, where the earliest start wins, already handles it. **Refuted alternative:** Refuse a sprint whose dates overlap another sprint. GitHub iterations do not overlap, so this would match them. It lost because synced sprints and Raiden sprints can both exist after a project is linked, which the epic allows, and no story asks for the rule.
- **D7 — One sprint write per save, and the page shows the saved record without a new sync (#125).** Each Save sends one sprint write and waits for its answer, and Save stays disabled until the answer comes. On success, the page puts the returned record into its loaded sprints and places the bands again. On failure, the form stays open with the lead's values, and the stored sprint is unchanged. A teammate sees the change on their next load. If two leads save at the same time, the last save wins. **Why:** Band placement is a date calculation on data the page already holds, so a new sync after each save would repeat GitHub requests and reload the backlog for nothing. Disabling Save during the write stops a double click from creating two sprints, which matters because there is no delete. **Refuted alternative:** Run the Grooming sync again after every save, so the page always matches the store with no separate update path. It lost on cost: it repeats the whole GitHub read and the backlog load for a change the page already knows.
- **D8 — Nothing reaches GitHub, and the sign-in rules stay as they are (#125).** The sprint write sends GitHub only the read-only repository query for identity and role. It writes nothing to GitHub. The caller's sign-in is never stored, never logged, and sent only to GitHub's API. **Why:** Initiative #80 settled that nothing is written to GitHub before the later write-back epic, and the standards prohibit it. This decision restates it as guarantees for the new write. **Refuted alternative:** none
- **A Raiden sprint's identity is raiden: followed by 32 random hex characters, made once by the backend at creation.** (a decision stub the verdict on sameera/raiden#129 confirmed). **Why:** Synced identities are <field>#<iteration> from GitHub node IDs, which never hold a colon, so the two forms never collide (D1). **Refuted alternative:** A counter-based raiden#<n> identity, which needs a race guard and shares the # separator.
- **Both sprint writes go to POST /grooming/sprint; a body without id creates, a body with id edits.** (a decision stub the verdict on sameera/raiden#129 confirmed). **Why:** The record's Mechanism names one sprint write, and both writes share the origin, token, input and role checks. **Refuted alternative:** Separate create and edit routes, which duplicate the checks.

## Deviation Rationale

none

## Waived Stories

none

## Deferred Scope

none
