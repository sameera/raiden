---
title: Issue Remaining Chart
aliases: [remaining chart, percent remaining, "% remaining", history chart, eta chart, burn-down, dashed eta line]
touches: [issue-history-tab, update-next-steps]
last_updated_by: "#364"
status: active
verification: verified
---

# Issue Remaining Chart

The History tab's chart shows how much of each engineer's step remained on each weekday of the current sprint. Raiden calculates every value from the ETAs in the updates, and nobody types a percentage.

## How It Works

% remaining is the weekdays left until the ETA, divided by the weekdays from the step's first day to that ETA. Neither count includes its starting day. A step started on Monday and moved on Tuesday to Thursday shows 67%. A step shows 100% on its first day.

Only an update moves the line, and it can rise when an ETA moves far enough. A weekend update counts at the next weekday. A new step starts at 100% on the day the old one reaches 0%.

On an open issue, a dashed line runs from the last value to a current ETA still ahead. Fainter ones run to the other ETAs given.

The chart is one stop for the Tab key. Left and Right, or pointing, choose a day. Text under the chart then gives each engineer's step, % remaining and ETA that day, and screen readers hear the same text.

## Key Invariants

1. The chart shows only for an issue known to be in the current sprint that is not an epic and has had an unfinished step since the sprint began.
2. 0% shows only for a step an update ended. An unfinished step never shows less than 1%.
3. The value stays level on a day with no update, on a no-change or Blocked update that names no step, on a no-change update of the same step, and when no weekday is left until the ETA.
4. No solid line runs past today. On a closed issue it stops at the later of the closing day and the last update.
5. Closing an issue never draws its step as finished.
6. Each engineer has a separate line with a marker shape and a name, not colour alone.

## Integration Points

- [issue-history-tab](issue-history-tab.md) — the tab gives the chart its updates, sprint and closing day, and shows no chart when the sprint is not known.
- [update-next-steps](update-next-steps.md) — those rules decide where each line starts and ends.

## Decision Log

### 2026-12-25 — #364 — The chart is calculated from ETAs alone and moves only on an update
A typed percentage is a guess nobody can check, while an ETA is a date that passes or does not. A count of progress days would score people. The formula alone would give 0% on the ETA day of an unfinished step, so the last value holds instead. Refuted alternative: let the line fall a little each weekday, like a burn-down. It would fall on days when nobody reported anything.

- **Weekdays only:** a weekend update waits for Monday's point. Refuted alternative: add a column for that weekend day, which breaks the even spacing that the count relies on.
- **Drawn in the page:** the page already has the sprint, the closing day and the lead's date, and the chart is a few straight lines, so no chart library is used. Refuted alternative: calculate in the backend, where every change to a rule needs a backend release.
- **Unknown closing day:** the lines stop at the last update, because the days after it are not known. Refuted alternative: draw to today, or show no chart.
- **Reading a day:** the values are text on the page, because the design system hides a tooltip from screen readers. Refuted alternative: one Tab stop for each day, which puts ten stops before the updates in a two-week sprint.
- **Accepted costs:** the line shows time left by the engineer's own estimate, not work left, and an overdue step does not look worse each day. Public holidays count as weekdays.
