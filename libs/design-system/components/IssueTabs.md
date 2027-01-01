# Issue tabs

The five views of the Issue View sheet: Overview, Sub-issues, Planning, History and Comments. It sits between the sheet's header and its scrolling content.

## Structure

- `rd-issue-tabs` (`role="tablist"`) holds `rd-issue-tab` buttons (`role="tab"`).
- The tabs wrap to a second row when the sheet is too narrow for one.
- A tab may carry `rd-issue-tab__count`. `--danger` turns the count red while a blocker is open.
- The Sub-issues panel uses `rd-issue-sheet__subissues` (head, progress) over the `rd-issue-sheet__children` list, or `rd-issue-sheet__empty`.
- The History panel uses `rd-history`: `rd-history__now` (each unfinished step) over one `rd-history__day` per day. `rd-history__note` says "No update" or "No change" for a whole day. Words (`rd-history__words`) and next steps (`rd-history__step`) keep their line breaks and spaces.
- `rd-history__chart` sits above the days: `rd-history__legend` (a marker shape, name and `rd-history__series--0` to `--5` colour for each engineer), `rd-history__plot` (the chart, one Tab stop) and `rd-history__reading` (the chosen day's values, read by screen readers). Solid `rd-history__line` for what happened, dashed `rd-history__eta` to the current ETA and `rd-history__eta--earlier` to earlier ones.
- The Comments panel uses `rd-comments`: `rd-comments__list` of `rd-comments__item`, each with `rd-comments__meta` (`rd-comments__who` and the date), `rd-comments__hidden` for one hidden on GitHub, and `rd-comments__body`, or `rd-comments__empty` when nothing can be shown. `rd-comments__note` sits above and below a list that is not complete. A complete list has `rd-comments__bar` above it (Refresh, and what a refresh is doing). `rd-comments__noimage` is the text in the place of an image that cannot be shown.

## The consumer provides

- `aria-selected`, a roving `tabindex`, and Left and Right on the tabs that move selection and focus.
- One visible `role="tabpanel"` at a time.

## Don't

- Don't hide a count of zero: a missing count means the number is not known.
