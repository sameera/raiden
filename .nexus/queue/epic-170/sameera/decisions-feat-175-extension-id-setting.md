## 2026-12-05 — Extension ID lives in the sign-in settings store
- **Choice:** Add an `extensionId` field ("" when blank) to the sign-in settings JSON; the production env file key is `RAIDEN_EXTENSION_ID`. Malformed IDs (not 32 letters a-p) are refused.
- **Why:** The web view update already reads that store without touching the client secret; the ID goes into a response header, so it is validated.
- **Refuted alternative:** A third store or a CDK context value kept on disk; both add a place that can go stale.
