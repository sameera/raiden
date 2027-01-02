---
title: "Close Record: Active Sprint shows every project's sprint under All Projects"
epic: "#458"
feature: "Active Sprint"
date: 2027-01-02
nexus_version: 1.54.1
analyze: ran 2027-01-02 @ ecc543cc9f97225502e7378560dcc517e2e32032
record: "#464"
record_hash: ce4eeef3db961c6c4ea92760891bbf4c388a2b3aa22a400575d04652584df7d6
range:
  - repo: sameera/raiden
    pr: 465
    base: 3ea1cb3b8129bd1adce23f846264a2773338367c
    head: 4b29317ace3c25f9eff4130ba293bede621b0867
story_ranges:
  - story: "#459"
    ranges:
      - { repo: sameera/raiden, pr: 465, base: 3ea1cb3b8129bd1adce23f846264a2773338367c, head: 4b29317ace3c25f9eff4130ba293bede621b0867 }
  - story: "#460"
    ranges:
      - { repo: sameera/raiden, pr: 465, base: 3ea1cb3b8129bd1adce23f846264a2773338367c, head: 4b29317ace3c25f9eff4130ba293bede621b0867 }
  - story: "#461"
    ranges:
      - { repo: sameera/raiden, pr: 465, base: 3ea1cb3b8129bd1adce23f846264a2773338367c, head: 4b29317ace3c25f9eff4130ba293bede621b0867 }
  - story: "#462"
    ranges:
      - { repo: sameera/raiden, pr: 465, base: 3ea1cb3b8129bd1adce23f846264a2773338367c, head: 4b29317ace3c25f9eff4130ba293bede621b0867 }
  - story: "#463"
    ranges:
      - { repo: sameera/raiden, pr: 465, base: 3ea1cb3b8129bd1adce23f846264a2773338367c, head: 4b29317ace3c25f9eff4130ba293bede621b0867 }
landed_check:
  - story: "#459"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 465, result: unchanged }
  - story: "#460"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 465, result: unchanged }
  - story: "#461"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 465, result: unchanged }
  - story: "#462"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 465, result: unchanged }
  - story: "#463"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 465, result: unchanged }
---

# Close Record: Active Sprint shows every project's sprint under All Projects

## Key Decisions

