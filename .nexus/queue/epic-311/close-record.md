---
title: "Close Record: Assign sprints to milestones by drag and drop"
epic: "#311"
feature: "Release Planning"
date: 2026-12-14
nexus_version: 1.31.1
analyze: ran 2026-12-14 @ f0f870f748475a26947c7be2756c49365cf5628c
record: "#320"
record_hash: 093c73bc9cbbc238a25d66924b2d28427c85bb03f8fdc225db3522c8fcb91a26
range:
  - repo: sameera/raiden
    pr: 322
    base: 238cca449ae353df460c7d2e238f1c50292f2f24
    head: b18bc7840a279b810a4732e48c6e99f79bcc2c0e
story_ranges:
  - story: "#313"
    ranges:
      - { repo: sameera/raiden, pr: 322, base: 238cca449ae353df460c7d2e238f1c50292f2f24, head: b18bc7840a279b810a4732e48c6e99f79bcc2c0e }
  - story: "#314"
    ranges:
      - { repo: sameera/raiden, pr: 322, base: 238cca449ae353df460c7d2e238f1c50292f2f24, head: b18bc7840a279b810a4732e48c6e99f79bcc2c0e }
  - story: "#316"
    ranges:
      - { repo: sameera/raiden, pr: 322, base: 238cca449ae353df460c7d2e238f1c50292f2f24, head: b18bc7840a279b810a4732e48c6e99f79bcc2c0e }
landed_check:
  - story: "#313"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 322, result: unchanged }
  - story: "#314"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 322, result: unchanged }
  - story: "#316"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 322, result: unchanged }
---

# Close Record: Assign sprints to milestones by drag and drop

## Key Decisions

