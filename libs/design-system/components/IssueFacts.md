# Issue facts

The label and value rows at the top of the Issue View sheet's Planning tab: Parent, Sprint, Sub-issues and Blocked by.

## Structure

- `rd-issue-facts` (`<dl>`) holds `rd-issue-facts__row` pairs of `<dt>` and `<dd>`.
- `rd-issue-facts__value--danger` draws the number of open blockers.
- `rd-issue-facts__value--success` draws `None open`.

## The consumer provides

- A value for every row, or a sentence saying it is loading, not known or why it failed.
- An issue link for the parent.

## Don't

- Don't put controls in the facts. They are read only.
- Don't state an absence (`Unplanned`, `Nothing`, `None open`) until the answer is known.
