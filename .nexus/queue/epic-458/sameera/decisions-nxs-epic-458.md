## 2027-01-02 — No status badge in All Projects sections before #460
- **Choice:** `ActiveList` shows no status badge when it gets no `pulls`; sections pass none and no updates. Epic groups then sort without "In review", so their order can differ from the single-repository page until #460 passes the pull requests.
- **Why:** Pull requests and updates are #460's reads, and a badge computed without them can be wrong.
- **Refuted alternative:** Pass "unread" to show badges from the issue alone.

## 2027-01-02 — A load that was left is stopped at the gateway
- **Choice:** `loadActiveProjects` wraps the gateway so every request after the page is left is rejected unsent.
- **Why:** This covers reads started deep inside the list read without passing a signal through each one.
- **Refuted alternative:** Check for a left load only between repositories and projects.
