---
title: "Which sites may frame a team's web view?"
type: research
status: resolved
blocked_by: none
origin: [ticket-08-framed-web-view.md, ticket-06-build-time-migration.md]
claimed_by: sameera
claimed_at: 2026-12-05T02:05:31+00:00
resolved_at: 2026-12-05T02:05:32+00:00
---

## Question

Which sites may show a team's web view in a frame, and where does the web view's hosting get the extension's ID? `[inferred]`

## Why it blocks

The web view can change sprint assignments. A site that frames it could trick a signed-in person into clicking. The hosting stub cannot be sized until the rule and the source of the ID are fixed.

## Evidence

From the session, 2026-12-05:

- In the spike, the header with the extension's origin and `https://github.com` loaded. The header with the extension's origin alone was blocked. The header with another extension's ID was also blocked.
- The page's own policy tag in `apps/web/index.html` cannot carry this rule. Browsers ignore `frame-ancestors` there, so it must be a response header from CloudFront (`infra/src/web-stack.ts`).
- The backend ignores extra fields in the sign-in settings store (`backend/internal/handler/settings.go`), so the ID can be stored there.
- On `origin/main`, the settings command can read its values from `.env.backend.prod`. It then skips the extension ID prompt, so that file needs a value for the ID too.

## Resolution

- **Decided:** Only the Raiden extension on github.com may frame a web view. The web view's hosting sends the header `Content-Security-Policy: frame-ancestors chrome-extension://<extension ID> https://github.com`. The settings command stores the extension ID, taken from its prompt or from the production env file. The web view update command reads it from there. With no ID stored, the header is `frame-ancestors 'none'`.
- **Why:** The web view can change sprint assignments, so another site must not be able to frame it. The header must name github.com too, because the browser checks every page above the frame. A team that has not set an ID gets the safe setting.
- **Refuted alternative:** Fix one published extension ID in the repository. Teams would enter nothing. It lost because a team that builds its own extension has a different ID.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
