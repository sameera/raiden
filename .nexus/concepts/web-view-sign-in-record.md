---
title: Web View Sign-In Record
aliases: [sign-in record, signed-in user, sign-in control, sign-in screen, account menu]
touches: [github-sign-in, raiden-app-shell, raiden-tab-storage, issue-comments-kept]
last_updated_by: "#438"
status: active
verification: verified
---

# Web View Sign-In Record

The web view keeps its sign-in record in its own browser storage, and the shell shows who is signed in. The extension keeps no sign-in record.

## How It Works

The web view keeps its record in its own local storage, under a strict content security policy. On install or update, the extension deletes any record an older version left.

Until a person is signed in, the shell shows only the sign-in screen with a sign-in control. In a standalone web view, a signed-in person sees the avatar and the menu in the banner, and the menu signs the person out. A framed web view shows the username and Sign out in the sidebar.

## Key Invariants

1. The extension keeps no sign-in record.
2. The web view's sign-in record stays in the web view's own origin.
3. The shell shows no Raiden page until a person is signed in.

## Integration Points

- [github-sign-in](github-sign-in.md) — the sign-in flow produces the record this page describes.
- [raiden-app-shell](raiden-app-shell.md) — the shell shows the sign-in screen, then the username or, in the web view, the avatar and menu.
- [raiden-tab-storage](raiden-tab-storage.md) — on install or update, the extension deletes the sign-in record an older version left in its storage.
- [issue-comments-kept](issue-comments-kept.md) — an answer for a different person makes Raiden check who is signed in.

## Decision Log

### 2026-12-24 — #362 — split from github-sign-in
Epic #362 added the terminal sign-in to github-sign-in, which pushed that page past the word cap. Where a sign-in is kept and how the shell shows it moved here. A task about the browser's record or the account menu loads this page, and a task about how a person signs in loads github-sign-in. The old page also said that pages never wait for sign-in. That has been wrong since #47 made the app require sign-in first, so this page states the current behaviour. Refuted alternative: none.

### 2027-01-01 — #438 — Reciprocal link from issue-comments-kept
The new issue-comments-kept page names this page as a neighbour, so this page names it back.
