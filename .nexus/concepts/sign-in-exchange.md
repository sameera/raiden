---
title: Sign-In Code Exchange
aliases: [code exchange, token exchange, token renewal endpoint, backend sign-in, allowed origins check]
touches: [github-sign-in, backend-settings]
last_updated_by: "#171"
status: active
verification: verified
---

# Sign-In Code Exchange

The team backend turns a sign-in code into tokens and renews them. It holds the App's client secret, so no browser build has to.

## How It Works

The web view sends the code and the verifier. The backend adds the App's client secret, asks GitHub for the tokens, and returns them with the username. The backend keeps no token and no code. It also renews tokens.

It answers only its configured origins, and it refuses any other origin before it calls GitHub. The extension does not call it, so a team needs to allow only its web view's origin.

## Key Invariants

1. The backend answers only its configured origins.
2. The exchange keeps no token and no code.

## Integration Points

- [github-sign-in](github-sign-in.md) — the sign-in flow sends its code and verifier here and receives the tokens and username.
- [backend-settings](backend-settings.md) — on AWS, the exchange reads its client secret, client ID, return addresses and origins from two secret stores.

## Decision Log

### 2026-12-05 — #171 — split from github-sign-in
The extension's sign-in changes pushed github-sign-in past the word cap. The backend's side of sign-in loads on its own, so it has this page. The extension stopped calling the backend, so its origin is no longer needed in the allowed list, and leaving an old entry does no harm. Refuted alternative: none.
