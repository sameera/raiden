# Issue strip

The line between the Issue View sheet's header and its tabs. It says the issue's state, then its parent.

## Structure

- `rd-issue-sheet__meta` holds a state `rd-pill` first: `--success` when open, `--danger` with the word `Blocked` when open with an open blocker, `--done` when closed.
- The `Blocked` pill sits inside a `rd-issue-sheet__blocked` button that opens the Planning tab. The other state pills are not buttons.
- `rd-issue-sheet__parent` follows. It holds `rd-issue-sheet__parent-label` and an `rd-ref` link, or one sentence.
- `--none` draws `Top level · no parent` in subtle text.

## The consumer provides

- The parent's link, type icon and full screen-reader name.
- The action of the `Blocked` button.
- A sentence for a parent that is loading, could not be read or is not visible.

## Don't

- Don't say there is no parent until GitHub has said so.
