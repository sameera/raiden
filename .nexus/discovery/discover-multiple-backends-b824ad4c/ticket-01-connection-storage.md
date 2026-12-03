---
title: "Where does the extension store its backend connections?"
type: research
status: open
blocked_by: none
origin: none
claimed_by:
claimed_at:
resolved_at:
---

## Question

Which extension storage area holds the list of connected backends and each backend's sign-in record, and which parts of the extension may read it? `[asked: "Where connections are stored (the extension background worker has no localStorage)"]`

Today the worker keeps one sign-in record in extension storage under one key, and only the worker reads it. The answer must say whether that pattern extends to one record per backend, and whether connections sync across the person's browsers.

## Why it blocks

The settings page, the first-load prompt and the migration of people already signed in all read and write these connections. None of them can be stated as a stub until the storage area and the record shape are known.

## Evidence

## Resolution
