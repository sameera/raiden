---
title: GitHub Sign-In
aliases: [sign in with github, github sign-in, sign-in flow, main github app]
touches: [github-client, raiden-page-host, raiden-web-view, web-repository-picker, web-view-sign-out, grooming-sync, project-iteration-write, framed-popup-sign-in, sign-in-exchange, grooming-milestone-create, raiden-github-writes, terminal-sign-in, web-view-sign-in-record, active-sprint-groups, repository-file-access]
last_updated_by: "#444"
status: active
verification: verified
---

# GitHub Sign-In

A person signs in with GitHub from the web view, either on its own page or framed inside the Raiden tab. An engineer's terminal tool signs in separately, with GitHub's device flow and a second, read-only GitHub App, and only to save daily updates. The web view then acts as the person who signed in to it. The extension itself does not sign in.

## How It Works

The web view uses the GitHub App web sign-in flow. It builds GitHub's authorize address with a random state, a one-time verifier and its challenge. The address asks for no scope. The access comes from the App's registration: Issues on the repository, read and write, used only to create milestones; Projects, Metadata, Pull requests and Contents on the repository, read only; and Projects on the organization, read and write.

The code comes back to the web view. The web view checks the state, then sends the code and verifier to the team backend for the tokens. The backend's side has its own page.

The extension does not sign in. Inside the Raiden tab, the framed web view signs in through a popup, and the Raiden tab never navigates. A standalone web view redirects the whole page to GitHub and back. It strips the code from the address before the shell mounts. A cancelled or denied sign-in leaves the person signed out, with a "sign-in did not finish" message.

## Key Invariants

1. The sign-in request asks for no scope and no write permission.
2. Each GitHub App's client secret exists only in the backend.
3. A code, verifier or token never appears in an address that stays in history, or in a message shown to the person. The one exception is the short code a terminal shows for the person to type on GitHub. It gives no access without the device code, which the tool keeps to itself.
4. ~~In the extension, the token never reaches a github.com tab.~~ Replaced by invariant 7.
5. A sign-in attempt is used once, then discarded.
6. ~~The backend answers only the two configured origins.~~ Moved to sign-in-exchange.
7. The extension holds no token, and a framed web view's token stays in the web view's own origin.

## Integration Points

- [github-client](github-client.md) — the client reads the sign-in record, and asks the backend to renew it.
- [raiden-page-host](raiden-page-host.md) — the extension host holds no sign-in, and the framed web view it hosts signs in by popup.
- [raiden-web-view](raiden-web-view.md) — the web view signs in by full-page redirect outside a frame and keeps its record in local storage.
- [web-repository-picker](web-repository-picker.md) — the login from sign-in tags and checks the picker's stored repository and list.
- [grooming-sync](grooming-sync.md) — the backend reads GitHub with the lead's token during the Grooming sync, and the organization Projects permission lets it read organization projects.
- [web-view-sign-out](web-view-sign-out.md) — sign out ends the web view's sign-in only, and the next sign-in asks for the account chooser.
- [project-iteration-write](project-iteration-write.md) — the iteration write uses the lead's token, and needs the App's organization Projects permission at read and write.
- [framed-popup-sign-in](framed-popup-sign-in.md) — the framed web view's popup sign-in uses this flow's attempt and backend exchange.
- [sign-in-exchange](sign-in-exchange.md) — the web view sends its code and verifier to the backend exchange, which returns the tokens.
- [grooming-milestone-create](grooming-milestone-create.md) — the milestone create uses the lead's token, and needs the App's repository Issues permission at read and write.
- [raiden-github-writes](raiden-github-writes.md) — the App's two write permissions here are the only ones Raiden's five GitHub writes need.
- [terminal-sign-in](terminal-sign-in.md) — a terminal tool signs in through the second App, and this App keeps device flow off.
- [web-view-sign-in-record](web-view-sign-in-record.md) — the tokens this flow returns become the web view's sign-in record.
- [active-sprint-groups](active-sprint-groups.md) — the read-only Pull requests permission lets the badges show In review.
- [repository-file-access](repository-file-access.md) — the read-only Contents permission lets Raiden read concept pages for the feature graph.

## Decision Log

### 2026-11-22 — #39 — Web sign-in with a backend code exchange, one flow in both hosts
Both hosts use the GitHub App web sign-in flow, and a small stateless backend holds the client secret and exchanges the code. GitHub's token exchange for an App needs the secret even with a verifier, and a browser build cannot hold a secret. GitHub's sign-in endpoints send no CORS headers, so the web view cannot call them directly. The extension signs in through the browser's sign-in window so the code never lands in a github.com address. The web view uses a full-page redirect, because popups misbehave in the installed app window. Refuted alternative: GitHub's device flow. It needs no secret, but the person must copy a code to a second page, the web view still needs a server, and device codes are easy to phish.

### 2026-11-22 — #47 — Require sign-in before the app shows any page
The app was usable while signed out, and GitHub calls then failed without a clear cause. The app now shows only the sign-in screen until a person is signed in. A GitHub call made without a sign-in returns "sign-in needed" and does not reach GitHub. The backend now tells a refused refresh token apart from a GitHub outage, so the app can react to each differently.

