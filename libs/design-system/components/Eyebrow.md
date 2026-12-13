# Eyebrow

The small heading line above a page's title (`rd-eyebrow`). It names the page and the repository, and it is where a repository's Raiden Project indicator sits. Every Raiden page uses it, the unbuilt ones included, so no page draws its own.

## Structure

- `div.rd-eyebrow.rd-text-axis` holds `span.rd-eyebrow__name` (the page name), a ` · ` separator, `span.rd-eyebrow__repo` (`owner/name`), then at most one of the two states below.
- Raiden Project indicator: a [Tooltip](Tooltip.md) with class `rd-eyebrow__mark` around `span.rd-eyebrow__focus[tabindex="0"]` holding an `img` of the Raiden R icon. The image's `alt` and the tooltip both read "Raiden Project".
- Unknown state: `span.rd-eyebrow__unknown[role="status"]` holding a plain sentence and a `Try again` button.

## Behaviour

- The indicator shows only while the repository is known to be on a Raiden Project. While the answer is pending, and when the repository is not on one, its place is empty.
- The icon takes keyboard focus so the tooltip shows without a pointer. It does nothing when clicked, has no close control and cannot be dismissed.
- When Raiden cannot check, the indicator stays hidden and the neutral line says Raiden could not check whether the repository is on a Raiden Project, with `Try again`. The line never says "on" or "not on".
- Once a repository is known to be on, a later failed or "not on" answer does not remove the indicator.

## Consumer provides

- The page name and the repository.
- The icon address. The eyebrow holds no image of its own, so a library never imports from an app. Each host serves the icon from its own address.

## Style

- The icon is `1em` square: the size of the eyebrow's text.
- The unknown line is `rd-fg-muted` text, never `rd-danger`: it reads as information, not as an error.
- Use design-system tokens only. Don't set a color or size by value.

## Don't

- Don't make the indicator a button, a link or a dismissible chip.
- Don't use color alone to say anything: the tooltip and the text alternative carry the meaning.
- Don't draw a page heading line of your own.
