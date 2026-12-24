## 2026-12-24 — Store excluded projects, not shown ones
- **Choice:** the preference `excludedProjects` holds `{login, excluded: ["owner/name"]}`; the web sign-out removes it.
- **Why:** a project the person gains later shows in the picker without any write.
- **Refuted alternative:** store the ticked projects.
