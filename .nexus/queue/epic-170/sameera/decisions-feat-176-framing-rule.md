## 2026-12-05 — Framing rule as a CloudFront response headers policy, ID passed through the deploy environment
- **Choice:** A `ResponseHeadersPolicy` on the distribution sends only `Content-Security-Policy: frame-ancestors ...` (override on). The web update reads `extensionId` from the sign-in settings store and passes it to the web stack through `RAIDEN_EXTENSION_ID`, which `runCdk` always sets, blank by default.
- **Why:** The header is sent on every response without changing the stored files or their cache headers, and a shell value of the same name cannot reach the stack.
- **Refuted alternative:** Set the header as S3 object metadata at upload; it would change file hashes and upload paths and leave the rule unapplied until files change.

## 2026-12-05 — Existing "no response headers policy" test narrowed
- **Choice:** The test that required zero response headers policies now requires exactly one that sets the framing header alone and no cache header.
- **Why:** The test guarded the browser's own Cache-Control reaching the browser; the new policy leaves that intact.
- **Refuted alternative:** none
