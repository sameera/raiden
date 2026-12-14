---
title: Raiden Web View
aliases: [web view, standalone web view, web host, raiden banner]
touches: [raiden-banner, raiden-app-shell, raiden-page-host, github-sign-in, github-client, repository-context, web-repository-picker, web-view-sign-out, web-view-hosting, framed-web-view, raiden-host-theme, raiden-project-indicator]
last_updated_by: "#291"
status: active
verification: verified
---

# Raiden Web View

The web view is the Raiden pages on a web page of their own, with no GitHub page around them. It can be installed as an app. Outside a frame, it shows a Raiden banner across the top, because no GitHub header sits above it. In framed mode, inside the Raiden tab, it shows no banner. Beside the mark and word, the banner holds a repository breadcrumb and an avatar menu while a person is signed in.

## How It Works

The web view is a second, thin host beside the extension. It mounts the same shell, with the same stylesheet text, into a shadow root on its own host element. It holds no page logic and no GitHub logic. No browser extension is needed.

Before the first paint, the host sets the theme from the system light or dark preference, declares the display font on the document, and builds its preference store. It then mounts the shell with the banner option, which carries the Raiden icon. The theme changes live when the system preference changes. Inside the Raiden tab, the web view runs in framed mode, which has its own page.

Sidebar collapsed and backlog width are kept in the browser's local storage for the web view's own address. A storage error or a value of the wrong kind gives the shell's defaults. These choices are separate from the Raiden tab's choices. The last repository picked and the last repository list are kept in the same storage, each tagged with the login of the person who wrote it.

The build, its hosting, the app manifest and the offline worker have their own page.

## Key Invariants

1. The web view uses the same shell and stylesheet as the Raiden tab.
2. ~~The theme follows the system preference only.~~ Replaced by invariant 6.
3. Preferences are never shared with the extension.
4. ~~The offline worker caches only the offline page and what it needs.~~ Moved to web-view-hosting.
5. The banner stays at the top of the window while the document scrolls.
6. Outside a frame, the theme follows the system preference only. In framed mode, it follows the theme in the address fragment.

## Integration Points

- [raiden-app-shell](raiden-app-shell.md) — the web view mounts the shell and sets its banner option.
- [raiden-page-host](raiden-page-host.md) — the page host is the extension's host. The web view is the second host beside it.
- [github-sign-in](github-sign-in.md) — the web view signs in by full-page redirect outside a frame and keeps its record in its own local storage.
- [github-client](github-client.md) — the web view runs the client in the page.
- [raiden-banner](raiden-banner.md) — the web view is the host that sets the banner option.
- [repository-context](repository-context.md) — the web view fills the shared repository from the repository menu and its remembered repository.
- [web-repository-picker](web-repository-picker.md) — the menu's list, the remembered repository and the kept list live in the web view's banner and storage.
- [web-view-sign-out](web-view-sign-out.md) — the web view supplies the sign-out step and reloads itself after it.
- [web-view-hosting](web-view-hosting.md) — the hosting page covers how the web view's build is served, installed and kept fresh.
- [framed-web-view](framed-web-view.md) — framed mode is this web view running inside the Raiden tab.
- [raiden-host-theme](raiden-host-theme.md) — the host-theme page states which colors the web view uses, framed or not.
- [raiden-project-indicator](raiden-project-indicator.md) — the web view supplies the Raiden R icon for the indicator, inside the extension's Raiden tab too.

## Decision Log

### 2026-11-22 — #30 — A thin web host with its own theme, storage and offline page
The web view mounts the same shell in a shadow root, so what renders in the tab renders the same here. The theme follows the system preference, because there is no GitHub color mode to read. Preferences use the web view's own local storage, because GitHub's scripts do not run on that address and the extension's storage cannot be reached without the extension. The offline worker is network-first and caches only the offline page, which fits the "needs a connection" message and avoids stale builds and update prompts. The build is host-independent static files, so Lambda is not needed to serve them. Refuted alternative: mount the shell into the document with ordinary stylesheet links, which is simpler but creates a second styling path that could drift from the tab.

### 2026-11-22 — #39 — Reciprocal link from github-sign-in and github-client
The web view signs in by redirect and runs the client in the page. Recorded for the two new pages.

### 2026-11-22 — #50 — The banner gains a repository drop-down, signed-in only
The web view has no GitHub page to read a repository from, so the person picks one. The drop-down sits in the banner beside the mark and word, as GitHub's own banner places its repository selector. The banner's earlier rule against any control now allows this one control. The last pick and the last list use the web view's own storage, tagged with the login. The banner now has its own page. Refuted alternative: a custom list built on the popup menu's styles. It would match Raiden's look, but the team would have to build and test type-ahead, scrolling and accessibility for hundreds of entries, which the browser already provides.

### 2026-11-22 — #58 — The web view supplies sign-out and reloads itself
The web view supplies the sign-out step, because only the host knows where its record lives, and it reloads at its own address afterwards. The page's memory holds the plan session, the repository list, the repository context and the open menu, and a reload clears all of it at once. The reload drops any query and fragment from the address. The content policy now also allows GitHub's avatar host for images, which the banner page records. Refuted alternative: reset the state in place with no reload, which avoids a flash but needs every piece of memory found and reset now and in later epics, and one missed piece shows the last person's data to the next person.

### 2026-11-24 — #66 — The web view's repository choice opens a searchable menu from the breadcrumb
The list the web view already keeps now sits behind a breadcrumb that opens a searchable menu, so a person with hundreds of repositories can type to narrow them. The list, the storage and the login tag stay as they were. The menu's behavior is on its own page. Refuted alternative: keep the browser's drop-down, which narrows only by its own rules and cannot show a no-match message.

### 2026-11-28 — #96 — Split the build and hosting out to web-view-hosting
The deployment replaced the plan to host the web view later with real hosting, and adding it pushed this page past the word cap. The build, its hosting, the app manifest, the offline worker and the offline worker's invariant moved to web-view-hosting. This page keeps the host: the shell mount, the theme, the preferences and the banner. A task about deploying or caching the web view loads the hosting page, and a task about the shell loads this one.

### 2026-11-28 — #82 — The web view no longer keeps the Show issues choice
The Show issues switch is deleted with the sample Grooming page, so the shell no longer reads or writes that choice. A value stored earlier stays in local storage, unused. Refuted alternative: none.

### 2026-12-05 — #168 — Framed mode for the Raiden tab, split out to framed-web-view
The web view gains a framed mode for when the Raiden tab frames it. Framed mode has no banner, takes its repository and theme from the address fragment, and signs in through a popup. Adding it pushed this page past the word cap, so framed mode moved to framed-web-view, and the colors of each host moved to raiden-host-theme. This page keeps the standalone host. A task about the Raiden tab's frame loads framed-web-view, and a task about the standalone page loads this one. Invariant 2 is struck and replaced by invariant 6. Refuted alternative: keep framed mode on this page and drop the standalone details. That would lose still-true content to make room.

### 2026-12-13 — #291 — Reciprocal link from raiden-project-indicator
The web view supplies the Raiden R icon that the Raiden Project indicator shows, including inside the extension where no top bar shows, which raiden-project-indicator records.
