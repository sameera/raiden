---
title: Raiden Page Host
aliases: [raiden tab, raiden address, raiden host]
touches: [raiden-app-shell, raiden-web-view, grooming-github-links, github-sign-in, github-client, repository-context, raiden-host-theme, owner-web-view-frame, raiden-tab-storage]
last_updated_by: "#171"
status: active
verification: verified
---

# Raiden Page Host

The Raiden tab on a repository page opens the Raiden page in place of GitHub's content. The host decides when the Raiden page shows, where it sits, which colors it uses and what reaches the Raiden page. What it may store has its own page. The host holds no page logic of its own.

## How It Works

The Raiden tab and its More-menu entry point at the repository main page with a Raiden marker in the address. At that address, GitHub's content below the tab bar is hidden. The Raiden host is placed next to that content, not inside it, so a GitHub re-render of its content does not remove the host. The Raiden tab is marked as the current tab. The host reads the repository's web address from GitHub's Code tab link, with no network request, and, on github.com, writes the repository and the resolved theme into the address of an extension page that frames the owner's web view. It rewrites them whenever a sync finds a different repository or theme while the Raiden tab is showing, because GitHub's in-page navigation can keep the host alive across a repository change. The web view fills the context from its own menu instead, or, in framed mode, from the repository in its address fragment.

At any other address, the host is removed, GitHub's content is shown again, and the previous current tab is restored.

Each host's colors have their own page.

The extension page loads only when the Raiden address opens, so every other github.com page runs the same small script as before.

## Key Invariants

1. On github.com, the Raiden page shows only at the Raiden address, and GitHub's content shows at every other address. The web view shows the Raiden page at its own address.
2. The host sits next to GitHub's content, never inside it.
3. ~~On github.com, the host's colors always match GitHub's resolved color mode. In the web view, they match the system color preference.~~ Moved to raiden-host-theme.
4. ~~Raiden preferences are never written to github.com's own storage.~~ Replaced on raiden-tab-storage.
5. The host logic does not depend on the extension, so a later web host can reuse it.

## Integration Points

- [raiden-app-shell](raiden-app-shell.md) — on github.com the host no longer mounts the shell. The framed web view mounts it.
- [raiden-web-view](raiden-web-view.md) — the web view is a second host beside this one, with its own theme and preference store.
- [grooming-github-links](grooming-github-links.md) — the Grooming links are built from the repository address this host reads from GitHub's page.
- [github-sign-in](github-sign-in.md) — the Raiden tab signs in inside the framed web view by popup.
- [github-client](github-client.md) — on github.com the framed web view runs the client. The extension forwards no requests.
- [repository-context](repository-context.md) — the repository the host writes into the frame's address is what the framed web view puts in the shared repository.
- [raiden-host-theme](raiden-host-theme.md) — the host-theme page states which colors this host sets.
- [owner-web-view-frame](owner-web-view-frame.md) — on the Raiden address the host places the frame page and writes only the repository and the theme into its address.
- [raiden-tab-storage](raiden-tab-storage.md) — the storage page states what this host's content script may keep and read.

## Decision Log

### 2026-11-21 — #3 — Raiden page replaces the repository main page content
The Raiden page lives on the repository main page and replaces its content below the tab bar. The old target path has no GitHub page, so the repository header and tab bar would not exist there. The host sits next to GitHub's content so it survives a re-render of that content. Colors follow GitHub's resolved color mode, and the system preference when the mode is "auto", because that case is the one most often missed. Host logic sits behind a small runtime interface in a shared library, so a later web host and the jsdom tests reuse it. Preferences live in the extension's own storage, one choice for every repository, so GitHub's scripts cannot read or clear them. Refuted alternative: keep the old path and draw the whole frame, header included, over GitHub's "page not found" page. Raiden would then keep copies of the header and tab bar, and those copies would drift from GitHub's own.

### 2026-11-22 — #30 — Four statements narrow to github.com, and the web view is a second host
The web view is a second thin host that mounts the same shell, so the host contract no longer holds for every host. The Raiden address, GitHub's color mode and the extension's storage are now facts about github.com only. The web view has no GitHub color mode, so it follows the system preference, and it keeps preferences in its own address's storage. Refuted alternative: an in-app light, dark or auto choice for the web view, which no story asked for and which would add a color setting the tab ignores.

### 2026-11-22 — #12 — The host gives the shell the repository address
The epic's assumptions put both GitHub links in the current repository. The host already reads the repository from GitHub's Code tab to build the Raiden address, so it needs no network call. Taking the origin from the page also points links at the right server if the extension ever runs on another GitHub. Refuted alternative: the app reads the repository from the browser's current address. It needs no new start-up input, but it ties the host-free library to github.com's address layout. The new grooming-github-links page names this page as a neighbour, so this page names it back.

### 2026-11-22 — #39 — Reciprocal link from github-sign-in and github-client
The extension host's worker owns the sign-in record and runs the client. Recorded for the two new pages.

### 2026-11-22 — #50 — The host rewrites the repository whenever the page's repository differs
The host used to keep the address it mounted with and never compare it. The Raiden tab must always show the viewed page's repository, and in-page navigation can change that while the host stays. One comparison on each sync makes the guarantee hold in every case. Refuted alternative: none.

### 2026-11-24 — #66 — The web view's context comes from its menu, not a drop-down
The web view has no github.com page to read, so its repository comes from its own repository menu. This entry changes only the wording of that source, because the drop-down it named is gone. Refuted alternative: none.

### 2026-11-28 — #82 — The grooming-plan edge goes with the sample page
The Show issues choice is no longer read or stored, and the grooming-plan page is retired, so its edge is dropped. The shell still opens on Grooming, as the raiden-app-shell page states. Refuted alternative: none.

### 2026-12-05 — #168 — The framed web view's repository comes from its fragment; colors split to raiden-host-theme
Inside the Raiden tab, the framed web view cannot read GitHub's page, so its repository reaches it in its address fragment. The framed web view also takes its theme from the fragment, and that change pushed this page past the word cap. The colors of each host and invariant 3 moved to raiden-host-theme, where invariant 3 gains the framed case. A task about colors loads that page, and a task about placement, address and storage loads this one. Refuted alternative: pass the repository and theme by message after load. A reload of the frame would lose any value that arrived by message.

### 2026-12-05 — #169 — The host frames an extension page and keeps no storage
On the Raiden address the host now places an extension page and gives it only the repository and the resolved theme in its address. It no longer mounts the shell, and its content script no longer touches extension storage. Only an owner can be forged from github.com, so a web view address never crosses into the github.com tab. Rewriting only the fragment on navigation or a color change keeps the web view from reloading. The sentence that a reload always opens Grooming is dropped, because this host no longer shows the shell's pages. The new storage rule pushed this page past the word cap, so the storage rule and its invariant moved to the new raiden-tab-storage page. A task about placement and the address loads this page, and a task about what github.com can reach loads that one. The sidebar and backlog-width choices the Raiden tab kept are dropped once. The worker's sign-in code stays unused until #171 removes it. Refuted alternative: the content script asks the worker for the address and frames the web view itself. It removes one frame layer, but the address would cross into the github.com tab, and github.com's frame policy blocks a web view framed directly.

### 2026-12-05 — #171 — The extension's unused sign-in is gone
The worker's sign-in code is deleted, so the note that it stays unused is removed. The host's behaviour does not change. Refuted alternative: none.
