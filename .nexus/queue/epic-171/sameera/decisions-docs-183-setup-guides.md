## 2026-12-05 — Tell admins to drop the settings command's extension suggestions by hand
- **Choice:** The AWS guide says the settings command still suggests the extension's return address and origin and the admin may drop them.
- **Why:** #185 leaves the command's suggestions unchanged (outside the epic), so the guide must not claim otherwise.
- **Refuted alternative:** Change `infra/src/settings.ts` to stop suggesting them; #185 puts that follow-up out of scope.
