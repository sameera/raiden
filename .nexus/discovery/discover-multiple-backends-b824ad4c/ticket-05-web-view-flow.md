---
title: "Does the web view get the same connect-a-backend flow?"
type: council
status: open
blocked_by: [ticket-08-framed-web-view.md]
origin: none
claimed_by:
claimed_at:
resolved_at:
---

## Question

Does the web view also ask the person to connect one or more backends, or does it stay tied to the one backend it is deployed beside? `[asked: "Whether the web view gets the same flow"]`

The web view is served from the team's own deployment, and its sign-in uses a full-page redirect to one return address. The answer must weigh that against keeping the two hosts alike.

## Why it blocks

Whether the connect flow lives in the shared app library or only in the extension host decides how many stubs the feature needs and where each one lands.

## Evidence

## Resolution
