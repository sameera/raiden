---
title: Feature Graph Picture
aliases: [graph view, graph layout, graph legend, fit to view, placing items]
touches: [features-page, feature-graph-details]
last_updated_by: "#444"
status: active
verification: verified
---

# Feature Graph Picture

The picture draws the feature graph. Features are rounded squares and concepts are circles, each with its own color. A person can pan, zoom, move items and select an item or a link with the pointer.

## How It Works

An item is bigger when it has more links. A feature link is thicker when more epics are behind it. A legend explains the shapes and sizes, because elsewhere in Raiden a square is a decision record and a circle is a story.

Raiden's own code places the items in short slices, so the page and the panel work before the picture is ready. Each item starts from a fixed place, or from where it last was when a newer graph or a filter changes the picture.

Dragging the background pans. Scrolling zooms at the pointer. Dragging an item moves it. Fit to view shows every visible item. Clicking an item or a link selects it, and clicking the background clears the selection.

The selected or pointed item stays bright with everything its visible links reach, and the rest dims. Pointing also shows a short description of the item or link.

Placing takes longer as items are added: about 4 seconds for 500 items on a busy laptop.

## Key Invariants

1. No two names overlap. The selected or pointed item's name wins, then a feature's, then the one with more links.
2. Names keep one size on screen at every zoom.
3. A window resize or a newer graph keeps the person's pan and zoom once they have moved the view. A changed filter fits the picture again.
4. An item's size counts all its links, also those a filter hides.
5. The page adds no keyboard features. Screen readers get the picture as one labelled image.

## Integration Points

- [features-page](features-page.md) — the page mounts the picture when its graph has items.
- [feature-graph-details](feature-graph-details.md) — a click in the picture selects what the panel shows, and the panel's filters decide which items and links are drawn.

## Decision Log

### 2027-01-01 — #444 — The prototype's picture, placed by Raiden's own code
The lead had seen the prototype and asked for that page. Its placing rules are short, give the same picture and add no library. Two new colors join the design system, because the existing ones already mean something else. The lead removed keyboard features from the epic, so a person without a pointer cannot select a link or pan. Refuted alternatives: a force-layout library, which is much faster above a few hundred items but draws a different picture, and remains the way out past about 500 items; the brand teal and the decision record orange, which add no color but would carry two meanings; selecting links and panning by keyboard, which no story asks for.
