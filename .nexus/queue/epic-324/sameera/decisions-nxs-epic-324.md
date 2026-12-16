## 2026-12-16 — Pin the test clock to Aug 15, 2026 for the app suite
- **Choice:** `libs/app/src/test-setup.ts` fakes `Date` to 2026-08-15 before every test; tests that need another day set their own clock.
- **Why:** Many fixtures use sprint dates before the real today, and an ended sprint's issues now show in the carry-over band instead of the sprint's own band.
- **Refuted alternative:** Edit the dates in 19 test files, or make each test helper read rows from both places.
