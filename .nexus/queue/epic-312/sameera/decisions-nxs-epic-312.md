## 2026-12-19 — Found row renders beside BandRows, not inside the backlog tree
- **Choice:** The found issue stays out of `issues`; each band, carry-over sprint and the side sheet renders a separate `FoundRow` above its `BandRows`.
- **Why:** Counts, order, drag, progress and the saved copy all read `issues`, so keeping it out meets D4 with no per-reader exclusion.
- **Refuted alternative:** add the issue to `issues` with a `found` flag and skip it in every reader.

## 2026-12-19 — Collapsed carry-over band shows only the found row's sprint
- **Choice:** While collapsed, the band renders just the sprint holding the found row; the saved collapse choice is untouched.
- **Why:** The found row must show (G8) without writing the lead's preference.
- **Refuted alternative:** expand the whole carry-over band while the number is in the box.

## 2026-12-19 — Closed look is a check-circle mark beside the recolored type icon
- **Choice:** A closed found row draws its type icon and a separate check-circle mark in `rd-done`; `LiveRef` takes a `closed` flag only `FoundRow` sets.
- **Why:** The icon's shape keeps the type, and the mark's shape and name keep "closed" readable without color.
- **Refuted alternative:** overlay a small badge on the type icon, which hides part of the shape at 18px.

## 2026-12-19 — Network failure told apart inside the lookup only
- **Choice:** The lookup notes a network failure from the gateway's result and names it in its own cause type.
- **Why:** The backlog's causes fold network into "other", and the lookup message must name it.
- **Refuted alternative:** add "network" to the backlog's causes, which changes every backlog, progress and cache message.
