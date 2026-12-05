---
title: Framed Popup Sign-In
aliases: [popup sign-in, framed sign-in, sign-in popup]
touches: [github-sign-in, framed-web-view]
last_updated_by: "#168"
status: active
verification: verified
---

# Framed Popup Sign-In

A person signs in to a framed web view through a popup, so the Raiden tab never navigates. The popup only relays GitHub's one-time code back to the frame, and the frame exchanges the code with its own backend. The person stays signed in after the Raiden tab reloads.

## How It Works

Choosing Sign in opens an empty popup in the same click, because browsers block a popup opened after a wait. The frame then builds its sign-in attempt and points the popup at GitHub. GitHub returns to the web view's usual return address, inside the popup.

The popup treats the return as a relay only when it has an opener and holds no pending attempt of its own. It sends the code and state to the web view's own origin, sends no token, keeps no sign-in and closes.

The frame accepts a result only from its own origin and from the popup it opened. The first such result uses the pending attempt up, whether its state matches or not. On a match, the frame exchanges the code and keeps the sign-in where it reads it. A closed or silent popup makes Sign in usable again.

## Key Invariants

1. The frame ignores a result from any other origin or window, and the person stays signed out.
2. Each pending attempt is used at most once.
3. The popup sends no token and keeps no sign-in.
4. Only the frame exchanges the code, and only with its own backend.
5. The App and the backend's return addresses and origins stay as they were.

## Integration Points

- [github-sign-in](github-sign-in.md) — the popup flow uses the same attempt, return address and backend exchange as the web view's other sign-in.
- [framed-web-view](framed-web-view.md) — the framed web view signs in through the popup.

## Decision Log

### 2026-12-05 — #168 — Split from github-sign-in: the popup relays the code and the frame exchanges it
Split from github-sign-in, which the popup flow would push past the word cap. The browser keeps a frame's storage apart from a popup's, so a sign-in saved in the popup would never reach the frame. Relaying only the code puts the sign-in where the frame reads it. The backend sees the same origin as before, so the App needs no new return address. A wrong state from the frame's own popup uses the attempt up, as the first result always does. Refuted alternative: the popup exchanges the code and posts the finished sign-in to the frame. It reuses the return handling unchanged, but tokens would cross windows in a message and sit in the popup's storage.
