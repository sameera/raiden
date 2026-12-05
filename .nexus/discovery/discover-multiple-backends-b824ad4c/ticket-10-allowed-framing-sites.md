---
title: "Which sites may frame a team's web view?"
type: research
status: open
blocked_by: none
origin: [ticket-08-framed-web-view.md, ticket-06-build-time-migration.md]
claimed_by:
claimed_at:
resolved_at:
---

## Question

Which sites may show a team's web view in a frame, and where does the web view's hosting get the extension's ID? `[inferred]`

## Why it blocks

The web view can change sprint assignments. A site that frames it could trick a signed-in person into clicking. The hosting stub cannot be sized until the rule and the source of the ID are fixed.

## Evidence

## Resolution