### 2026-11-22 — #50 — Reciprocal link from web-repository-picker
The web view repository picker uses this page: the login from sign-in tags and checks the picker's stored repository and list.

### 2026-11-22 — #58 — Sign-out is an optional host step, so the shell stays free of hosts
The sign-in port gains an optional sign-out step, and the shell shows Sign out only when the host supplies it. The web view supplies it and the extension does not, so the extension is exactly as it was. Only the host knows where its sign-in record lives, and the shell must never import from a host. The behaviour of sign out has its own page, web-view-sign-out, which also records the reciprocal link. Refuted alternative: none.

### 2026-11-28 — #96 — Reciprocal link from backend-settings
On AWS, the backend reads the settings its code exchange uses from two secret stores, which backend-settings records.

### 2026-11-28 — #81 — The App reads organization projects, and the backend receives the token on data requests
The repository-level Projects permission does not reach a project an organization owns, so the App gains the organization-level Projects permission, read only, and no other permission. Without it no organization repository would get synced sprints. A project owned by a person stays unreadable until #84. The backend now receives the lead's token on the Grooming sync, so "keeps nothing" narrows to "keeps no token and no code": it now stores the repository's synced records. Refuted alternative: keep the App's permissions unchanged and leave sprints to #84. No team would update its App, but organization repositories, the main case, would get no sprints.

### 2026-11-29 — #149 — The App asks for read and write on organization Projects
Epic #149 makes Raiden's first GitHub write, a move that sets an issue's iteration in the linked project. The App's registration is the real limit on what a lead's token can do, so the organization Projects permission becomes read and write, and no other write is added. The sign-in request still asks for no scope. An existing deployment needs the organization owner to approve the change, and every lead must sign out and sign in again so the token carries it. The new project-iteration-write page uses this permission and is a neighbour. Refuted alternative: none.

### 2026-12-05 — #168 — A framed web view signs in through a popup, split out to framed-popup-sign-in
The framed web view signs in through a popup that relays the code to the frame, and the frame does the exchange. The backend's origin check and return addresses do not change. The popup flow's rules would push this page past the word cap, so they live on framed-popup-sign-in. A task about the frame's sign-in loads that page, and a task about the App, the backend exchange or the extension loads this one. Refuted alternative: describe the popup flow here and drop the extension's details, which would lose still-true content.

### 2026-12-05 — #171 — The extension no longer signs in
The framed web view signs in for the Raiden tab, so the extension's sign-in, renewal and request code could no longer be reached, and it is deleted. This reverses the earlier use of the browser's sign-in window and a background worker to keep the code and token away from github.com. The web view's own origin now gives that separation. The shared sign-in and GitHub client code stays in the shared library, because the web view uses it and a move would churn code for no visible change. Refuted alternative: move that code into the web view app, which shrinks the shared library but shuts out a future second host. These changes pushed this page past the word cap, so the backend's code exchange, its origin rule and its settings edge moved to the new sign-in-exchange page. A task about the backend loads that page, and a task about how a person signs in loads this one.

### 2026-12-06 — #214 — The App asks for read and write on repository Issues
Epic #214 lets a lead create a GitHub milestone from Grooming. GitHub allows a milestone create only under repository Issues write or Pull requests write, and offers nothing narrower. Issues write is the smaller, so the App asks for it, used only to create milestones. A lead's token can now edit issues the lead could already change in GitHub. The sign-in request still asks for no scope. An existing deployment needs the organization owner to approve the change, and every lead must sign out and sign in again. The new grooming-milestone-create page uses this permission, and the new raiden-github-writes page lists both write permissions. Both are neighbours. Refuted alternative: Pull requests read and write. It allows the same issue edits plus pull request writes, so it grants more.

### 2026-12-24 — #362 — A terminal signs in separately, and the sign-in record moved to its own page
Engineers save daily updates from a terminal, so there is now a second way to sign in, with its own App and its own page, terminal-sign-in. This reverses the #39 refutation of device flow for terminals only. The web view's flow and the main App's permissions do not change. A terminal must show its short code, so invariant 3 now names that one exception, and invariant 2 covers both Apps' secrets. These changes pushed the page past the word cap. Where the record is kept and how the shell shows it moved to web-view-sign-in-record, with the edges to raiden-app-shell and raiden-tab-storage. Refuted alternative: device flow on the main App, where a stolen sign-in from a lead could edit issues and organization projects.

### 2026-12-25 — #363 — The main App reads pull requests
GitHub needs the permission to say which pull requests close an issue on a private repository. It is read-only, unlike the read and write access refused in #214. Each organization owner approves it, and each person signs in again. Refuted alternative: no new permission, so no issue could reliably read In review.

### 2027-01-01 — #444 — The main App reads repository files
The Features page is built from concept pages, which are files in the repository. The permission is read-only, and the two write permissions do not change. GitHub offers no permission for one folder, so a main App sign-in can now read every file its person can read where the App is installed. An organization owner approves the permission, and each person signs in again. Refuted alternative: a separate read-only App for files. It keeps this sign-in as narrow as before, but each person would sign in twice and each team would register another App.
