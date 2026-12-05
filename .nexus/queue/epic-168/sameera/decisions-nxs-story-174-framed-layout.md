## 2026-12-05 — Sidebar Sign out keys on "no banner and the host supplies a sign-out step"
- **Choice:** The sidebar Account shows Sign out when it also shows the username (no banner) and the controller has a sign-out step.
- **Why:** D5 keeps the shell host-agnostic; the extension supplies no step so its sidebar stays unchanged (G16).
- **Refuted alternative:** A "framed" prop on the shell; the shell must not know the host.

## 2026-12-05 — Framed Sign out reloads in place when the address is already the return address plus fragment
- **Choice:** Framed reload target is the return address with the current fragment. If that equals the current address it calls `location.reload()`, otherwise `location.assign(target)`.
- **Why:** Assigning an address that differs only by an identical fragment is a same-document navigation and would not reload, leaving the last person's memory in the page.
- **Refuted alternative:** Always `assign`; it silently skips the reload in the common case.
