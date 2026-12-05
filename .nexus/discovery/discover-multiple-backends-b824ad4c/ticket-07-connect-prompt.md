---
title: "What does the person do to connect a backend, on first load and on the settings page?"
type: interview
status: resolved
blocked_by: [ticket-02-client-id-source.md]
origin: none
surface: "connect-a-backend prompt and settings page"
claimed_by: sameera
claimed_at: 2026-12-05T02:05:28+00:00
resolved_at: 2026-12-05T02:05:29+00:00
---

## Question

What does the first-load prompt ask the person for, what does the settings page list for each connected backend, and in what order do connecting and signing in happen? `[asked: "on first load the extension asks the user to connect a backend"]`

## Why it blocks

The prompt and the settings page are the stubs a person sees first. They cannot be sized until the input, the order of steps and the per-backend controls are fixed.

## Evidence

From the `nxs-architect` agent, 2026-12-05, while the storage question was worked:

- github.com scripts can embed the extension page that holds the iframe. The agent advised that the person enter addresses only on a page that github.com cannot frame.

From the session, 2026-12-05:

- In the spike, the extension page inside github.com opened the settings page in a new tab with the owner in its address. Chrome refused to load the settings page inside github.com.
- The extension page inside github.com could read `chrome.storage.local` after `setAccessLevel` had closed it to content scripts. The content script was refused. This confirms the storage decision in a browser.

## Resolution

- **Decided:** The prompt appears when the person opens the Raiden tab on a repository whose owner has no address. It names the owner and has one Connect button. The button opens the settings page in a new tab with the owner filled in. The person enters the web view address and saves. The open Raiden tab then shows that web view, which asks them to sign in. The settings page lists each owner with its address and a Remove button. The toolbar icon also opens the settings page. Addresses must use https, except on localhost.

    ```text
    Raiden tab, owner not connected:
    +------------------------------------------------+
    |  No Raiden web view is connected for acme.     |
    |                  [ Connect ]                   |
    +------------------------------------------------+

    Settings page:
    +------------------------------------------------+
    |  Owner    Web view address                     |
    |  octo     https://raiden.example.com/ [Remove] |
    |                                                |
    |  Owner    [ acme                    ]          |
    |  Address  [ https://                ]  [ Save ]|
    +------------------------------------------------+
    ```

- **Why:** The owner is known at that moment, so the person enters one value. The person enters addresses only on a page that github.com cannot frame. The web view already has its own sign-in screen, so connecting needs no sign-in step.
- **Refuted alternative:** Enter the address directly in the Raiden tab. It saves a tab switch. It lost because github.com can frame that page and could trick the person into saving a false address.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
