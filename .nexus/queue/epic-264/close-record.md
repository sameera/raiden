---
title: "Close Record: Roadmap timeline"
epic: "#264"
feature: "Roadmap"
date: 2026-12-11
nexus_version: 1.30.0
analyze: ran 2026-12-11 @ b63581c2e72704260b6126a97a136f40e3f7ed78
record: "#278"
record_hash: 146fe730cf22c8c96b46998d8b1b241969789896fbe28f0b52de72634af0b9e6
range:
  - repo: sameera/raiden
    pr: 279
    base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3
    head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53
story_ranges:
  - story: "#273"
    ranges:
      - { repo: sameera/raiden, pr: 279, base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3, head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53 }
  - story: "#274"
    ranges:
      - { repo: sameera/raiden, pr: 279, base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3, head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53 }
  - story: "#275"
    ranges:
      - { repo: sameera/raiden, pr: 279, base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3, head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53 }
  - story: "#276"
    ranges:
      - { repo: sameera/raiden, pr: 279, base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3, head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53 }
  - story: "#277"
    ranges:
      - { repo: sameera/raiden, pr: 279, base: c2d7cd72a9bcec7a7d61f66bff09825604e55fc3, head: dab9c77f9baedb08c0c8623ed3a6ca4be2b46b53 }
landed_check:
  - story: "#273"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 279, result: unchanged }
  - story: "#274"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 279, result: unchanged }
  - story: "#275"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 279, result: unchanged }
  - story: "#276"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 279, result: unchanged }
  - story: "#277"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 279, result: unchanged }
---

# Close Record: Roadmap timeline

## Key Decisions

