## 2026-12-05 — Relay when the load is a return with an opener and no own pending attempt
- **Choice:** The popup relays only when the address carries a sign-in return, window.opener exists and its own session storage holds no pending attempt. Otherwise it runs the full-page return.
- **Why:** The popup never holds a pending attempt (it opens before the attempt is stored), while the full-page flow always does, so the two paths cannot be confused.
- **Refuted alternative:** Mark the popup by window name or a query parameter on the return address; the return address must stay exactly as registered (G3).

## 2026-12-05 — A wrong-state result from the own popup consumes the attempt
- **Choice:** A result from the web view's origin and the opened popup, with a wrong state, ends the attempt as signed out. A result from another origin or another window is ignored and the attempt stays open.
- **Why:** D3 says the first result from the popup uses the attempt up, success or failure.
- **Refuted alternative:** Ignore a wrong state and keep waiting; it leaves the attempt open longer for no gain.
