---
title: Repository Context
aliases: [current repository, repo context, pick prompt]
touches: [raiden-app-shell, raiden-page-host, raiden-web-view, grooming-github-links, web-repository-picker, repository-menu, live-backlog, all-projects-view, picker-excluded-projects, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# Repository Context

Every Raiden page reads the repository it works on from one shared place. No parent passes it down. Each host fills that place, and every component on screen shows the new repository when it changes.

## How It Works

The shared place holds an owner, a name and the github.com address, or "none". Any component reads it directly, in either host and at any depth. The pages do not know which host they run in.

In the Raiden tab, the framed web view fills it from the repository in its address, which the extension writes from the github.com page being viewed. The extension writes the repository when the Raiden tab opens. It writes it again whenever GitHub's in-page navigation moves to a different repository while the tab is showing. The extension never sets "none".

The web view starts at "none" and fills it from the person's pick or from the remembered repository, or with the All Projects choice. Every reader of the current repository reads that choice as "none". Only the shell, the breadcrumb and the menu see it. A part of a page can set its own repository for everything inside it.

The shell checks for "none" once, above every page. While the repository is "none", the main area shows a prompt in place of the selected page, except All Projects on Grooming and on Active Sprint. In Settings, the prompt sits below the project list. The prompt asks the person to pick a repository, or to sign in first when signed out. The sidebar and banner stay.

A host that sets a fixed repository address at mount, such as a test, needs no shared holder of its own.

## Key Invariants

1. A component at any depth reads the current repository's owner and name without a parent passing them.
2. When the repository changes, every component on screen that reads it shows the new one without a page reload.
3. ~~While the repository is "none", no page renders.~~ While the repository is "none", no page renders except All Projects on Grooming and on Active Sprint, and the project list in the web view's Settings.
4. In the Raiden tab, the repository always equals the repository of the github.com page being viewed.
5. The extension shows no repository breadcrumb or menu and never reads or writes the remembered repository or the kept list.

## Integration Points

- [raiden-app-shell](raiden-app-shell.md) — the shell provides the shared place and shows the pick prompt while it is "none".
- [raiden-page-host](raiden-page-host.md) — the extension host writes the github.com page's repository into the frame's address, and again after in-page navigation.
- [raiden-web-view](raiden-web-view.md) — the web view fills it from the repository menu and the remembered repository.
- [grooming-github-links](grooming-github-links.md) — the Grooming links read the repository from it when they render.
- [web-repository-picker](web-repository-picker.md) — the picker writes it when the person picks, and clears it when the list shows the repository is gone.
- [repository-menu](repository-menu.md) — a pick from the menu sets it, and the menu marks it as the selected repository.
- [live-backlog](live-backlog.md) — the live backlog starts a new load when the current repository changes, and drops an answer for the previous one.
- [all-projects-view](all-projects-view.md) — the holder keeps the All Projects choice, and each origin group sets its lead repository as current inside it.
- [picker-excluded-projects](picker-excluded-projects.md) — Settings shows the project list while the repository is "none", and excluding the current repository does not change it.
- [all-projects-active-sprint](all-projects-active-sprint.md) — each section sets its reading repository as the current one for everything inside it.

## Decision Log

### 2026-11-22 — #50 — One shared, changeable repository replaces the address passed down
Both hosts need the same answer, and the web view's answer changes during a visit. A shared value that any component reads meets "no parent passing" and "without a page reload" directly. It also removes a chain of passed-down values that ran four levels deep in Grooming. The shell handles "none" once above every page, so no page can forget it and later pages get it free. The extension rewrites the value whenever the viewed page's repository differs, because GitHub's in-page navigation can keep the host alive across a repository change. Refuted alternative: keep the address as a mount option and remount the shell on each pick. It needs no new holder, but a remount drops the open page, the sidebar state and drag state, and it keeps the passed-down chain. A second refuted alternative: let each page render with "none" and show its own empty state. It allows page-specific hints, but every page would carry the same branch, and a page that forgot it would show broken data.

### 2026-11-24 — #66 — The breadcrumb reads the shared repository, and the extension shows no control
The breadcrumb reads the shared repository directly and not the kept list. A current repository that a stale kept list lacks still shows, and the breadcrumb shows "Pick a repository" while the place is "none". The extension shows no breadcrumb or menu and stores nothing for this, as before. Refuted alternative: none. The same entry records the reciprocal link from repository-menu: the menu marks the shared repository as selected, and a pick from the menu writes it here.

### 2026-11-26 — #73 — Reciprocal link from live-backlog
The live-backlog page names this page as a neighbour, so this page names it back.

### 2026-12-05 — #169 — In the Raiden tab the framed web view fills the shared repository
The extension no longer mounts the shell, so it no longer fills the shared repository directly. It writes the github.com page's repository into the framed web view's address, and the framed web view fills the shared repository from it. Invariant 4 still holds through that path. Refuted alternative: none.

### 2026-12-19 — #337 — All Projects is a third value of the one shared holder
The shared holder can now hold a repository, "none" or the All Projects choice, and every existing reader of the current repository reads "none" for All Projects. With one holder the selection cannot disagree with itself, and every page that reads the current repository already handles "none" safely. Each All Projects origin group sets its own current repository inside it, so links and the issue sheet behave as on that repository's page; the rule that no parent passes the repository down still holds. The new neighbour all-projects-view is recorded in this entry. Refuted alternative: keep the holder unchanged and hold an All Projects flag in the shell beside it, which touches no shared shape, but two holders can disagree after a pick, a remembered-value read or a list refresh.

### 2026-12-24 — #351 — Settings shows its project list while no repository is current
Invariant 3 allowed only All Projects on Grooming while the repository is "none". It now also allows the project list in the web view's Settings, so the person can always choose what the picker shows. The lead accepted this change of the invariant. What the prompt asks for is unchanged and stays under How It Works. The new neighbour picker-excluded-projects is recorded in this entry. Refuted alternative: none.

### 2027-01-02 — #458 — Active Sprint also renders with no current repository
Active Sprint now shows every project under All Projects, so it joins Grooming as a page that renders while the repository is "none". This ends the #389 promise that Active Sprint asks for a repository while All Projects is chosen. Every reader of the current repository still reads "none", and each project's section sets its own. How It Works no longer repeats that the extension shows no breadcrumb or menu and stores nothing, because invariant 5 says it. The new neighbour all-projects-active-sprint is recorded in this entry. Refuted alternative: none.
