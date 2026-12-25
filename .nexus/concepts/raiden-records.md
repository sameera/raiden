---
title: Raiden Repository Records
aliases: [raiden records, repository partition, planning partition, updates partition, origin marker]
touches: [grooming-sync, daily-updates, daily-update-reading]
last_updated_by: "#363"
status: active
verification: verified
---

# Raiden Repository Records

Raiden's backend keeps its own records for each repository in one table. A repository has one partition for its planning records and a second partition for its daily updates.

## How It Works

The planning partition holds the repository's milestones, sprints, goals, objectives, assignments, orders and saved choices. The records the sync works with are held in one partition per repository, keyed by GitHub's permanent identity for the repository. Daily updates are held in a second partition per repository, which the sync never reads or writes. The second partition is keyed by the same identity.

Each milestone and sprint record is marked as synced from GitHub or as Raiden-owned. The mark tells the sync which records it may change.

A page that shows daily updates must read them separately, because no planning answer carries them.

## Key Invariants

1. A repository's records, daily updates included, stay reachable after a rename or a transfer.
2. No sync and no planning request reads, changes or returns a daily update.
3. Every milestone and sprint record says whether it is synced from GitHub or Raiden-owned.

## Integration Points

- [grooming-sync](grooming-sync.md) — the sync updates the synced records in the planning partition and returns that partition's planning records.
- [daily-updates](daily-updates.md) — each saved update is one record in the updates partition.
- [daily-update-reading](daily-update-reading.md) — that read returns updates from the second partition, apart from every planning request.

## Decision Log

### 2026-12-24 — #362 — split from grooming-sync
Daily updates get their own partition for each repository. Every planning request reads the whole planning partition, and updates grow every day. The record estimates about 4.6 MB a year for 10 engineers, and the table returns at most 1 MB per read, so each planning request would need about five more reads after a year. Refuted alternative: keep updates in the planning partition, as the project standard said. It keeps one place per repository, but every Grooming load and goal save would slow down as updates pile up. The second partition pushed grooming-sync past the word cap, so where Raiden keeps its records has its own page. A task that adds a kind of record loads this page, and a task about reading GitHub loads grooming-sync.

### 2026-12-25 — #363 — Reciprocal link from daily-update-reading
Raiden's pages now read the updates partition through a request of its own.
