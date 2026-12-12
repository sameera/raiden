# Dependency tree

The Dependencies section under the facts on the Issue View sheet's Planning tab: what blocks the issue and what it blocks, on one trunk.

## Structure

- `rd-issue-deps` holds the heading, the summary line, the tree, `rd-issue-deps__legend` and the `rd-issue-deps__more` disclosure.
- `rd-deps__tree` holds three `rd-deps__group` blocks: blockers, the shown issue, blocked issues.
- `rd-dep-tree--in` is the list above the issue and `rd-dep-tree--out` the list below it.
- `rd-dep-tree__row--open` draws a red solid line, `rd-dep-tree__row--resolved` a done-colour dashed one. A row with neither is muted and solid.
- `rd-dep-tree--open` or `rd-dep-tree--resolved` colours the trunk's run into the issue.
- `rd-dep-node` holds the issue's link and, in `rd-dep-chain`, the names of what blocks it. `rd-dep-node--this` marks the shown issue.

## The consumer provides

- A state word in every node.
- `N more not shown` for a relation that is counted but cannot be listed.
- The same relations inside the disclosure.

## Don't

- Don't measure the nodes or redraw on resize. Each row draws its own line.
- Don't nest a link inside another.
- Don't give the shown issue a glow.
- Don't write an empty line (`Nothing blocks it`) until the total is known to be zero.