- **D1 — The Timeline shows milestones and sprints only, never issues, and only reads (#278).** The page shows milestones, sprints, sprint goals and objectives. It never shows issues and offers no edit. Every change happens in Grooming or in GitHub. **Why:** Initiative #262 and design revision 6 settled this. The page answers "which objectives does the team deliver, and when". Issue delivery is already tracked in Grooming, and a second place to edit goals or objectives would need its own save queue and role checks, which Grooming already has. **Refuted alternative:** none
- **D2 — The Timeline loads through the existing Grooming sync each time it opens, with no cache of its own (#278).** The page runs the existing load for the current repository on open, on Try again and on a repository change. It adds no backend request and does not read or write Grooming's in-memory load or saved copy. Failures use Grooming's message for each cause. **Why:** Success metric 2 needs the same milestones and sprints that Grooming places, and the load is the only source of them; it also returns goals and objectives in the same answer, so there is no separate read and no extra failure path. Reusing Grooming's caches would tie the Timeline to Grooming's unsaved-edit overlay and its backlog-bound saved copy. **Refuted alternative:** A read-only backend request that returns the stored records without refreshing them would keep the old metric 3 wording true. It lost because the Timeline would show stale GitHub data, such as a due date changed in GitHub, until someone opened Grooming, and it adds a request and a failure path.
- **D3 — The load reads each milestone's close date and returns it with the milestone (#278).** The load asks GitHub for the close date beside the due date and state, keeps it on the synced milestone record, compares it on each load, and returns it. **Why:** #276 needs the close date and nothing reads it today. The load already reads every closed milestone, so this adds a field, not a request. Keeping it on the synced record keeps the rule that a create writes the same synced record as a load. **Refuted alternative:** The page reads close dates from GitHub itself. That needs no backend change. It lost because a second read on load adds a request and a failure path with no benefit, the reasoning the grooming-sync page records.
- **D4 — One shared placement rule; a closed milestone takes only the sprints that started by its close date; the switch only hides (#278).** Grooming and the Timeline use one placement rule, not two copies. Grooming's candidates stay open dated milestones only. The Timeline also counts a closed dated milestone, but only for a sprint that starts on or before its close date. Placement does not depend on the switch. The switch is off each time the page opens and is not stored. **Why:** Metric 2 can only hold if both pages run the same rule. #276 says the sprint blocks under hidden delivered milestones hide, so closed milestones must take sprints even with the switch off. The close-date cutoff stops a milestone delivered early from taking the current and future sprints, which the default switch state would then hide; that is the fault Grooming removed in #226. With the switch off, every shown sprint is under the same milestone as in Grooming, because every extra Timeline candidate is closed. **Refuted alternative:** Placement follows the switch, so off means open milestones only. Grooming parity would then be exact with nothing hidden. It lost because toggling the switch would move sprints between milestones, and it contradicts #276's statement that the sprint blocks placed under closed milestones are hidden.
- **D5 — The axis is one equal-width column per sprint, centred on an anchor sprint, with a nine-sprint range (#278).** Columns are sprints in start-date order, not a calendar scale. The range is up to three sprints before the anchor sprint, the anchor, and up to five after. The anchor is the current sprint, else the next sprint, else the last sprint. The today line sits inside the current column at today's share of its days, else at the next column's left edge. The sprint lane shows the goal and the truncated ranked objectives. **Why:** The story asks for one column per sprint. Raiden sprints may overlap and may have gaps, as the raiden-sprints page allows, so a calendar scale cannot give each sprint its own column. Sprint columns keep milestone spans aligned with them. The fallback anchor keeps the axis usable between sprints and after the last one. **Refuted alternative:** A calendar-proportional axis, as many roadmap tools use. It lost because overlapping sprints would share horizontal space, and one column per sprint could not hold.
- **D6 — Milestone status uses a fixed order: Overdue, In progress, Next, Planned; closed milestones show Delivered (#278).** Overdue with days when today is after the due date; else In progress when the milestone holds the current sprint; else Next when it is the earliest-due open milestone due on or after today that is not In progress; else Planned. Delivered shows the close date and the days before or after the due date. **Why:** The story lists the statuses but not which wins when two apply, such as an overdue milestone that holds the current sprint, nor what Next means when there is no current sprint. Defining Next by due date gives exactly one Next in every case, including milestones that hold no sprints. **Refuted alternative:** The design's rule, the first open milestone whose first sprint comes after the current sprint. It lost because it has no answer when there is no current sprint, and it never marks a milestone with no sprints as Next.
- **D7 — Every open dated milestone shows somewhere: on the lane or in the off-axis list (#278).** An open dated milestone that holds no sprint column in the axis range is listed below the axis with its title, status and due date, beside the no-due-date list. The empty state shows when no open milestone has a due date, or when the repository has no sprints. Open Grooming selects Grooming without changing the address. **Why:** Metric 1 promises the status and due date of every dated open milestone. The lane only draws milestones that hold a column in range, so an overdue milestone whose sprints scrolled off the axis would vanish, and that is the milestone a lead most needs to see. Closed milestones are hidden by default, so they do not keep the empty state away. **Refuted alternative:** Narrow metric 1 to every dated open milestone on the axis. It is cheaper. It lost because it hides overdue milestones.
- **D8 — Cards are a page-level hover-and-focus panel; every shown block is a Tab stop; a milestone block is a link (#278).** The card belongs to the Timeline and is not a design-system control. It never takes focus and is the block's accessible description. It stays open while the pointer is on the block or the card. Tab goes left to right, each milestone before its sprints. Every shown sprint block is a stop, empty ones included, which departs from design revision 6 because the story says "every sprint block". A milestone click opens its GitHub page under Grooming's link rules. **Why:** A card that closes when the pointer moves onto it fails readers who use magnification. Keeping each milestone before its sprints matches Grooming's header-before-band order and the narrow list's order. Only the Timeline needs this panel, so the raiden-app-shell page's invariant 2 does not put it in the design system. **Refuted alternative:** Reuse the design-system tooltip. It lost because that tooltip is hidden from assistive technology and never catches the pointer, as the raiden-sidebar page's invariant 5 records; both are wrong for multi-line content that must be read.
- **D9 — Below 760 pixels of window width, a list from the same loaded data replaces the axis (#278).** The breakpoint is the window width, the same 760 pixels as the sidebar overlay. The list is built from the loaded answer with no new load. It shows open dated milestones in due order with their sprints from the axis range, then the "No milestone" sprints, then milestones with no due date. It has no delivered switch, because it shows open milestones only. **Why:** The story names the window width. Using the same sprint range means crossing the breakpoint never changes what data is shown. Without the "No milestone" group, the sprints after the last due date would be missing below 760 pixels. **Refuted alternative:** A container-width breakpoint, like Grooming's band stacking. It lost because the story names the window, and the sidebar's breakpoint is window-based and overlays the page below 760 pixels.
- **Grooming's placeSprints calls the placement function in timelinelogic.ts, which the Timeline also uses.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** D4 requires one rule, not two copies, so the pages cannot drift apart. **Refuted alternative:** Copy the rule into the Timeline and test that both agree.
- **The goal and objectives sit in a separate lane below the sprint name and date lane, as one block per column.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** The lane reuses the axis grid, so blocks align with columns and the No milestone block aligns with the milestone lane. **Refuted alternative:** Put the goal and objectives inside the existing column element.
- **The milestone block is a native anchor, and all blocks sit in one grid with explicit rows, so DOM order follows Tab order.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** ExternalLink takes no style or data attributes, and the three lanes put every milestone ahead of every sprint in the DOM. **Refuted alternative:** Positive tabindex values on the existing lanes.
- **The synced milestone record keeps GitHub's closedAt moment in a closed attribute, empty when open; the page turns it into a local calendar day.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** The record says the page shows the close date as a local day, and a stored day could not be converted back. **Refuted alternative:** Store only the UTC day.
- **placement takes a withClosed flag for the Timeline, and layout's showDelivered argument only hides blocks.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** Grooming keeps the default, so its candidates stay open-only, and the switch can never move a sprint. **Refuted alternative:** Run placement again when the switch changes.
- **narrowList builds the list from placement and the axis range, and the page picks list or axis from window.innerWidth and a resize listener.** (a decision stub the verdict on sameera/raiden#279 confirmed). **Why:** One placement and one range feed both views, so crossing 760 pixels never changes the data or the load. **Refuted alternative:** A CSS media query that hides the axis.

## Deviation Rationale

none

## Guarantee Evidence

- G1 — tested
- G2 — tested
- G3 — tested
- G4 — tested
- G5 — judged
- G6 — tested
- G7 — tested
- G8 — tested
- G9 — tested
- G10 — tested
- G11 — tested
- G12 — tested
- G23 — tested
- G13 — tested
- G14 — tested
- G15 — tested
- G21 — tested
- G22 — tested
- G16 — tested
- G17 — tested
- G18 — tested
- G19 — tested
- G20 — tested
- G24 — tested
- G25 — tested
- G26 — tested
- G27 — tested
- G28 — tested
- G29 — tested
- G30 — tested
- G31 — tested
- G32 — tested

## Waived Stories

none

## Deferred Scope

none
