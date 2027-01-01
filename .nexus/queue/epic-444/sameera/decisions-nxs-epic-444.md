## 2027-01-01 — How a refusal is read as missing file access (#445)
- **Choice:** A 403 that is not a rate limit, whose `x-accepted-github-permissions` header names `contents` and whose message is "Resource not accessible by integration".
- **Why:** The header lists what the endpoint accepts, so another 403 such as an IP allow list could carry it too; the hand check of record risk R1 has not yet confirmed either value.
- **Refuted alternative:** The header alone, which survives a change of GitHub's message text.

## 2027-01-01 — `POST /features/graph` before any graph exists (#445)
- **Choice:** The route makes the access read and reads the newest commit, then answers `missing-file-access` or `build-due`.
- **Why:** With no kept graph a build is always due, and the commit read is the build's first file read, so the story can answer for file access now.
- **Refuted alternative:** Reader functions only, with no route until #446.
