## 2026-12-05 — Content script preferences fail soft instead of being removed
- **Choice:** #177 closes storage to content scripts, so the content script's preference store now catches the rejected calls and reads a preference as unset. #178 removes the store.
- **Why:** Without it the Raiden tab's app mount rejects on its first preference read between #177 and #178.
- **Refuted alternative:** Move the access-level call to #178, which diverges from D3's split ("#177 for the record and the access level").

## 2026-12-05 — Settings page is an `options_page`, built in apps/extension
- **Choice:** `options_page` (opens in a tab) and the page's code in `apps/extension`, with validation and record helpers in `libs/shared/src/owners.ts`.
- **Why:** D6 wants a tab and Connect's new tab shares one page; the page is extension-only, the rules are host-agnostic.
- **Refuted alternative:** `options_ui` embedded in chrome://extensions, which cannot take an owner hint in its address; page in `libs/app`, which is for pages both hosts mount.

## 2026-12-05 — Owner name and address normal form
- **Choice:** Owner is 1 to 39 letters, digits and single hyphens, none at either end. The address is stored as `URL.href` with the fragment dropped, and https on localhost is accepted beside http on localhost.
- **Why:** D4 says "valid GitHub owner name" and "https, or http on localhost only" without the exact rule.
- **Refuted alternative:** Store the address as typed, which would let `https://a.example` and `https://a.example/` count as two addresses in #178's comparison.
