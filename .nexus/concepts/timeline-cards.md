---
title: Timeline Cards
aliases: [timeline card, milestone card, sprint card on the timeline, hover card, timeline tab order, milestone block link]
touches: [roadmap-timeline, grooming-github-links]
last_updated_by: "#264"
status: active
verification: verified
---

# Timeline Cards

On the Timeline, hovering over or focusing a milestone block or a sprint block opens a card with its full detail. The card never takes focus. Tab reaches every shown block from left to right, and a click on a milestone block opens the milestone on GitHub.

## How It Works

A sprint card shows the sprint's name, dates, goal, every objective in rank order, and the milestone it leads to with its due date, or "No milestone". A milestone card shows the description, due date, status, sprint count, and every sprint placed under the milestone, in view or not, each with its goal or else its first objective.

The card opens under its block. It stays open while the pointer is on the block or on the card. It closes on Escape, when the pointer leaves both, when focus leaves the block, or when the axis scrolls. The card holds nothing interactive, and its text is the block's accessible description.

Tab moves left to right, each milestone block before the sprint blocks under it. Every shown sprint block is a stop, including one with no goal and no objectives.

A milestone block is a link. A click opens the milestone's GitHub page in a new tab, under Grooming's link rules.

## Key Invariants

1. A card never takes focus.
2. A card stays open while the pointer is on its block or on the card itself.
3. Tab reaches every shown milestone block and every shown sprint block. It reaches no hidden block and not the "No milestone" block.
4. Each milestone block comes before its sprint blocks in Tab order.
5. A card's text is available to assistive technology as its block's description.

## Integration Points

- [roadmap-timeline](roadmap-timeline.md) — the cards open from the Timeline's milestone and sprint blocks and close when its axis scrolls.
- [grooming-github-links](grooming-github-links.md) — a milestone block opens the milestone's GitHub page in a new tab under the same link rules as Grooming's links.

## Decision Log

### 2026-12-11 — #264 — Cards are the Timeline's own hover-and-focus panel
A card that closes when the pointer moves onto it fails readers who use magnification, so the card stays open under the pointer. Only the Timeline needs this panel, so it is not a design-system control. Trade-off: the page owns the card's open, close and position logic. Every shown sprint block is a Tab stop, empty ones included, because the story says every sprint block; this departs from the design mockup. Each milestone comes before its sprints, which matches Grooming's header-before-band order. Refuted alternative: reuse the design-system tooltip. It lost because that tooltip is hidden from assistive technology and never catches the pointer, and both are wrong for multi-line content that must be read.
