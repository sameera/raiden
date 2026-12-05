---
title: "Does each backend tell the extension its GitHub client ID?"
type: research
status: resolved
blocked_by: [ticket-08-framed-web-view.md]
origin: none
claimed_by: sameera
claimed_at: 2026-12-05T02:05:23+00:00
resolved_at: 2026-12-05T02:05:24+00:00
---

## Question

When the person adds a backend, does the extension ask that backend for its GitHub client ID, and if so, which unauthenticated endpoint answers and what else it returns? `[asked: "Whether each backend tells the extension its GitHub client ID"]`

The backend already reads the client ID from its sign-in settings store. The answer must say whether exposing it to any caller is safe, and how the backend's origin check applies to a caller that is not yet connected.

## Why it blocks

The connect prompt asks for different input depending on the answer: an address alone, or an address and a client ID. The per-backend sign-in cannot be stated until the extension knows where the client ID comes from.

## Evidence

From the `nxs-architect` agent, 2026-12-03:

- No backend route returns the client ID today. The routes are `/health`, `/auth/*` and `/grooming/*` (`backend/internal/handler/handler.go:44-89`).
- The client ID is not a secret. It ships in the extension bundle (`apps/extension/build.ts:15-20`), the web view build reads it from the store that holds no secret (`infra/src/web-build.ts:8-30`), and it appears in every GitHub authorize address. The only secrecy rule covers the client secret (github-sign-in, invariant 2).
- A route that returns owners or repos to any caller would show private repository names to anyone. A backend name is harmless.
- The origin check returns 403 "origin not allowed" for an unlisted Origin, on the server and before CORS applies (`auth.go:139-147`). CORS headers go only to listed origins (`auth.go:85-95`). `/health` has no origin check and no CORS headers (`handler.go:45-51`).
- The manifest has one host permission, for the build-time backend (`apps/extension/src/team.ts:10-18`). Adding backends at runtime needs optional host permissions and a runtime permission request.
- Exchange, refresh and Grooming all pass the origin check. So every backend must list `chrome-extension://<id>` in its allowed origins, whichever way the client ID arrives. One shared build works only with a fixed extension ID (`RAIDEN_EXTENSION_KEY`, `build.ts:19`, `team.ts:15-17`), and every backend owner must enter that ID in the settings command (`infra/src/settings.ts:44-46`).
- Each backend owner must also register `https://<id>.chromiumapp.org/` as a callback in their GitHub App and list it in allowed redirects (`background.ts:8`, `auth.go:157-160`, `auth.go:216`).
- Candidate shapes:
    - A public description route that returns the client ID and a name. The person types only the address, and the client ID always matches the backend's store. It loses on departing from github-sign-in invariant 6 ("the backend answers only the two configured origins"), and it helps only when the extension is already allowed.
    - The same route behind the origin check. It keeps invariant 6. It loses on failing with "origin not allowed" for an unlisted extension, which is the same failure sign-in would hit, shown earlier.
    - The person types the client ID. No backend change is needed. It loses on a mistyped ID failing late, at GitHub, during sign-in.
- Not tested: whether Chrome sends `Origin: chrome-extension://<id>` on a GET from the worker when the extension has host permission.

## Resolution

- **Decided:** No. The extension never needs a client ID. The person enters only a web view address. Each web view already carries its own team's client ID from its build. No new backend endpoint is added.
- **Why:** Sign-in now happens in the team's web view. The web view build reads the client ID from the sign-in settings store (`infra/src/web-build.ts`).
- **Refuted alternative:** A public backend route that returns the client ID. Nothing would call it.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
