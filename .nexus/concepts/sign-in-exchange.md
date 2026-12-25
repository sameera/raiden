---
title: Sign-In Code Exchange
aliases: [code exchange, token exchange, token renewal endpoint, backend sign-in, allowed origins check]
touches: [github-sign-in, backend-settings, terminal-sign-in]
last_updated_by: "#362"
status: active
verification: verified
---

# Sign-In Code Exchange

The team backend turns a sign-in code into tokens and renews them. It holds the App's client secret, so no browser build has to.

## How It Works

The web view sends the code and the verifier. The backend adds the App's client secret, asks GitHub for the tokens, and returns them with the username. The backend keeps no token and no code. It also renews tokens.

For the code exchange and the renewal, it refuses any origin that is not configured before it calls GitHub. The extension does not call it, so a team needs to allow only its web view's origin.

## Key Invariants

1. The code exchange and the renewal refuse every origin that is not configured. The two terminal requests have their own rule: they refuse every browser origin.
2. The exchange keeps no token and no code.

## Integration Points

- [github-sign-in](github-sign-in.md) — the sign-in flow sends its code and verifier here and receives the tokens and username.
- [backend-settings](backend-settings.md) — on AWS, the exchange reads its client secret, client ID, return addresses and origins from two of the three secret stores.
- [terminal-sign-in](terminal-sign-in.md) — terminal tools do not use the exchange. They renew with GitHub, and the two terminal requests refuse every browser origin.

## Decision Log

### 2026-12-05 — #171 — split from github-sign-in
The extension's sign-in changes pushed github-sign-in past the word cap. The backend's side of sign-in loads on its own, so it has this page. The extension stopped calling the backend, so its origin is no longer needed in the allowed list, and leaving an old entry does no harm. Refuted alternative: none.

### 2026-12-24 — #362 — The origin rule names the requests it covers
The backend now also answers two terminal requests, the save and the setup request. A terminal names no origin, so the configured-origins rule could never let it in. Those two requests refuse every browser origin instead, and the token, role and issue checks protect a save. The exchange itself does not change. The new neighbour terminal-sign-in is recorded in this entry: a terminal tool renews with GitHub, never here. Refuted alternative: let the terminal requests also accept the web view's origin. No story needs it, and adding it later is a small change.
