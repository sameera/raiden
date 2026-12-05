---
title: "Does the web view get the same connect-a-backend flow?"
type: council
status: resolved
blocked_by: [ticket-08-framed-web-view.md]
origin: none
surface: "web view inside the Raiden tab"
claimed_by: sameera
claimed_at: 2026-12-05T02:05:26+00:00
resolved_at: 2026-12-05T02:05:27+00:00
---

## Question

Does the web view also ask the person to connect one or more backends, or does it stay tied to the one backend it is deployed beside? `[asked: "Whether the web view gets the same flow"]`

The web view is served from the team's own deployment, and its sign-in uses a full-page redirect to one return address. The answer must weigh that against keeping the two hosts alike.

## Why it blocks

Whether the connect flow lives in the shared app library or only in the extension host decides how many stubs the feature needs and where each one lands.

## Evidence

From the session, 2026-12-05:

- The work showed that this ticket decides what a person sees, so `surface` is now set.
- A spike ran in headless Chrome against the live github.com. The content script changed the fragment of the extension page. The extension page passed the fragment on, and the framed page received it without reloading.
- Sign out today goes to the web view's return address (`apps/web/src/signin.ts`), which would drop the fragment.
- The shell already hides the repository menu when a host sets no banner (`libs/app/src/app.tsx`). The sidebar then shows the username, but it has no Sign out.
- Still not tested: a real GitHub sign-in through the popup with a code exchange. The first story of the framed mode should prove it.

## Resolution

- **Decided:** No. Each web view stays tied to the one backend it is built for. It gains a framed mode instead, which it uses when it runs inside the Raiden tab. In framed mode:
    - The extension passes the repository and the theme in the address fragment. A change to the fragment updates the page without a reload.
    - The banner and the repository menu are hidden. The username and Sign out sit in the sidebar.
    - Sign-in uses a popup. The popup returns to the web view's registered return address and passes the code to the frame with `postMessage`. Both sides check the web view's own origin, and the frame checks the sign-in state.
    - Sign out reloads the frame and keeps the fragment.

    Outside a frame, the web view works as it does today and ignores the fragment.

    ```text
    GitHub header and tabs:  Code | Issues | [Raiden]
    +------------+-----------------------------------+
    | Grooming   |                                   |
    | (pages)    |  the Raiden page for this         |
    |            |  repository                       |
    |            |                                   |
    | octocat    |                                   |
    | Sign out   |                                   |
    +------------+-----------------------------------+
    ```

- **Why:** A web view already belongs to one team, so it has nothing to connect. The GitHub page already shows the repository, so a second repository menu could disagree with it. The popup uses the same return address, so the GitHub App needs no new callback.
- **Refuted alternative:** Keep the full banner inside the frame. It needs less work in the sidebar. It lost because it repeats GitHub's header and offers a repository menu that would disagree with the page.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
