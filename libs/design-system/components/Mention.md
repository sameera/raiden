# Mention

A menu of people and teams (`rd-mention`) that opens under the cursor in a text field when the person types `@` at the start of a word. Focus stays in the field. Use it where a field names a GitHub person or team inside its own text. The objective field on Grooming's sprint card is its first use.

## Structure

- A wrapper `div.rd-mention` (position relative) holds the field and the menu.
- The field is an `input.rd-input[role="combobox"]` with `aria-expanded`, `aria-controls` naming the list and `aria-activedescendant` naming the highlighted entry.
- `div.rd-mention__menu` opens under the cursor: its left edge is at `--rd-mention-x`, the `@`'s place in the field, moved left only as far as keeps the menu inside the field. The field measures that place with a hidden `span.rd-mention__mirror[aria-hidden="true"]` that holds the text before the `@` in the field's font. The menu holds `ul.rd-mention__list[role="listbox"]` of `li.rd-mention__option[role="option"]`, each with `span.rd-mention__handle` and, when there is one, `span.rd-mention__name`.
- `p.rd-mention__status[role="status"]` replaces the list with a message. `p.rd-mention__footer` is the last line.

## Behaviour

- `@` at the start of a word opens the menu. An `@` inside a word, as in an email address, opens none.
- Typing after the `@` narrows the list by handle, name or full name. Teams come before people.
- Up and Down move the highlighted entry (`rd-mention__option--active`). Enter or Tab picks it. A click picks any entry. Escape closes the menu and keeps the text as typed.
- A pick puts `@handle` in the field in place of what was typed after the `@`. The field holds one such token: a second pick replaces it.
- Unlike the [SearchMenu](SearchMenu.md), focus never leaves the field and Tab picks instead of closing.

## States

- The highlighted entry has the `rd-canvas-inset` ground and an `rd-accent` bar at its start.
- Messages: "Loading people and teams" while the first list is read, "No match" when the text matches nothing, and a failure message when the list could not be read.
- The footer says how old the saved list is, or that teams are not available yet.

## Consumer provides

- The entries, the match rule and what a pick does. Behaviour lives in the app library; this part is the look.

## Style

- Width `rd-search-menu-width`; the list stops at `rd-search-menu-height` and scrolls.
- Ground `rd-overlay` with `rd-shadow-overlay`, like the popup menu. Text `rd-fg`; names, messages and the footer `rd-fg-muted`.
- Use design-system tokens only. Don't set a color or size by value.