- **D1 — The choice is its own record, one per sprint (#320).** Raiden keeps the saved choice in a record of its own in the repository's records, keyed to the sprint. The record names a milestone by GitHub's permanent identity, or it says "no milestone". With no record, the sprint was never dragged. **Why:** The sync rewrites and deletes the sprint records it copied from GitHub, so a choice kept on one would be lost. It never touches a record keyed to a sprint. The permanent identity survives a rename, a new due date, and a close and reopen. A separate "no milestone" state keeps a removed sprint out when a fitting milestone appears later. **Refuted alternative:** Keep the choice on the sprint's own record. It needs no new kind of record, and a deleted sprint takes its choice with it. It lost because the sync would have to merge Raiden's data into records it now replaces whole, and one mistake there erases the lead's plan.
- **D2 — A choice that stops applying stays saved (#320).** Nothing clears a saved choice when its milestone closes, loses its due date or is deleted. The choice becomes dormant. If the milestone reopens or gets a due date again, the sprint returns to it, unless an editor has dragged the sprint elsewhere since. A deleted milestone never comes back, so that choice stays dormant until the next drag. **Why:** The epic says the choice wins for as long as the milestone is open and has a due date. A reopened milestone meets that again. The Timeline also needs the choice after the close, to show the sprint under its delivered milestone. **Refuted alternative:** The sync deletes the choice when its milestone becomes unusable. A sprint would then never move back unexpectedly. It lost because the sync would change a record keyed to a sprint, which grooming-sync invariant 3 forbids, and the Timeline could not show the sprint under the delivered milestone.
- **D3 — One placement rule takes the saved choices as an input (#320).** The shared placement rule takes the saved choices as a required input. It checks the choice first and falls back to the date rule. Both pages keep calling this one rule. The only difference between them is the one that exists today: the Timeline also accepts closed milestones. For a choice, the close day is the only date test. The due date is not compared with the sprint's start. **Why:** Two copies of the rule could drift apart, which is why #264 made one rule. The due-date test is dropped for a choice because a lead may assign a sprint to a milestone due before the sprint starts. If that milestone closes later, the sprint must still stay with it on the Timeline. **Refuted alternative:** The backend works out each sprint's milestone and returns it. The rule would then have one home, and the pages would only draw. It lost because a drop must show at once, before any answer. The close day is also read in the viewer's own time zone, which the backend does not know.
- **D4 — The backend checks the role with GitHub, and the rest against Raiden's own records (#320).** On each save the backend asks GitHub, with the caller's token, for the caller's role, and refuses a person who is not an editor. It refuses a sprint Raiden holds no record of. It refuses a milestone that Raiden's records do not hold, or hold as closed or without a due date. "No milestone" needs no milestone check. Each refusal has its own fixed reason for the notice. **Why:** The backend can be reached without the page, so hiding the handle protects nothing. The role check is the one goals and issue moves use. Raiden's records were refreshed when the editor's page loaded, so they are recent enough to check a milestone. **Refuted alternative:** Also read the milestone from GitHub on each save. It catches a milestone closed a moment ago. It lost because it adds a GitHub read and a failure path to every drop, and the milestone can still close one second later.
- **D5 — A sprint is dragged by a handle on its card (#320).** The sprint card gets a drag handle beside the sprint's name, for an editor only. The rest of the card does not start a sprint drag. A sprint drag carries a mark that differs from the marks of an issue drag and an objective drag. Each place accepts only the kinds meant for it. The design system's rule on read-only GitHub data gains a sentence that names the sprint's milestone choice as Raiden data. **Why:** The card holds text fields, buttons and objectives that have their own drag. A handle keeps text selection and the objective drag working. Separate marks let one band take an issue drop and a sprint drop without confusing them. **Refuted alternative:** Make the whole card draggable. It is easier to find and to grab. It lost because selecting text in the goal or an objective could start a sprint drag, and an objective drag would sit inside a sprint drag.
- **D6 — The whole milestone group takes the drop (#320).** A sprint can be dropped on a milestone's header or on any sprint band under it, and the whole group is highlighted as one target. There is no insertion line, because dates decide the order inside the milestone. "No milestone" works the same way. While a sprint is dragged, every open milestone with a due date shows its header, even when the filters hide all its sprints. An empty "No milestone" place shows when no sprint is there. A milestone with no due date takes no drop. The page scrolls near its edges, as it does for an issue drag. **Why:** A milestone's header can be off screen while its sprints are in view. By default the filters hide a milestone whose sprints have all ended, and #313 AC1 promises a drop on any open milestone with a due date. **Refuted alternative:** Only the header takes the drop. Bands would then take only issues, which is simpler. It lost because a lead would have to scroll to a thin header line for every move.
- **D7 — A drop where the sprint already shows saves nothing (#320).** When a sprint is dropped on the place it already shows under, nothing changes and nothing is saved. A sprint placed by dates stays placed by dates. **Why:** A group is a large target, so an abandoned drag often ends on the sprint's own group. Saving that drop would fix the sprint in place with no visible sign, and the epic leaves out any action that returns a sprint to date placement. An issue dropped on its own band also saves no move today. The lead confirmed this choice while the record was drafted. **Refuted alternative:** Every drop on a milestone saves a choice, also on the sprint's own milestone. A lead could then fix a sprint in place before changing a due date. It lost because an accidental drop would look the same and could not be undone.
- **D8 — Sprints move by dragging only (#320).** The drag handle has no keyboard move. This epic ships the drag alone. **Why:** The epic promises a drag and names no keyboard path. The lead chose to keep that scope while the record was drafted. **Refuted alternative:** Alt+Up and Alt+Down on the handle move the sprint to the previous or next place, as the keys for issue rows, headers and objectives do. Every move would then work without a pointer. It lost because it adds a criterion to #313 and work to #314 that the epic did not ask for.
- **D9 — A drop shows at once, and the last save wins (#320).** The page shows the new place before the save answers. Each sprint has at most one save running. If the editor moves the same sprint again, only the newest place waits and is sent next. Different sprints save independently. If a save fails, any waiting place is dropped and the sprint returns to its last saved choice, or to its place by dates when it has none. Between two editors, the last save wins, and each sees the other's change after a reload. No sprint can be moved while the page shows its copy from the last visit or after a refresh failed. **Why:** This is how issue moves behave today, so a lead learns one behaviour. One save at a time stops a slow early save from landing last. **Refuted alternative:** Refuse a save when a teammate changed the same sprint since this page loaded. It protects the teammate's change. It lost because a choice is one value that shows on the page and is easy to set again. Sprint goals already use last save wins.
- **D10 — One Timeline block for each group of neighbouring sprints (#320).** The wide axis draws one block per run. Every block of a milestone shows the same title, status, due date and total sprint count. A run ends at a column whose sprint belongs elsewhere, and at a column whose sprint is hidden under a delivered milestone. "No milestone" is drawn the same way. The milestone still has one due-date flag. Shading for elapsed and overdue time stays inside each block. The narrow list keeps one group per milestone, because it is not tied to columns. Two texts become wrong and change. The note "Sprints after the last due date." is dropped from "No milestone" on both layouts. "Due outside the sprints shown:" becomes "No sprint in view:". **Why:** Today a block spans from the milestone's first column to its last. With sprints apart, it would cover another milestone's sprints and put them under the wrong title. One block per run puts each sprint directly under its own title, and the axis stays in date order. **Refuted alternative:** Give each milestone its own row, with one title and marks in its columns. Each milestone would then show once. It lost because the lane grows with every milestone, and a reader must trace a column up through several rows to find a sprint's milestone.
- **One record per sprint at place#sprint#<id> with one milestone attribute; the sync answer lists them as placements** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** The sync reconciles only the sprint#, milestone# and source prefixes, so a place# record is never touched (G12) **Refuted alternative:** An attribute on the sprint record
- **POST /grooming/place takes milestone: null as no milestone; the record keeps one milestone attribute, empty for no milestone** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** Keeps one record shape and the existing refusals unchanged **Refuted alternative:** A separate none: true field or a second attribute
- **removal.test.tsx excludes .rd-band__handle from its no-draggable-in-a-goal-card check** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** The test guards against reordering goals; the handle moves a sprint between milestones (D5) **Refuted alternative:** Make the whole card draggable with no handle
- **useSprintPlaces in sprintplace.ts mirrors the move book instead of extending useMoves** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** useMoves is keyed by issue and band, and a sprint drop has a different target, failure text and rollback source **Refuted alternative:** Generalise useMoves to take any key
- **The existing .rd-bands__loose break takes the sprint drop and is drawn during a sprint drag even when empty** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** Reuses the one place the page already labels No milestone (D6, G21) **Refuted alternative:** A separate fixed drop zone in the toolbar
- **A milestone's first block keeps the key m:<id>; later blocks use m:<id>@<first column>** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** Each block must be its own Tab stop with a unique key, and the existing single-block key stays as it was **Refuted alternative:** Key every block by its first column
- **blockShading in the Timeline logic returns the elapsed and overdue fractions of a block** (a decision stub the verdict on sameera/raiden#322 confirmed). **Why:** A property test can then check that shading never leaves its block **Refuted alternative:** Patch the inline arithmetic in the page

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

## Waived Stories

none

## Deferred Scope

none
