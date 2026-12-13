# Issue trail

The line under the Issue View sheet's header that returns to the issue the lead came from. It shows only when there is one.

## Structure

- `rd-issue-sheet__trail` holds a ghost `rd-btn--sm` that reads `Back`, with a left chevron.
- `rd-ref rd-issue-sheet__trail-ref` follows. It is plain text, not a link.

## The consumer provides

- The button's accessible name, with the full reference and title of the issue it returns to.
- The type icon. Leave it out when the type is not known.

## Don't

- Don't show an empty or disabled Back.
