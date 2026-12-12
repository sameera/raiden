## 2026-12-11 — People and teams read through GraphQL, with a per-team REST fallback
- **Choice:** Collaborators (with full names) and teams (with their repositories in the same request) are read through GraphQL, in pages of 100. If the combined teams read fails for a reason other than a refusal, each team is checked on its own by REST.
- **Why:** REST collaborators carry no full names, and only GraphQL returns a team's repositories in the team request (R3).
- **Refuted alternative:** REST collaborators and a REST access check for every team, which needs one request per team.

## 2026-12-11 — A refused teams read never replaces a copy that has teams
- **Choice:** When a read ends with the teams refused but the stored, unexpired copy holds teams, the copy stays as it was.
- **Why:** G25 says a refused read never replaces a usable copy, and a people-only copy would drop teams the lead had.
- **Refuted alternative:** Always save the people-only result with the teams-missing mark.
