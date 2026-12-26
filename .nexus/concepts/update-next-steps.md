---
title: Update Next Steps
aliases: [next step, running step, unfinished step, step end, eta moved, first eta, eta has passed]
touches: [issue-history-tab, issue-remaining-chart]
last_updated_by: "#364"
status: active
verification: verified
---

# Update Next Steps

A step is one engineer's unbroken run of updates on an issue that name the same next step. Raiden works out the steps from the issue's whole history, and the History tab and its chart use the same steps.

## How It Works

A step starts when an engineer first names it, and carries on while that engineer's updates repeat its text. An update that names a different step ends the old one and starts the new one. An update that names no step ends the running step, unless it is marked no change or Blocked.

An update of the same step can move its ETA. The day list then shows the earlier ETA beside the new one.

On an open issue, the top of the History tab lists each engineer's unfinished step with its latest ETA. It says when that ETA is today or has passed. It gives the first ETA when any update moved the ETA, even if a later one moved it back. The engineer with the newest update comes first, under the GitHub name saved with that update.

## Key Invariants

1. Two updates are about the same step only when their next-step text matches character for character and nothing ended the step between them.
2. A finished step never resumes. An engineer who returns to it starts a new step.
3. A no-change or Blocked update that names no step never ends a step.
4. A step begun before the sprint keeps its real first day and first ETA.
5. An unfinished step has no expiry. It shows at the top until an update ends it or the issue closes.
6. A closed issue names no step at the top.
7. An engineer who changes their GitHub name keeps the same step.

## Integration Points

- [issue-history-tab](issue-history-tab.md) — the tab lists the unfinished steps above the days, and each update shows its step and any moved ETA.
- [issue-remaining-chart](issue-remaining-chart.md) — the chart draws one line for each step and ends it where these rules end the step.

## Decision Log

### 2026-12-25 — #364 — A step ends for good, and a Blocked or no-change update does not end it
On the chart, 0% means finished, and a finished step cannot become unfinished again. So a step that an engineer names again is a new one. Refuted alternative: resume the earlier step, which fits an engineer who switches between two steps but makes the line climb from 0%.

- **Blocked and no change:** a blocked engineer often cannot name a next step, and showing the step as finished would tell the lead the opposite of the truth. The lead confirmed this rule. Refuted alternative: end the step on every update that names none. It is simpler, but a blocked step would read as finished.
- **No expiry:** Raiden cannot tell a finished step from one whose engineer stopped reporting, and a passed ETA is what the lead must follow up. Refuted alternative: drop a step after some weeks, which hides it exactly when nobody works on it.
- **One set of rules:** the list, the top of the tab and the chart read the same steps, so they cannot disagree. Refuted alternative: work the steps out again for the chart.
- **Accepted cost:** a changed word, capital letter or space starts a new step and hides a slip in the ETA.
