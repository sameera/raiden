---
title: "Does removing a connection also sign the person out of that web view?"
type: interview
status: open
blocked_by: none
origin: [ticket-08-framed-web-view.md, ticket-01-connection-storage.md]
claimed_by:
claimed_at:
resolved_at:
---

## Question

When the person removes a connection, does Raiden also sign them out of that team's web view, or does it only delete the address from the extension? `[inferred]`

The web view keeps its own sign-in in its own storage. The extension cannot delete that sign-in directly. It would have to ask the web view to sign out.

## Why it blocks

The settings page stub includes removing a connection. Its size depends on whether the web view needs a way to be signed out by the extension.

## Evidence

## Resolution
