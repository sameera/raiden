---
feature: "Active Sprint"
feature_issue: "#355"
feature_path: docs/features/active-sprint
epic: "Active Sprint shows every project's sprint under All Projects"
slug: all-projects-active-sprint
created: 2027-01-02
type: enhancement
complexity: M
complexity_drivers: ["the page reads many projects at once, each with its own current sprint", "the members-only rule for updates applies to each project separately", "one project can fail while the others show"]
concepts: ["all-projects-view", "active-sprint-page", "repository-context", "raiden-app-shell", "all-projects-load", "active-sprint-groups", "daily-update-access"]
link: "#458"
record: "#464"
record_state: closed
---

# Epic: Active Sprint shows every project's sprint under All Projects

## Description

The web view's repository selector has an All Projects option. Grooming supports it. The Active Sprint page does not: while All Projects is chosen, it asks the lead to pick one repository. A lead with several projects must open them one at a time to learn what moved.

This epic makes the Active Sprint page work with All Projects. The page shows one section for each project. A section holds what that project's own Active Sprint page shows: the current sprint's issues and the carried-over ones, under their epics, with status badges and the latest updates.

A project here means what it means in All Projects on Grooming: the GitHub project that supplies a repository's backlog, or the repository itself when no project does. Projects keep their own sprints, so sections can show different sprint names and dates. The page only reads, as Active Sprint does today.

## Success Metrics

- A lead sees what moved in every project that All Projects covers without changing the selected repository.
- Each project's section shows the same issues, badges and updates as that project's own Active Sprint page loaded at the same moment.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

See every project's current sprint on one page; Read status and updates in every project's section; Keep the other projects when one cannot load; Open an issue from its project's section

## User Stories

### Story #459: See every project's current sprint on one page

**As an** engineering lead, **I want** the Active Sprint page to show every project's sprint while All Projects is chosen, **so that** I can follow all my sprints without switching repositories.

## Acceptance Criteria

- [ ] AC1: **Given** All Projects is chosen, **when** the lead opens Active Sprint, **then** the page shows one section for each project that All Projects on Grooming includes, in name order, each headed by the project's name and, when the section shows a current sprint, that sprint's name and dates. It can add sections for public repositories where the lead is not a member and whose project Raiden could not read, each headed by the repository's name
- [ ] AC2: **Given** a project's section, **when** the lead compares it with that project's own Active Sprint page loaded at the same moment, **then** both list the same current and carried-over issues, under the same epics and in the same order within each epic
- [ ] AC3: **Given** two repositories that share one GitHub project that Raiden could read, **when** the page loads, **then** they show as one section and each issue is listed once in it
- [ ] AC4: **Given** a project with no current sprint, **when** the page loads, **then** its section says so, names the next sprint if one is planned, and still lists its carried-over issues
- [ ] AC5: **Given** a project where the lead is not a member of any of the repositories that the page found for it, **when** the page loads, **then** its section shows the project's name, or the repository's name when Raiden could not read its project, the same explanation as the single-repository Active Sprint page, and no issue or sprint of that project

## Notes

Several repositories can share one GitHub project. The section is read through the first of them, in owner and name order, that loaded and whose updates the lead may read. That repository's Active Sprint page is the project's own page wherever this epic compares a section with it. All Projects on Grooming can read the same project through another repository, so the row order and any sprints made in Raiden can differ there.

### Story #460: Read status and updates in every project's section

**As an** engineering lead, **I want** each project's issues to show their status and latest updates, **so that** I can see what moved and what is blocked in every project.

## Acceptance Criteria

- [ ] AC1: **Given** a project's section, **when** its updates and pull requests have loaded, **then** each issue and epic shows the same status badge, update words, blocked mark and late-update message as on that project's own Active Sprint page
- [ ] AC2: **Given** one project's updates or pull requests cannot be read, **when** the page shows, **then** that section keeps its issues, says what is missing and offers Try again for that section alone
- [ ] AC3: **Given** a project has public repositories that the lead can open but whose updates they may not read because they are not a member, **when** that section shows, **then** it names those repositories and still shows the other updates

### Story #461: Keep the other projects when one cannot load

**As an** engineering lead, **I want** the page to show the projects that loaded and name the ones that did not, **so that** one failure does not hide every sprint.

## Acceptance Criteria

- [ ] AC1: **Given** the projects are loading, **when** the lead waits, **then** the page shows how many repositories have loaded out of the total
- [ ] AC2: **Given** a repository fails to load for any reason but refused access, and has no section of its own that explains that the lead is not a member, **when** the others have loaded, **then** the page shows the other projects, names the repositories that failed and offers a Try again that reloads only those
- [ ] AC3: **Given** GitHub refuses the lead access to a repository, **when** the page loads, **then** nothing on the page names that repository
- [ ] AC4: **Given** no repository the lead can reach has sprints in Raiden, **when** the page loads, **then** it says so and says how to get one included, as All Projects on Grooming does

### Story #462: Open an issue from its project's section

**As an** engineering lead, **I want** an issue to open as it does on its project's own page, **so that** I can read its details without leaving All Projects.

## Acceptance Criteria

- [ ] AC1: **Given** an issue in any section, **when** the lead clicks it, **then** the issue sheet opens over the page with the issue's own sprint named, current or ended, and no control to change the sprint
- [ ] AC2: **Given** an issue in any section, **when** the lead uses Ctrl+Click, **then** the issue opens on GitHub in its own repository
- [ ] AC3: **Given** the sheet is open on an issue from one project, **when** the lead follows a related issue and goes back, **then** the sheet still shows the first issue's sprint, and its references read as on that project's own page

### Story #463: Stay on Active Sprint when picking All Projects

**As an** engineering lead, **I want** Active Sprint to stay open when I pick All Projects, **so that** I do not have to go back to it from Grooming.

## Acceptance Criteria

- [ ] AC1: **Given** Active Sprint is open for one repository, **when** the lead picks All Projects, **then** Active Sprint stays open and shows every project
- [ ] AC2: **Given** All Projects was the lead's last choice, **when** they open or reload the web view, **then** Active Sprint opens for All Projects
- [ ] AC3: **Given** Roadmap or Features is open, **when** the lead picks All Projects, **then** Grooming opens, as it does today

## Notes

This changes the decision in #346 that picking All Projects always opens Grooming.

## Assumptions

- The page covers the same projects as All Projects on Grooming, including repositories hidden from the selector in Settings. It can add sections for public repositories where the lead is not a member and whose project Raiden could not read, each headed by the repository's name.
- Current sprint, carried over, and the order of issues and epics mean what they mean on the single-repository page.
- An issue that two projects list appears once in each project's section.
- The page reads its data when it opens and does not update live.

## Out of Scope

- All Projects in the Chrome extension, whose repository comes from the GitHub page.
- Changing an issue, its sprint or an update from this page.
- Sorting and filtering the Active Sprint page, which #387 holds.
- All Projects on Roadmap and Features.
- Support for people who can reach more than 2000 repositories, which #348 holds.

## Open Questions

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #459 | none |
| #460 | #459 |
| #461 | #459 |
| #462 | #459 |
| #463 | #459 |
