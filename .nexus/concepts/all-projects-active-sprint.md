---
title: All Projects Active Sprint
aliases: [all projects active sprint, every project's sprint, cross-project sprint, project section, reading repository, explained section]
touches: [all-projects-load, all-projects-view, active-sprint-page, active-sprint-groups, active-sprint-updates, daily-update-access, repository-context, raiden-app-shell, grooming-issue-sheet]
last_updated_by: "#472"
status: active
verification: verified
---

# All Projects Active Sprint

In the web view, Active Sprint shows one section for each project while All Projects is chosen. A section holds what the project's own Active Sprint page shows: carried-over issues, then the current sprint, badges and updates. The page only reads and keeps nothing.

## How It Works

For each repository that all-projects-load finds, the page runs the sync and asks whether the person may read updates. A project is read through its reading repository: the first, in owner/name order, whose updates the person may read.

A repository that GitHub refuses, or that has no sprint, is dropped without mention. If the sync failed and the person is not a member, it gets a section with only its name and the explanation. Any other failed repository is named in one note.

A project whose repositories all answer "not a member" shows its name and the explanation. If its title cannot be read, each repository gets its own instead.

At most four repositories load at once, then four projects. All sections then show together in name order. Updates and pull requests follow, for at most four sections at once.

The page's Try again reloads only failed repositories. A section's repeats only its updates or pull requests.

Links and the issue sheet use the section's reading repository and sprint data, read-only.

## Key Invariants

1. The page covers the projects that All Projects on Grooming covers. It adds only explained sections for single repositories.
2. A section matches its reading repository's own page, loaded at the same moment: issues, epics, order, badges and updates.
3. An issue shows once in a section. An issue that two projects list shows in both.
4. No issue or sprint of a project shows until Raiden has answered that the person may read updates on the reading repository. A refusal by GitHub comes first, then a yes from another repository of the project, then a failed question, then "not a member". On Try again, a failed question does not replace an explanation.
5. Nothing on the page names a repository that GitHub refused, or says that a project has such repositories.
6. The page's Try again never removes, reloads or changes a section that has a reading repository, even one with no issues.
7. After the person changes or leaves the page, no further read starts and no late answer shows.

## Integration Points

- [all-projects-load](all-projects-load.md) — this page finds, groups, names and orders projects by that load's rules, and shows the same count and failure note.
- [all-projects-view](all-projects-view.md) — both pages cover the same projects, but can read a shared project through different repositories.
- [active-sprint-page](active-sprint-page.md) — each section uses that page's reads, list and messages.
- [active-sprint-groups](active-sprint-groups.md) — each section groups and badges its issues by those rules, and its pull request read waits for the section's turn.
- [active-sprint-updates](active-sprint-updates.md) — each section shows updates by those rules, and its updates read waits for the section's turn.
- [daily-update-access](daily-update-access.md) — the page asks the access question for every repository, and the answers pick the reading repository.
- [repository-context](repository-context.md) — each section sets its reading repository as the current one for everything inside it.
- [raiden-app-shell](raiden-app-shell.md) — the shell shows this page when Active Sprint is open and All Projects is chosen.
- [grooming-issue-sheet](grooming-issue-sheet.md) — an issue opens the sheet with its section's repository and sprint, kept for related issues and on Back.

## Decision Log

### 2027-01-02 — #458 — One section for each project, built from the single-repository page's parts
A lead with several projects had to open them one at a time to learn what moved. Each section uses the single-repository page's reads, list and messages, so it matches that page without a second copy of the rules. Grooming's loaded issues cannot serve, because they hold open issues only. Refuted alternative: show the whole existing page once for each repository. A shared project would show once for each repository, nothing would limit how many load at once, and the sections would overwrite each other's sprint data for the issue sheet.

- **Shared load:** both All Projects pages find, group, name and order projects by one set of rules, so they cover the same projects. They share the rules, not the loaded data. A fault in those rules breaks both pages. Refuted alternative: a separate load, where one copy of the rules could change without the other.
- **Reading repository:** the person can already open that repository's page and see the whole project's sprint there, so the section shows nothing new to them. Saved assignments, row orders and sprints made in Raiden are kept for each repository, so the two All Projects pages can differ on a shared project. Refuted alternative: always use Grooming's lead repository. A person who may read the project through another repository would then see only the explanation.
- **Explained sections:** not being a member is the real reason the person sees no sprint, whatever the sync says. Raiden cannot tell a lasting sync failure from a passing one. Two public repositories whose shared project could not be read therefore get two sections. After a passing fault, such a section can show beside its project's section until the page opens again. Refuted alternative: name the repository in the failure note, as Grooming does. When the failure lasts, Try again would fail every time.
- **Failed question:** on the first load, when no answer allows the read and one question failed, the project's repositories are named as failed. The page does not say that the person is not a member. On Try again, an explanation already shown stays until a repository the person may read loads, and only the repository whose question failed is named.
- **Showing together:** sections do not move while the lead reads. The first one waits for the slowest project, and the count can reach its total while issues are still being read. Refuted alternative: show each section when it is ready, which pushes other sections down and makes a slow project look like a missing one.
- **Leaving:** every request of the project load is stopped at one point once the page is left, which covers reads started deep inside the list read. A section's waiting reads of updates and pull requests check for themselves. Refuted alternative: check only between repositories and projects.
- **Turns:** the limit of four counts sections, not requests. A section's updates and pull requests share one turn, and its Try again waits for a turn too, or a fifth section could read at once. Refuted alternative: wait for each group of four to finish.
- **Try again:** a retry should only add to the page. The page remembers which repositories synced and what they answered, so a recovered repository joins its project without reading the others again. A project that loads on Try again can move the sections below it. Refuted alternative: Grooming's retry, which reads a shared project again and loses it from the page if that read fails.
- **Issue sheet:** an issue that two projects list can show a different sprint, depending on the section it was opened from.
- **Still to check:** the load needs more GitHub requests than Grooming. A person measures a load of ten repositories after the build. Above about ten seconds, the lead decides whether sections should show as they arrive.

### 2027-01-02 — #472 — Each section starts with its carried-over issues
A lead with several projects can now see which projects have late work. A section shows its carried-over issues first, in the same order and under the same epics as the project's own page. A project with none shows no carry-over heading. Both pages draw the same list, so they cannot arrange it differently.

- **Heading levels:** "Carried over" sits one level below the project's name, and its epics one level below that, so the heading outline matches the nesting on the page. Refuted alternative: keep the single-repository levels, which puts "Carried over" level with the project's name.
