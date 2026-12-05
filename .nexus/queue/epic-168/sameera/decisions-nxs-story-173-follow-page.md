## 2026-12-05 — Fragment syntax is `#repo=<owner>/<name>&theme=<light|dark>`
- **Choice:** Query-string syntax in the fragment (`repo` and `theme` keys), parsed with URLSearchParams. Owner and name must match `[A-Za-z0-9._-]+`, and `.` and `..` are rejected.
- **Why:** D2 fixes what the fragment carries but not its syntax; key=value pairs let #169 add or reorder values without breaking the reader, and unknown theme or malformed repo fall back safely.
- **Refuted alternative:** A path-like fragment such as `#/owner/name/dark`, which is position-dependent and breaks when a value is missing.

## 2026-12-05 — Framed mode passes no banner option, which also removes the repository list
- **Choice:** Framed boot passes `banner: undefined` and its own repository store, so the shell's existing no-banner path hides the banner and menu and loads no list.
- **Why:** D5 names this path, and the shell already gates the list and remembered repository on the banner option.
- **Refuted alternative:** Add a separate "framed" flag to the shell; the shell must not know the host.
