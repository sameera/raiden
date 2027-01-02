---
title: Raiden App Shell
aliases: [raiden app, raiden pages frame]
touches: [raiden-banner, raiden-page-host, grooming-backlog-view, raiden-web-view, raiden-sidebar, github-client, repository-context, web-view-sign-out, live-backlog, grooming-sprint-bands, framed-web-view, roadmap-timeline, raiden-project-indicator, all-projects-view, picker-excluded-projects, web-view-sign-in-record, issue-sheet-width, features-page, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# Raiden App Shell

The shell is the frame shared by every Raiden page. It shows the sidebar of Raiden pages and the selected page beside it. It does not depend on any host.

## How It Works

The shell is built with Preact in its own library. Each host mounts it, gives it the stylesheet text, gives it a preference store and gives it a repository context that the host keeps current. In the Raiden tab the framed web view is that host, and the extension no longer mounts the shell. The shell reads preferences only through that store. While the repository context is "none", the main area shows a pick prompt in place of the page, with the exceptions repository-context lists. The sidebar and banner stay. It reads the sidebar choice and the backlog width in one pass before its first render, so the page does not flash the wrong state.

Switching sidebar pages changes only what the shell shows. Nothing in the address changes.

Keys typed in a Raiden text field stop inside Raiden, so GitHub's own keyboard shortcuts do not run while a lead types.

When the host sets the banner option, the shell draws the banner above the sidebar and the page. The banner has its own page. Without a banner, the sidebar shows the username and, when the host supplies a sign-out step, Sign out.

Reusable controls go into the design system, each with its own guideline page: sidebar item, text input, switch, icon button, popup menu and tooltip. Page-specific layout uses only the design system's tokens and type classes, with no literal colors or sizes. The few icons are copied from the Octicons set. The display font file lives in the design system, and each host ships its own copy, because GitHub blocks fonts from other hosts. If it does not load, the system font stack is used.

## Key Invariants

1. The shell and its pages never import from an app or host.
2. A control that more than one Raiden page needs lives in the design system, never in a page.
3. Page layout uses design-system tokens only.
4. The shell keeps preferences only through the injected preference store.
5. The shell sends GitHub requests only through the gateway the host supplies.
6. A key typed in a Raiden text field never reaches GitHub's page.

## Integration Points

- [raiden-page-host](raiden-page-host.md) — on github.com the page host no longer mounts the shell. It frames the web view, which mounts the shell.
- [grooming-backlog-view](grooming-backlog-view.md) — the shell reads the preferred backlog width before its first render and keeps it through the preference store.
- [raiden-web-view](raiden-web-view.md) — the web view mounts the shell with the banner option set.
- [raiden-banner](raiden-banner.md) — the shell draws the banner when the host sets the option, and the banner holds the repository breadcrumb and the avatar.
- [raiden-sidebar](raiden-sidebar.md) — the shell draws the sidebar, keeps its collapsed choice through the preference store, and tells it which page is current.
- [github-client](github-client.md) — the shell receives the GitHub gateway from the host and gives it to pages.
- [repository-context](repository-context.md) — the shell provides the shared current repository and shows the pick prompt while it is "none".
- [web-view-sign-out](web-view-sign-out.md) — the shell shows Sign out only when the host supplies the step, and shows the sign-in screen at once.
- [live-backlog](live-backlog.md) — the shell gives Grooming the gateway and the signed-in person for the live backlog.
- [grooming-sprint-bands](grooming-sprint-bands.md) — Grooming is the first page the shell shows on every load: the band view, or a sign-in note without a live connection.
- [framed-web-view](framed-web-view.md) — the framed web view mounts the shell with no banner and supplies a sign-out step, so the sidebar shows Sign out.
- [roadmap-timeline](roadmap-timeline.md) — the shell shows the Timeline page when its sidebar item is selected and a person is signed in, and gives it the gateway for its requests.
- [raiden-project-indicator](raiden-project-indicator.md) — the shell sends the choice read and every page's shared eyebrow shows the Raiden Project indicator.
- [all-projects-view](all-projects-view.md) — when All Projects is picked, the shell keeps Grooming or Active Sprint open and opens Grooming from any other page. Both show every project in place of the single-repository page.
- [picker-excluded-projects](picker-excluded-projects.md) — the shell reads the exclusions, gives the menu the shortened list, and draws the project list in Settings.
- [web-view-sign-in-record](web-view-sign-in-record.md) — the shell shows only the sign-in screen until a person is signed in, then the username or, in the web view, the avatar and menu.
- [issue-sheet-width](issue-sheet-width.md) — the shell holds the Issue View sheet's width and stores it with the other Grooming widths.
- [features-page](features-page.md) — the shell shows this page to a signed-in person when its sidebar item is selected, and gives it the gateway.
- [all-projects-active-sprint](all-projects-active-sprint.md) — the shell shows this page when Active Sprint is open and All Projects is chosen.

## Decision Log

### 2026-11-21 — #3 — Preact in a host-independent library, shared controls in the design system
All Raiden pages are built with Preact, with its React compatibility layer on, in a library that does not depend on the extension. Preact is about 4 KB gzipped against about 45 KB for React, and that size loads each time the Raiden tab opens. Controls that Sprint goal, Timeline and Settings also need go into the design system, so no page keeps a copy that drifts. The display font ships in the extension because GitHub blocks web fonts from other hosts. Refuted alternative: React, which matches the project instructions as written, but costs the size.

### 2026-11-22 — #8 — Layout preferences in the preference store, and the collapsed sidebar as a rail of the shared control
The sidebar choice and the backlog width are kept through the injected preference store, the same way as Show issues, and read before the first render. A lead who collapses the sidebar or widens the backlog wants that on every visit, and the mockup's page storage would break the rule that preferences go only through the store. The collapsed rail is a variant of the design system's sidebar control, because every page shares the sidebar. The mockup's bare-letter toggle shortcut is not built, because its keypress also reaches GitHub's page and the toggle button already gives a keyboard path. Keys typed in a Raiden field are stopped inside Raiden, because GitHub's shortcut handler cannot see that a lead is typing inside the shadow root. Refuted alternative: keep both layout choices in memory only, like the current page choice. It adds no storage keys, but the lead would collapse and resize again on every reload.

### 2026-11-22 — #30 — The shell draws a design-system banner only when the host asks
The banner is a design-system component that the shell draws when the host passes the banner option, with the icon. Its height, ground and type come from design-system tokens, and the shell's tests cover it. The ground is neutral and the wordmark uses the existing brand text color, which measures 5.49:1 in light and 10.48:1 in dark. The document stays the scroller, so native scroll and drag auto-scroll in Grooming behave as before. The display font file moved to the design system so neither host imports from the other. Refuted alternative: the web host draws the banner outside the shell, which puts UI in an app and needs a second style scope or a second copy of the tokens.

### 2026-11-22 — #12 — Sidebar split out, and the extension host passes the repository address
This page was past the 400-word cap, so the sidebar's items, collapse, not-planned count and tooltips moved to the raiden-sidebar page, with the sidebar aliases. The extension host now also gives the shell the current repository's web address at start, and the shell builds every GitHub link from it. The library must not depend on a host, so it does not read github.com's address layout itself. The design system gains a tooltip control with its own guideline page. Refuted alternative: the app reads the repository from the browser's current address. It needs no new start-up input, but it ties the host-free library to github.com's address layout, and a later web host and the tests would have to fake a github.com address.

### 2026-11-22 — #39 — Reciprocal link from github-sign-in and github-client
The shell shows the sign-in control, and the host supplies the GitHub gateway. Recorded for the two new pages.

### 2026-11-22 — #50 — The shell reads the repository from a shared context and handles "none" once
The host no longer passes a repository address down through the shell. It supplies a repository context, and the shell shows a pick prompt in place of any page while it is "none". One check above every page means no page can forget it. The invariant that the shell makes no network request is restated, because the shell now loads the repository list in the web view through the gateway. The page passed the 400-word cap, so the banner's drawing, look and invariant moved to the new raiden-banner page, which also holds the drop-down. Refuted alternative: let each page render with "none" and show its own empty state. Every page would carry the same branch, and a page that forgot it would show broken data.
### 2026-11-22 — #58 — The shell shows the account menu from an optional host step
In a banner host the shell shows the avatar and its menu in place of the sidebar username, and shows Sign out only when the host supplies a sign-out step. The shell must never import from a host, as invariant 1 requires, and only the host knows where its record lives. The extension keeps its sidebar username. Refuted alternative: none.

### 2026-11-24 — #66 — The shell holds which banner menu is open, so at most one is open
The shell keeps one value for the open banner menu, repository or account, and gives each menu its open state and a change handler. No menu listens for another menu's event, so at most one is open by construction. Refuted alternative: a document event that each menu fires on open and the other listens for, which needs both menus to agree on event names and still races on a fast double click.

### 2026-11-26 — #73 — Reciprocal link from live-backlog
The live-backlog page names this page as a neighbour, so this page names it back.

### 2026-11-28 — #82 — The shell drops the sample session, the Show issues choice and the plan counts
The sample Grooming page is deleted, so the shell no longer holds the in-memory session, no longer reads or keeps the Show issues choice, and passes the sidebar no count. The stored Show issues value is left unused. The grooming-plan page is retired, so the Grooming edge now points at grooming-sprint-bands, which is what the shell shows as Grooming. Refuted alternative: none.

### 2026-12-05 — #168 — Without a banner, the sidebar shows Sign out when the host supplies the step
The framed web view mounts the shell with no banner, so its Sign out must sit in the sidebar. The rule keys on the host supplying a sign-out step, never on a framed flag, so the shell still knows nothing about its host. The extension supplies no step, so its sidebar is unchanged. Refuted alternative: a framed option on the shell. The new framed-web-view page names this page as a neighbour, so this page names it back.

### 2026-12-05 — #169 — The extension stops mounting the shell
The Raiden tab now shows the framed web view, and the framed web view mounts the shell. The extension no longer mounts it, because extension storage cannot be closed to content scripts while the content script still mounts the shell with a storage-backed preference store. Refuted alternative: keep the extension's own pages as a fallback when no owner is connected. The prompt replaces that case, and keeping the mount would leave extension storage open to content scripts.

### 2026-12-06 — #229 — Reciprocal link from grooming-issue-sheet
The new grooming-issue-sheet page names this page as a neighbour, so this page names it back.

### 2026-12-11 — #264 — Reciprocal link from roadmap-timeline
The shell now shows the Timeline page in place of its placeholder, which roadmap-timeline records. The page keeps this page's rules: it is styled through design-system tokens only, and it reaches the network only through the gateway the host supplies.

### 2026-12-13 — #291 — Reciprocal link from raiden-project-indicator
Every page's heading line is now the shared eyebrow, a design-system component, and the shell sends the choice read that decides its Raiden Project indicator, which raiden-project-indicator records.

### 2026-12-19 — #337 — Reciprocal link from all-projects-view
The all-projects-view page names this page as a neighbour, so this page names it back.

### 2026-12-24 — #351 — Settings in the web view opens without a current repository
Outside a frame, the shell now draws Settings for any signed-in person and starts it with the project list. Before, Settings showed only the pick prompt while no repository was current, so the person could not have chosen what the picker shows. The sections that need a repository still wait for one. The new neighbour picker-excluded-projects is recorded in this entry. Refuted alternative: none.

### 2026-12-24 — #362 — Reciprocal link from web-view-sign-in-record
The sign-in screen and the signed-in account display moved from github-sign-in to web-view-sign-in-record, so this page's edge now points there. The old edge said the shell does not block pages, which has been wrong since #47: the shell shows only the sign-in screen until a person is signed in.

### 2026-12-25 — #363 — Reciprocal link from issue-sheet-width
The shell's link about the sheet's width moved from grooming-issue-sheet to issue-sheet-width, which now holds the width.

### 2027-01-01 — #444 — Reciprocal link from features-page
The shell now shows the Features page to a signed-in person. Without a live connection, a sign-in note shows in its place.

### 2027-01-02 — #458 — Picking All Projects keeps Active Sprint or Grooming open
#337 opened Grooming on every pick, because only Grooming worked with All Projects. Active Sprint now does too, and a lead should not have to go back to it. Restoring the remembered choice follows the same rule. A reload therefore opens Active Sprint, the page Raiden opens first, also when Grooming was open before. The same pick can now lead to different pages. The new neighbour all-projects-active-sprint is recorded in this entry. Refuted alternative: keep whatever page is open. The rule is simpler, but Timeline and Features would then show only the prompt.
