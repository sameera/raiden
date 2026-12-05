---
destination_accepted: 2026-12-03
feature: "Project Context"
feature_path: docs/features/project-context
status: open
---

# Discovery: Multiple backends in the extension

## Destination

This discovery is done when every functional goal of **Multiple backends in the extension** can be stated as a backlog stub of size M or smaller — a one-line goal, an S or M estimate, and candidate story titles.

In scope for that judgement: the first-load connect prompt and the settings page for adding and removing backends; where connections are stored; per-backend GitHub sign-in and how each backend supplies its client ID; the new backend API that lists a backend's owners and repos; the joined repository list and which backend wins on overlap; whether the web view gets the same flow; what happens to the build-time `RAIDEN_BACKEND_URL` and client ID, and to people already signed in.

Beyond it: a hosted directory of backends or any multi-tenant service; changes to the GitHub App's permissions; data sync between backends.

## Resolved decisions

<!-- Append-only. One line per resolved ticket, order-insensitive. -->

- **Does the Raiden tab frame each team's web view instead of connecting to backends itself?** — Yes: the Raiden tab shows the team's own web view in an iframe, chosen by the repository's owner, and the extension no longer signs in to a backend. Detail: `ticket-08-framed-web-view.md`
- **Where does the extension store its backend connections?** — In `chrome.storage.local`, as one map from repository owner to web view address that only the extension's own pages and worker can use, with no sync across browsers. Detail: `ticket-01-connection-storage.md`
- **Does each backend tell the extension its GitHub client ID?** — No: each web view already carries its own client ID, so the extension asks only for an address. Detail: `ticket-02-client-id-source.md`
- **What does the backend API that lists a backend's owners and repos return?** — It is not built: the person names the owner when connecting an address, and GitHub controls access to repositories. Detail: `ticket-03-owners-repos-api.md`
- **Which backend wins when two connected backends serve the same repository?** — No overlap exists: each owner has one address, and saving a new one replaces the old one after showing it. Detail: `ticket-04-overlap-winner.md`
- **Does the web view get the same connect-a-backend flow?** — No: a web view keeps its one backend, and gains a framed mode with popup sign-in and the repository and theme taken from the extension. Detail: `ticket-05-web-view-flow.md`
- **What happens to the build-time backend address and client ID, and to people already signed in?** — The extension build drops both values, the web view build keeps them, and people already signed in connect and sign in once more. Detail: `ticket-06-build-time-migration.md`
- **What does the person do to connect a backend, on first load and on the settings page?** — The Raiden tab prompts for an unconnected owner, the settings page takes the address, and the web view then asks for sign-in. Detail: `ticket-07-connect-prompt.md`
- **Does removing a connection also sign the person out of that web view?** — No: it only deletes the address, and the settings page tells the person to sign out first on a shared computer. Detail: `ticket-09-remove-connection.md`
- **Which sites may frame a team's web view?** — Only the Raiden extension on github.com, through a response header that uses the extension ID from the settings command. Detail: `ticket-10-allowed-framing-sites.md`

## Design

This section combines the resolved decisions. The ticket files hold the reasons.

How it works:

1. The person opens the Raiden tab on a repository. The content script adds an extension page to the GitHub page. It passes that page the repository and the theme in the address fragment.
2. The extension page looks up the repository's owner in its stored map from owner to web view address.
3. If the owner has no address, the page shows a Connect button. The button opens the settings page, where the person enters the address.
4. If the owner has an address, the page frames that web view and passes the fragment on.
5. The web view signs the person in through a popup. It keeps its own sign-in and calls its own backend.

```text
github.com page
  content script        knows the repository and theme, cannot read the map
    extension page      reads the map: owner -> web view address
      team's web view   signs in, calls the team's own backend
```

Functional goals:

| Goal | Size | Candidate stories | Needs first |
|---|---|---|---|
| A team's web view works inside the Raiden tab | M | Sign in through a popup; Follow the GitHub page's repository and theme; Show the framed layout with Sign out in the sidebar | none |
| The Raiden tab shows the web view of the repository's owner | M | Connect an owner from the Raiden tab; Manage connections on the settings page; Show the owner's web view | the first goal |
| Only the Raiden extension can frame a team's web view | S | Store the extension ID with the settings command; Send the framing rule with the web view | none |
| One extension build works for every team | S | Remove the extension's own sign-in and build values; Clear old sign-in data on update; Update the setup guides | the second goal |

Not yet proven: a real GitHub sign-in through the popup, with a code exchange. Build that story first.

## Not yet specified

## Out of scope

- A hosted directory of backends, or any shared multi-tenant service. The product context rules out multi-tenant SaaS. `[inferred]`
- Changes to the GitHub App's permissions. `[inferred]`
- Copying sprint goals or synced records from one backend to another. `[inferred]`
- How a backend learns the extension's origin. The extension no longer calls a backend. `[inferred]`
- A sidebar sign-in control that covers several backends. Each framed web view signs in to its own backend. `[inferred]`
- How the Grooming sync and the sprint-goal records choose a backend. The framed web view already has one. `[inferred]`
