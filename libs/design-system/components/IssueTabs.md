# Issue tabs

The three views of the Issue View sheet: Overview, Sub-issues and Planning. It sits between the sheet's header and its scrolling content.

## Structure

- `rd-issue-tabs` (`role="tablist"`) holds `rd-issue-tab` buttons (`role="tab"`).
- A tab may carry `rd-issue-tab__count`. `--danger` turns the count red while a blocker is open.
- The Sub-issues panel uses `rd-issue-sheet__subissues` (head, progress) over the `rd-issue-sheet__children` list, or `rd-issue-sheet__empty`.

## The consumer provides

- `aria-selected`, a roving `tabindex`, and Left and Right on the tabs that move selection and focus.
- One visible `role="tabpanel"` at a time.

## Don't

- Don't hide a count of zero: a missing count means the number is not known.
