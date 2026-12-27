# Pill

A pill states one item's or one sprint's state in a word, with a dot in the state's color.

| Class | State | Words to use |
|---|---|---|
| `rd-pill--brand` | The current sprint, Raiden-owned data; being built | Current sprint, In progress |
| `rd-pill--success` | Done story, met goal; waiting for review | Done, Goal met, In review |
| `rd-pill--attention` | At risk, partly met, `needs-design` | At risk, Partly met |
| `rd-pill--danger` | Blocked, missed | Blocked, Missed |
| `rd-pill--done` | Closed epic, approved decision record; closed issue on Active Sprint | Closed, Approved, Done |
| `rd-pill` (no modifier) | Unplanned, no iteration; not started | Unplanned, To do |

**Consumer provides:** a `<span>` with the state word. The word is required; color alone never carries the state.

**Don't** put more than two pills on one row, or use a pill as a button. The one exception is the `Blocked` pill on the [issue strip](IssueStrip.md), which sits inside a button.
