---
feature: "Feature Graph"
feature_issue: "#443"
feature_path: docs/features/feature-graph
epic: "See how features and concepts connect on a Features page"
slug: features-graph-page
created: 2027-01-01
type: enhancement
complexity: M
complexity_drivers: [the first time Raiden reads repository files and so a new GitHub permission, a new kind of kept record built from files and issues together, an interactive graph that is new to Raiden's pages]
concepts: ["raiden-sidebar", "github-sign-in", "raiden-github-writes", "roadmap-timeline", "github-client", "grooming-sync", "raiden-app-shell", "raiden-records"]
link: "#444"
record: "#454"
record_state: closed
---

# Epic: See how features and concepts connect on a Features page

## Description

Raiden gets a Features page, opened from a new Features item in the sidebar. The page shows a graph of one repository. Its nodes are the repository's features, which are issues labelled `feature`, and its concepts, which are the pages in `.nexus/concepts/`. A feature is linked to a concept when an epic of that feature changed or used that concept. Two concepts are linked when one page lists the other. Epics are not nodes. They are the evidence behind a link, and the page lists them when a person selects one.

Today this knowledge is spread over issues and concept pages. A lead who wants to know which features depend on a concept, or which epics shaped it, opens the files and issues one by one. The graph answers that in one place.

Raiden builds the graph and keeps it for each repository, so most openings do not rebuild it. It builds a new one when a distill pull request has merged since. The page names the commit its graph comes from. Raiden cannot read repository files today, so this epic adds one read-only permission to the team's main GitHub App. It adds no write to GitHub.

The design is a working prototype the lead has seen: `~/raiden-concept-graph/index.html`, with its readable source in `template.html` and its data rules in `build.py` beside it. Those paths are on the lead's machine.

The product context's scope covers sprint goals and timelines. This page is a new kind of view beside them, for the same Nexus teams.

## Success Metrics

- For `sameera/raiden`, the page's features, concepts and links equal what the rules in the graph-building story give for the same commit and the same issues.
- After a distill pull request merges, the next opening of the page ends on a graph whose commit contains that merge.
- Opening the page twice with no distill merge in between builds the graph at most once.

## Personas

Per `docs/product/context.md`.

## Smallest Usable Version

Raiden can read a repository's files once the team allows it; Raiden builds the graph once and keeps it for the repository; The sidebar opens a Features page with the graph; The page names the commit its graph comes from; A merged distill pull request brings a new graph; Selecting an item or a link shows the epics behind it

## User Stories

### Story #445: Raiden can read a repository's files once the team allows it

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** to give Raiden read-only access to my repositories' files and be told when it is missing, **so that** the Features page can read concept pages and never fails without a reason.

#### Acceptance Criteria

- [ ] AC1: **Given** a repository whose files Raiden may not read, **when** a person asks Raiden for its graph and Raiden needs that access to build or check it, **then** Raiden answers that file access is missing, and that answer differs from every other failure
- [ ] AC2: **Given** a deployment set up before this change, **when** the lead follows the setup guide, **then** the guide names the one new permission, read-only, and the approval and sign-in steps that follow it
- [ ] AC3: **Given** the new permission is not approved yet, **when** a person uses any other Raiden page, **then** that page works as it did before
- [ ] AC4: **Given** the change has shipped, **when** a lead reads the setup guide, the product context and the project standards, **then** all three list read-only access to repository files and still list exactly five writes to GitHub

[Posted on behalf of sameera]

### Story #446: Raiden builds the graph once and keeps it for the repository

- **story_type:** system
- **size:** M

**As an** engineering lead, **I want** Raiden to build a repository's graph once and keep it, **so that** the page opens without reading every issue and concept page again.

#### Acceptance Criteria

- [ ] AC1: **Given** the same commit and the same issues of `sameera/raiden`, **when** Raiden builds the graph, **then** its features, concepts, links and the epics behind each link equal what the rules in the notes give, with zero differences
- [ ] AC2: **Given** a repository with no kept graph, **when** a person asks Raiden for it, **then** Raiden builds the graph, keeps it and returns it
- [ ] AC3: **Given** a kept graph and no distill pull request merged since, **when** any person who can read the repository asks Raiden for its graph, **then** Raiden returns the kept graph and builds zero new ones
- [ ] AC4: **Given** a person who cannot read a repository in GitHub, **when** they ask Raiden for its graph, **then** Raiden refuses and returns none of the graph's content

#### Notes

The rules, as the prototype applies them:

- A feature is an issue labelled `feature`. A concept is a page directly in `.nexus/concepts/`. An epic is an issue labelled `epic`, open or closed.
- An epic belongs to the feature its `feature_issue` names. Without one, or when it names an issue that is not a feature, Raiden collects every `#<number>` in the epic's body that is a feature's issue number. If that gives exactly one feature, the epic belongs to it. Otherwise the epic is left out.
- An epic links its feature to each concept in its `concepts:` list, and to each concept with a decision log heading that carries the epic's `#<number>` between its date and its title. A listed concept with no page is ignored.
- Two concepts are linked when either page lists the other in `touches`.

The prototype's data for `sameera/raiden` is about 335 KB today: 16 features, 98 concepts, 577 links and 61 epics. It grows with every epic.

[Posted on behalf of sameera]

### Story #447: The sidebar opens a Features page with the graph

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** a Features item in the sidebar that opens the graph, **so that** I see how the product's features and concepts connect without leaving Raiden.

#### Acceptance Criteria

- [ ] AC1: **Given** a signed-in person with a repository chosen, **when** they select Features in the sidebar, **then** the Features page shows that repository's graph and Features is the one item marked as current
- [ ] AC2: **Given** a graph on the page, **when** the person looks at it, **then** features and concepts have different shapes and colors, a node with more links is bigger, a feature link with more epics is thicker, and a legend explains all four
- [ ] AC3: **Given** a graph on the page, **when** the person drags the background, scrolls, drags a node or chooses Fit to view, **then** the graph pans, zooms, moves that node or fits the window
- [ ] AC4: **Given** there is no graph to show yet, **when** the page is open, **then** it says whether the graph is being built, could not be loaded, or needs file access or pull request access that an organization owner must approve before the person signs in again, and a failed load offers Try again
- [ ] AC5: **Given** a repository with no feature issues and no concept pages, **when** the person opens Features, **then** the page says that there is nothing to show yet

[Posted on behalf of sameera]

### Story #448: The page names the commit its graph comes from

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the page to name the commit its graph was built at, **so that** I know how current it is.

#### Acceptance Criteria

- [ ] AC1: **Given** a graph on the page, **when** the person looks at the page, **then** it shows the short id of the commit the graph was built at
- [ ] AC2: **Given** the commit id on the page, **when** the person selects it, **then** that commit opens on GitHub
- [ ] AC3: **Given** a graph on the page, **when** the person looks at the commit, **then** the date and time the graph was built show beside it, because titles and states of issues come from that time and not from the commit

[Posted on behalf of sameera]

### Story #449: A merged distill pull request brings a new graph

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** the graph rebuilt after a distill pull request merges, **so that** it follows the concept pages without anyone refreshing it.

#### Acceptance Criteria

- [ ] AC1: **Given** a distill pull request merged after the kept graph's commit, **when** a person opens Features, **then** Raiden builds a new graph and the page shows it with a commit that contains that merge
- [ ] AC2: **Given** only other pull requests merged since the kept graph's commit, **when** a person opens Features, **then** the kept graph and its commit stay
- [ ] AC3: **Given** a new graph is being built, **when** the person is on the page, **then** the earlier graph shows with its own commit and the page says a newer one is being built
- [ ] AC4: **Given** building the new graph fails, **when** the person is on the page, **then** the earlier graph stays with its own commit, the page says the newer one could not be built, and the next opening tries again

[Posted on behalf of sameera]

### Story #450: Selecting an item or a link shows the epics behind it

- **story_type:** user
- **size:** M

**As an** engineering lead, **I want** to select a feature, a concept or a link and read the epics behind it, **so that** I can see why two things are connected.

#### Acceptance Criteria

- [ ] AC1: **Given** nothing is selected, **when** the person looks at the details panel, **then** it lists every feature and every concept, most linked first, and choosing one selects it in the graph
- [ ] AC2: **Given** a graph on the page, **when** the person selects a feature or a concept, **then** everything linked to it stays bright, the rest dims, and the panel shows its summary, its linked items and its epics with open ones first
- [ ] AC3: **Given** a selected concept, **when** the person reads the panel, **then** it also shows the concept's other names, the concepts it is linked to and its decision history, newest first
- [ ] AC4: **Given** a graph on the page, **when** the person selects a link, **then** the panel names both ends and lists the epics behind it, or says which concept page lists the other
- [ ] AC5: **Given** an issue or a concept page named in the panel, **when** the person follows its link, **then** it opens on GitHub

[Posted on behalf of sameera]

### Story #451: Search and filters narrow the graph

- **story_type:** user
- **size:** S

**As an** engineering lead, **I want** to search the graph and hide parts of it, **so that** I can find one concept among a hundred.

#### Acceptance Criteria

- [ ] AC1: **Given** a graph on the page, **when** the person types in the search field, **then** the panel lists every feature and concept whose name or other name contains the text
- [ ] AC2: **Given** a selected item, **when** the person chooses one or two steps around the selection, **then** only the items within that many links show
- [ ] AC3: **Given** a graph on the page, **when** the person turns concept links off or raises the minimum number of epics for a feature link, **then** the links that no longer qualify disappear

[Posted on behalf of sameera]

## Assumptions

- Features sits in the sidebar's Planning group, below Timeline, and the page uses Raiden's own light and dark colors, so the prototype's Switch theme button is left out
- A distill pull request is one merged into the default branch from a branch whose name starts with `distill/`, and Raiden looks for new ones when a person opens the page, not in the background
- Anyone who can read the repository in GitHub may see its graph, and everyone who opens that repository gets the same kept graph
- An epic that names no feature counts for the single feature its body refers to by issue number, and is left out when there is none or more than one, as in the prototype
- Concept pages are read from the repository's default branch, from `.nexus/concepts/`

## Out of Scope

- A graph for All Projects, where Features shows the prompt to pick one repository, as most other pages do
- Editing a feature, a concept or a link from the page, and any new write to GitHub
- Showing an issue change, such as a new or closed epic, before the next distill merge, and a button that rebuilds the graph on demand. The graph stays as built, and the page shows when that was
- Graphs of earlier commits, or a comparison of two commits
- Building a graph for a repository that does not use Nexus

## Open Questions

[Posted on behalf of sameera]

## Implementation Sequence

| Issue | blocked_by |
|---|---|
| #445 | none |
| #446 | #445 |
| #447 | #446 |
| #448 | #447 |
| #449 | #448 |
| #450 | #447 |
| #451 | #450 |
