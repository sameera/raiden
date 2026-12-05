---
title: "Which backend wins when two connected backends serve the same repository?"
type: interview
status: resolved
blocked_by: [ticket-03-owners-repos-api.md]
origin: none
surface: "settings page: replacing an address"
claimed_by: sameera
claimed_at: 2026-12-05T02:05:25+00:00
resolved_at: 2026-12-05T02:05:26+00:00
---

## Question

When two connected backends both serve one repository, which backend does Raiden use for that repository, and does the person see or choose it? `[asked: "Which backend wins when two serve the same repository"]`

## Why it blocks

The joined repository list cannot be stated until each repository maps to exactly one backend, or until the person is shown the duplicate and asked.

## Evidence

From the session, 2026-12-05:

- The extension no longer has a repository menu. The surface this ticket decides is now the settings page.
- The joined repository list has fallen away, so the repository menu is not affected.

## Resolution

- **Decided:** Each owner has exactly one web view address, so two connections never serve the same repository. Owner names match without regard to letter case. One address may serve several owners. When the person enters an address for an owner that already has one, the settings page names the current address. Saving replaces it.

    ```text
    Owner    [ acme                              ]
    Address  [ https://new.example.com/          ]
    acme now uses https://old.example.com/. Saving replaces it.
                                           [ Save ]
    ```

- **Why:** The stored map allows one address per owner. The person sees the old address before replacing it, so a replacement is never silent.
- **Refuted alternative:** Keep several addresses per owner and ask which to use in the Raiden tab. It would let two teams split one owner's repositories. It lost because the framed web view decision already accepted one backend per owner.
- **Resolved by:** sameera on 2026-12-05. Claude chose this answer. Sameera had asked Claude to use its best judgement and close every ticket. No live interview took place.
