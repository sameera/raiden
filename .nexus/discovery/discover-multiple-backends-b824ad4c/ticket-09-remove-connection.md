---
title: "Does removing a connection also sign the person out of that web view?"
type: interview
status: resolved
blocked_by: none
origin: [ticket-08-framed-web-view.md, ticket-01-connection-storage.md]
claimed_by: sameera
claimed_at: 2026-12-05T02:05:30+00:00
resolved_at: 2026-12-05T02:05:31+00:00
---

## Question

When the person removes a connection, does Raiden also sign them out of that team's web view, or does it only delete the address from the extension? `[inferred]`

The web view keeps its own sign-in in its own storage. The extension cannot delete that sign-in directly. It would have to ask the web view to sign out.

## Why it blocks

The settings page stub includes removing a connection. Its size depends on whether the web view needs a way to be signed out by the extension.

## Evidence

## Resolution

- **Decided:** Removing a connection only deletes the address from the extension. It does not sign the person out. The settings page says so next to the list, and tells the person to sign out in the Raiden tab first on a shared computer.
- **Why:** The web view owns its sign-in and already has Sign out. Removal must also work when the team's web view is offline.
- **Refuted alternative:** Load the web view in a hidden frame and tell it to sign out. One click would do both. It lost because it fails silently when the web view is offline, and any page that can frame the web view could also sign people out.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
