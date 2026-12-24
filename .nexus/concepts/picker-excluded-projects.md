---
title: Projects Left Out of the Picker
aliases: [excluded projects, projects in the picker, project picker filter, hidden projects, more projects are available]
touches: [web-repository-picker, repository-menu, repository-context, web-view-sign-out, raiden-app-shell, all-projects-load]
last_updated_by: "#351"
status: active
verification: verified
---

# Projects Left Out of the Picker

In the web view's Settings, a person unticks the projects they do not want in the repository menu. The menu stops listing them and says that more projects can be enabled in Settings. A project here is a repository, not a GitHub Projects board.

## How It Works

Outside a frame, Settings starts with a list named "Projects in the picker". It holds every repository the person can reach, each with a tick box. Every box starts ticked. Unticking one leaves that repository out of the menu and its search at once, and ticking it brings it back.

The list shows for any signed-in person, also while no repository or All Projects is picked. The sections that need a repository, or the pick prompt, come below it.

The web view stores the excluded repositories by owner and name in this browser, with the person's login. A repository the person gains access to later is not in the stored value, so the menu lists it. A value with another login counts as nothing excluded. Until the stored value is read, the menu lists no repository and Settings shows no boxes.

While at least one reachable repository is excluded, a note below the menu's list says "More projects are available. Enable them in Settings." The note stays when the typed text matches nothing and when every repository is excluded.

## Key Invariants

1. Nothing is excluded until the person unticks a project.
2. Settings lists every reachable repository, including the excluded ones.
3. Excluding the open repository does not close it. It stays current until the person picks another.
4. All Projects stays in the menu, and its view still covers excluded repositories.
5. One person's choice never applies to another person in the same browser.
6. The note shows only while a repository the person can still reach is excluded.

## Integration Points

- [web-repository-picker](web-repository-picker.md) — the picker supplies the reachable list, and the exclusions decide which of its repositories the menu lists.
- [repository-menu](repository-menu.md) — the menu receives the list without the excluded repositories and shows the note below it.
- [repository-context](repository-context.md) — the project list shows while the repository is "none", and an exclusion never changes the current repository.
- [web-view-sign-out](web-view-sign-out.md) — sign out removes the stored exclusions with the picker's other stored values.
- [raiden-app-shell](raiden-app-shell.md) — the shell reads the exclusions, and draws the project list in Settings when the host sets the banner option.
- [all-projects-load](all-projects-load.md) — All Projects receives the full reachable list, with the excluded repositories still in it.

## Decision Log

### 2026-12-24 — #351 — Store the excluded projects, not the shown ones
A person with many repositories works on a few of them, and had to search or scroll past the rest on every switch. The stored value names the repositories the person left out, so a repository they gain access to later shows in the menu without any write. The menu says when projects are left out, so a missing project is not mistaken for lost access. Refuted alternative: store the ticked projects.
