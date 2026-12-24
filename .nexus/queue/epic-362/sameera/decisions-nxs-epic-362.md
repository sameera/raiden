## 2026-12-24 — Sign-in, repository and issue refusals named in #365
- **Choice:** #365 already answers `sign-in-needed`, `repository-unreadable` and `issue-not-found`; role, App and transfer checks stay with #366 and #367.
- **Why:** #365 reads the account and issue to file an update, so those failures need a listed reason that is not an outage (G27).
- **Refuted alternative:** answer `github-unavailable` until #366; it would report a missing sign-in as an outage.

## 2026-12-24 — Only an empty next step counts as none
- **Choice:** `nextStep` of spaces only is a next step and needs an ETA; "only spaces is nothing" applies to words alone.
- **Why:** D4 states that rule for words only, and text is kept as sent.
- **Refuted alternative:** treat a blank next step as none.

## 2026-12-24 — Route and request shape
- **Choice:** `POST /updates`, flat JSON body, refusals as `{"error": reason, "field": name}`.
- **Why:** matches the `error` key of every existing refusal.
- **Refuted alternative:** a route under `/grooming/`; updates are not Grooming data.

## 2026-12-24 — Role refusal comes before the issue refusal
- **Choice:** a caller below write gets `no-write-access` even when the issue number is also wrong; a null role with no GitHub error is refused the same way.
- **Why:** someone who may not save learns nothing about which issues exist, and an unknown role fails closed.
- **Refuted alternative:** check the issue first.

## 2026-12-24 — Setup request is `GET /updates/sign-in`
- **Choice:** `GET /updates/sign-in` answers `{"clientId"}`; off is `503 saving-not-set-up`, also for a backend with no sign-in settings at all (the earlier `404 not found` is gone).
- **Why:** D14's list has no "not found" reason, and G20 makes no exception for a backend with no settings.
- **Refuted alternative:** keep `404 not found` when the main App is unset.

## 2026-12-24 — App check failures
- **Choice:** GitHub's `POST /applications/{client_id}/token`: 404 or another App is `sign-in-needed`, 401 is `saving-not-set-up`, anything else unusable is an outage (422 included).
- **Why:** only GitHub not knowing the token for the App proves a sign-in is missing.
- **Refuted alternative:** treat 422 as a missing sign-in.

## 2026-12-24 — Deployment warning stays on the published page
- **Choice:** the page still says not to deploy, now until R2 and R3 are proved against real GitHub.
- **Why:** neither proof can be made from a checkout, and D16 keeps saving from teams until this story is done.
- **Refuted alternative:** drop the warning with this commit.
