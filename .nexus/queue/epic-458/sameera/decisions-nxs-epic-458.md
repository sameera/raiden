## 2027-01-02 — No status badge in All Projects sections before #460
- **Choice:** `ActiveList` shows no status badge when it gets no `pulls`; sections pass none and no updates. Epic groups then sort without "In review", so their order can differ from the single-repository page until #460 passes the pull requests.
- **Why:** Pull requests and updates are #460's reads, and a badge computed without them can be wrong.
- **Refuted alternative:** Pass "unread" to show badges from the issue alone.

## 2027-01-02 — A load that was left is stopped at the gateway
- **Choice:** `loadActiveProjects` wraps the gateway so every request after the page is left is rejected unsent.
- **Why:** This covers reads started deep inside the list read without passing a signal through each one.
- **Refuted alternative:** Check for a left load only between repositories and projects.

## 2027-01-02 — A section keeps one of the four turns for all its follow-up reads
- **Choice:** `sectionTurns` counts sections, not requests: a section's updates and pull requests share one turn, and a section's Try again waits for a turn like any other read.
- **Why:** The limit is on sections, and a retry that skipped the queue could make a fifth one read.
- **Refuted alternative:** Wait for each group of four sections to finish before starting the next.

## 2027-01-02 — What Try again keeps is a memory object beside the load's answer
- **Choice:** `loadActiveProjects` updates an `ActiveMemory` (shown sections, synced repositories and their access answers) that the page passes to each Try again; it still answers only sections and failed repositories.
- **Why:** A retry must group a recovered repository with the ones that already loaded, without reading them again.
- **Refuted alternative:** Return the synced repositories in the answer and pass the whole previous answer back, as Grooming's `Loaded` does.

## 2027-01-02 — Any section with a reading repository is kept on Try again, also with no issue
- **Choice:** A retry never re-reads a project whose section has a reading repository.
- **Why:** The section already shows the project's sprint, and a second read could only lose it.
- **Refuted alternative:** Hold only sections that list at least one issue.
