## 2026-11-28 — Raiden sprint identity form
- **Choice:** A Raiden sprint's identity is `raiden:` followed by 32 random hex characters, made once by the backend at creation.
- **Why:** Synced identities are `<field>#<iteration>` built from GitHub node IDs, which never hold a colon and always hold a `#`, so the two forms can never collide (D1).
- **Refuted alternative:** A counter-based `raiden#<n>` identity, which needs a read-then-write race guard and shares the `#` separator with synced identities.

## 2026-11-28 — One route for create and edit
- **Choice:** Both sprint writes go to `POST /grooming/sprint`; a body without `id` creates, a body with `id` edits.
- **Why:** The record's Mechanism names one "sprint write" request, and both writes share the origin, token, input and role checks.
- **Refuted alternative:** Separate `/grooming/sprint/create` and `/grooming/sprint/edit` routes, which duplicate the checks for no gain.