- **D1 — A section reuses the single-repository page's parts, not the whole page (#464).** Each section uses the single-repository page's list read, follow-up reads, issue list and messages. The list read can start from a sync and an access answer that the page already has. **Why:** The epic asks each section to match the project's own page. The same reads and rules give that match without a second copy of them. Grooming's loaded issues cannot serve, because they hold open issues only. **Refuted alternative:** Show the whole existing page once per repository. It needs little new code and cannot differ from that page. But a shared project would show once per repository, nothing would limit how many load at once, and the sections would overwrite each other's sprint data for the issue sheet.
- **D2 — Both All Projects pages use one shared load (#464).** Finding, syncing, grouping, naming and ordering the projects, the count and the failure note come from the shared load. Each page adds its own read of a project and its own choice of reading repository. The pages share the rules, not the loaded data. **Why:** The page must cover the projects that Grooming covers. One set of rules keeps the two equal. **Refuted alternative:** A separate load for Active Sprint. It could not disturb Grooming. But the rules for dropping, grouping and naming would exist twice, and one copy could change without the other.
- **D3 — A shared project is read through the first repository whose updates the lead may read (#464).** The reading repository is the first repository of the project, in owner and name order, that loaded and whose updates the lead may read. Its Active Sprint page is the project's own page for every comparison in this epic. **Why:** The lead can already open that repository's page and see the whole project's sprint there, so the section shows nothing new to them. The choice of repository matters because saved assignments, row orders and sprints made in Raiden are kept for each repository. **Refuted alternative:** Always use the repository that Grooming uses. Both All Projects pages would then agree on row order and on sprints made in Raiden. But a lead who may read the project through another repository would see only an explanation, because of how the repositories are named.
- **D4 — When a project shows only its name and the explanation (#464).** A repository that GitHub refuses, on the sync or on the access question, is dropped before any other rule, and the page says nothing about it. A project gets an explained section when every one of its remaining synced repositories answers that the lead is not a member. When one of those questions failed, the project has failed to load. A public repository where the lead is not a member, and whose sync failed for any cause but refused access, gets its own explained section under its own name. The same happens to each remaining repository of a project that would get an explained section when the project's title cannot be read. Active Sprint for one repository keeps its own rule, as G23 of #418 and D3 of #405 state it: nothing shows before the access question is answered, and "not a member" wins over any other failure. **Why:** The explanation is the real reason the lead sees no sprint there, whatever the sync says. It also wins on the repository's own page. Raiden cannot tell a lasting sync failure from a passing one: when GitHub refuses an organization repository's list of projects, the answer looks like a passing fault. A retry could only add the project's name. Raiden never learns that a refused repository belongs to a project. **Refuted alternative:** Name such a repository in the failure note, as Grooming does. Both pages would then list the same projects, and a retry after a passing fault would find the project. But when the failure lasts, Try again would fail every time, while the repository's own page gives the real reason.
- **D5 — Four load at once, all sections show together, and leaving stops the load (#464).** At most four repositories load at once, then at most four projects. All sections then show together, and the follow-up reads run for at most four sections at once. Leaving the page starts no further reads. The page saves no copy. **Why:** Sections do not move while the lead reads the list, as #337 chose for Grooming. Two pages now work under All Projects, so leads will switch between them, and a load that kept running would add its requests to the next one. **Refuted alternative:** Show each section when it is ready. The first sprint would appear sooner. But sections are in name order, so later ones would push the others down, and a slow project would look like a missing one.
- **D6 — Try again repeats only what failed and never changes a section that shows issues (#464).** The page's Try again reloads only the failed repositories. A section that shows issues keeps its issues, its updates and its reading repository. An explained section changes only when a repository of that project that the lead may read has loaded. A section's own Try again repeats only its updates or only its pull requests. **Why:** A retry should only add to the page. **Refuted alternative:** Use Grooming's retry unchanged. It ends on the same repository as a fresh load. But it reads a shared project again when one of its repositories recovers, and the project disappears from the page if that read fails.
- **D7 — A section decides the repository and sprint data for its links and the issue sheet (#464).** Everything in a section, and a sheet opened from it, uses the section's reading repository as the current one and the section's sprint data, with no right to edit. The sheet keeps both for related issues and on Back. **Why:** All Projects has no current repository. All Projects on Grooming already gives each group its own in this way. **Refuted alternative:** none
- **D8 — Picking All Projects keeps Active Sprint or Grooming open (#464).** When All Projects becomes the choice, Active Sprint or Grooming stays open, and any other page changes to Grooming. Restoring the remembered choice follows the same rule, so a reload opens Active Sprint, the page Raiden opens first. This supersedes four parts of earlier records. In #346, D2 said that picking All Projects switches to Grooming and that every other page shows the pick prompt. G2 said that the pick opens Grooming. G3 said that every page other than Grooming shows the prompt. All three now name Active Sprint beside Grooming. The rest of G2 and G3, about the breadcrumb and about reading no current repository, stays. In #389, G47 said that Active Sprint shows the prompt while All Projects is chosen. It no longer applies. **Why:** #346 opened Grooming because no other page supported All Projects. Active Sprint now does, and #463 asks for it to stay open. **Refuted alternative:** Keep whatever page is open. The rule is simpler. But Roadmap and Features would then show only the prompt, and #463 keeps today's behaviour there.
- **loadActiveProjects wraps the gateway so every request after the page is left is rejected unsent.** (a decision stub the verdict on sameera/raiden#465 confirmed). **Why:** This covers reads started deep inside the list read without passing a signal through each one. **Refuted alternative:** Check for a left load only between repositories and projects.
- **sectionTurns counts sections, not requests: a section's updates and pull requests share one turn, and a section's Try again waits for a turn like any other read.** (a decision stub the verdict on sameera/raiden#465 confirmed). **Why:** The limit is on sections, and a retry that skipped the queue could make a fifth one read. **Refuted alternative:** Wait for each group of four sections to finish before starting the next.
- **loadActiveProjects updates an ActiveMemory (shown sections, synced repositories and their access answers) that the page passes to each Try again.** (a decision stub the verdict on sameera/raiden#465 confirmed). **Why:** A retry must group a recovered repository with the ones that already loaded, without reading them again. **Refuted alternative:** Return the synced repositories in the answer and pass the whole previous answer back, as Grooming's Loaded does.
- **A retry never re-reads a project whose section has a reading repository, also when the section lists no issue.** (a decision stub the verdict on sameera/raiden#465 confirmed). **Why:** The section already shows the project's sprint, and a second read could only lose it. **Refuted alternative:** Hold only sections that list at least one issue.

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
- G27 — named test passed at the head
- G28 — named test passed at the head
- G29 — named test passed at the head
- G30 — named test passed at the head
- G31 — named test passed at the head

## Waived Stories

none

## Deferred Scope

none
