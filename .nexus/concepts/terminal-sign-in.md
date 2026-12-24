---
title: Terminal Sign-In
aliases: [device flow, terminal app, app for terminals, second github app, setup request, app check, sign-in needed]
touches: [daily-updates, github-sign-in, sign-in-exchange, backend-settings]
last_updated_by: "#362"
status: active
verification: verified
---

# Terminal Sign-In

An engineer's terminal tool signs in with GitHub's device flow, through a second GitHub App that the team registers only for terminals. The sign-in is used only to save daily updates. The terminal App is read-only, so the sign-in can change nothing on GitHub.

## How It Works

The engineer gives the tool only the backend's address. The tool asks the backend for the terminal App's client ID, then asks GitHub for a short code, with no scope. The engineer types the code on GitHub and approves. The tool keeps the access token and the renewal token on the engineer's machine.

An access token lasts 8 hours. The tool renews it with GitHub, with no client secret. Each renewal token works once and lasts about 6 months. The published page tells a tool to store the new pair before using it, let only one copy renew at a time, and sign in again only when GitHub refuses the renewal.

On each save, the backend asks GitHub whether the terminal App issued the token. If GitHub does not know the token for that App, a sign-in is needed. If GitHub rejects the App's own settings, saving is not set up. Any other unusable answer is an outage or a rate limit.

The App can read repository Issues and Metadata. The team installs it on every repository where engineers save.

## Key Invariants

1. A save refuses every token the terminal App did not issue, including the web view's, a personal access token and the GitHub command-line tool's.
2. The terminal App has no write permission and no organization permission. Only the terminal App has device flow on.
3. Raiden says a sign-in is needed only when it is missing, expired, revoked or from another App.
4. The published steps never ask the engineer for a personal access token or a client secret.
5. The backend never receives the renewal token. It never stores, logs or returns the access token, and sends it only to GitHub.
6. The setup request needs no sign-in, refuses browser pages, and answers the App's client ID and no other setting.
7. Without the terminal App's settings, saving and the setup request answer that saving is not set up, and the rest of Raiden works.

## Integration Points

- [daily-updates](daily-updates.md) — saving a daily update is the only thing this sign-in is for, and each save checks that the terminal App issued the token.
- [github-sign-in](github-sign-in.md) — people sign in to the web view through the main App, which keeps device flow off.
- [sign-in-exchange](sign-in-exchange.md) — the exchange renews web view sign-ins only, and a terminal tool renews with GitHub itself.
- [backend-settings](backend-settings.md) — the stores hold the terminal App's client ID and client secret, and saving stays off without both.

## Decision Log

### 2026-12-24 — #362 — Device flow through a second, read-only GitHub App
The lead chose a second App because a stolen sign-in can then change nothing on GitHub. Device flow needs no client secret, no return address and no browser on the same machine. #39 refuted device flow for the web view. Its reasons weigh less here: the person copies a code once instead of often, a terminal can call GitHub's sign-in addresses directly, and the read-only App limits what a phished code can do. Refuted alternatives: device flow on the main App, where a stolen sign-in from a lead could edit issues and organization projects. A browser sign-in that returns to the engineer's machine, which is harder to phish but fails over a remote connection.

- **App check:** without it, any program holding an engineer's GitHub token could save under that engineer's name. It costs one more GitHub request on each save. Refuted alternative: also accept the web view's token, which no story needs. Only GitHub not knowing the token proves that a sign-in is missing, so other unusable answers count as outages. Refuted alternative: treat GitHub's "unprocessable" answer as a missing sign-in.
- **Setup request:** the tool learns the client ID from the backend, so a team that changes its App has nothing to send to its engineers. Refuted alternative: the lead hands out the client ID, and that copy can go stale. When saving is off, the request answers that it is not set up, even on a backend with no sign-in settings. Refuted alternative: answer not found.
- **Renewal:** the tool renews with GitHub, so a six-month token never passes through the backend. Raiden therefore cannot enforce the goal of 30 days without a new sign-in. The tool in sameera/ripples must build that side. Refuted alternative: renew through Raiden's existing request, which works for the main App only.
- **Accepted risk:** a person can still be tricked into approving someone else's code. The attacker can then read the issues that person can read through the App and save updates as them. If the person has the maintain or admin role, the attacker can also change Raiden's planning records, because Raiden's older requests accept any GitHub sign-in. The setup guide and the published page warn about this and say how to revoke.
