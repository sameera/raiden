---
title: "Close Record: The Raiden tab shows the web view of the repository's owner"
epic: "#169"
feature: "Project Context"
date: 2026-12-05
nexus_version: 1.26.3
analyze: ran 2026-12-05 @ 58f7974b0a460c80f9fe1d375299de95dd7f9083
record: "#184"
record_hash: e91108f8bdff080861e1358cb94f45d479d9165177b0e80f7bb398118a683c2b
range:
  - repo: sameera/raiden
    pr: 188
    base: 6f1dea2684a1a1c29188d11b840aefcc3a408077
    head: d0e199307e819d53d8cca80d962673eff25b97c9
  - repo: sameera/raiden
    pr: 193
    base: b9a41ec8e9586e706cc3cde5c3e6d3fa5f64d96f
    head: 0ce59be572ae4f37436e5030058a72b495d63fa8
  - repo: sameera/raiden
    pr: 194
    base: 0ce59be572ae4f37436e5030058a72b495d63fa8
    head: 6f29a5f4320d2fe69c5abb885fbde18cc78b7c4e
story_ranges:
  - story: "#177"
    ranges:
      - { repo: sameera/raiden, pr: 188, base: 6f1dea2684a1a1c29188d11b840aefcc3a408077, head: d0e199307e819d53d8cca80d962673eff25b97c9 }
  - story: "#178"
    ranges:
      - { repo: sameera/raiden, pr: 193, base: b9a41ec8e9586e706cc3cde5c3e6d3fa5f64d96f, head: 0ce59be572ae4f37436e5030058a72b495d63fa8 }
  - story: "#179"
    ranges:
      - { repo: sameera/raiden, pr: 194, base: 0ce59be572ae4f37436e5030058a72b495d63fa8, head: 6f29a5f4320d2fe69c5abb885fbde18cc78b7c4e }
landed_check:
  - story: "#177"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 188, result: unchanged }
  - story: "#178"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 193, result: unchanged }
  - story: "#179"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 194, result: unchanged }
---

# Close Record: The Raiden tab shows the web view of the repository's owner

## Key Decisions

- **D1 — The content script frames the frame page and passes only the fragment; the address is chosen inside the extension page (#184).** On the Raiden address, the host places a frame to the frame page with the fragment, and no longer mounts the app. The frame page derives the owner from the fragment's repository, looks up the address itself, and copies the fragment onto the web view unchanged. Nothing outside the extension ever supplies an address. **Why:** Only an owner can be forged from github.com. The worst a forged fragment does is show a web view the person connected for that owner, or the prompt. Copying the fragment unchanged keeps #180 D2 as the only owner of its format. **Refuted alternative:** The content script asks the worker for the address and frames the web view itself. It would remove one frame layer. It lost because the address would cross into the github.com tab, and github.com's frame policy blocks a web view framed directly.
- **D2 — Fragment changes update the web view in place unless the address changes (#184).** The shared page host gives the extension the resolved theme as well as the repository, at mount and on every change to either. The content script rewrites only the fragment. The frame page reloads the web view only when the owner's address differs from the one shown, and otherwise copies the fragment onto it. **Why:** #180 G9 needs repository and theme changes without a reload, and one address may serve several owners. Today the host passes the extension no theme changes at all. **Refuted alternative:** Rebuild the frame on every repository change. It is simpler. It lost because every repository change would reload the web view and throw away its state.
- **D3 — The saved addresses are one local record keyed by the lower-case owner, and storage is closed to content scripts (#184).** The saved addresses are a single record in local extension storage. Each entry holds the owner as typed and one address, and its key is the owner in lower case. The worker sets local storage to extension contexts only, on install and on every start-up. The content script stops reading and writing extension storage, so it holds no preference store. **Why:** Case-insensitive matching and one address per owner follow from the key. One record makes a replace one atomic write. Closing storage to content scripts is the settled boundary, and the spike confirmed it works. **Refuted alternative:** One storage key per owner. Per-key change events would be slightly simpler. It lost because listing needs a scan, and a key prefix is a weaker boundary than one record that the extension owns.
- **D4 — Save validates the owner and address, a replace names the current address first, and Remove deletes only the entry (#184).** The owner must be a valid GitHub owner name. The address must be an absolute URL that uses https, or http on the host name localhost only. It must carry no user name or password, and its fragment is dropped. When the typed owner matches an existing key, the page names the current address before Save, and Save overwrites it. Remove deletes the entry and does nothing else. A fixed note next to the list says the person stays signed in and should sign out in the Raiden tab first on a shared computer. **Why:** These are the story's criteria, plus two hardening rules. Dropping credentials and the fragment keeps the saved address from carrying data or clashing with the fragment the extension writes. Only the host name localhost is accepted because the settled wording says only localhost. **Refuted alternative:** none
- **D5 — The open Raiden tab reacts to changes in the saved addresses (#184).** The frame page subscribes to changes to the saved addresses. When the entry for its current owner is added, replaced or removed, it repeats the lookup. It then shows the new web view, or the prompt again. **Why:** #179 needs the open tab to follow a save with no reload by hand. Extension pages receive storage change events across tabs directly, so no messaging is needed. **Refuted alternative:** Repeat the lookup when the Raiden tab becomes visible again. It also meets the criterion. It lost because it misses the case where both tabs are visible side by side.
- **D6 — Connect opens the settings page in a new tab with the owner hint; the toolbar action and the options entry open the same page (#184).** The Connect button opens the settings page in a new tab, with the owner hint in the page's address, through the extension's own tab call, which needs no new permission. The settings page fills the owner field from the hint and never saves on load. A toolbar action with no popup opens the settings page, and the settings page is also the extension's options page. The settings page is not reachable from github.com. **Why:** The owner is known when Connect is pressed, so the person enters one value. Because github.com can neither load nor open the settings page (the spike confirmed it), the person enters addresses only where github.com has no reach. A forged hint can at worst put a wrong owner in the field, and the person still has to type an address and press Save. **Refuted alternative:** Pass the owner through the worker in a pending-connect message. It lost because it adds state and lifetime handling for no security gain.
- **D7 — This epic stops mounting the extension's own pages in the Raiden tab; #171 removes the unused sign-in code (#184).** #178 removes the in-page app mount, its on-demand bundle load and the content script's storage use. The worker's sign-in and GitHub-request handlers, the identity permission, the build values and the team manifest additions stay unused until #171 removes them. **Why:** The Raiden tab must show the framed web view, and extension storage cannot close to content scripts while the content script still mounts the app with a storage-backed preference store. Removing the sign-in machinery is #171's scope. **Refuted alternative:** Keep the extension's own pages as a fallback when no owner is connected. It lost because the epic replaces that case with the prompt, and keeping the mount blocks D3.
- **D8 — The manifest grows by one page github.com may load, one toolbar action and one options page, and no host permission (#184).** The frame page and its script become web-accessible to github.com only. The manifest gains a toolbar action with no popup and registers the settings page as the options page. It gains no host permission and its content security policy does not change, because an extension page may frame any https or localhost address by default. **Why:** These are the smallest changes that open each needed path. A host permission for each team would make one shared build impossible, which #171 depends on. **Refuted alternative:** none
- **Content script preference store fails soft once storage is closed** (a decision stub the verdict on sameera/raiden#188 confirmed). **Why:** Without it the Raiden tab's app mount rejects between #177 and #178 **Refuted alternative:** Move the access-level call to #178
- **options_page, page code in apps/extension, rules in libs/shared** (a decision stub the verdict on sameera/raiden#188 confirmed). **Why:** D6 wants a tab and the page is extension-only while the rules are host-agnostic **Refuted alternative:** options_ui; page in libs/app
- **Fragment writer in libs/shared beside the web view's reader** (a decision stub the verdict on sameera/raiden#193 confirmed). **Why:** Apps must not import from each other **Refuted alternative:** Import parseFragment from apps/web
- **The page host passes the theme to the runtime as a third argument and tracks it on the host** (a decision stub the verdict on sameera/raiden#193 confirmed). **Why:** One change signal for both values **Refuted alternative:** A separate setTheme method
- **Frame page shows nothing for an owner with no address until #179** (a decision stub the verdict on sameera/raiden#193 confirmed). **Why:** The prompt belongs to #179 **Refuted alternative:** A placeholder prompt
- **Only the app mount goes; gateway.ts, port.ts and the worker handlers stay** (a decision stub the verdict on sameera/raiden#193 confirmed). **Why:** D7 leaves the rest to #171 **Refuted alternative:** Remove them now
- **Connect uses chrome.tabs.create; the toolbar uses openOptionsPage** (a decision stub the verdict on sameera/raiden#194 confirmed). **Why:** Neither needs the tabs permission, and openOptionsPage reuses an open settings tab **Refuted alternative:** window.open from the frame page
- **AddressStore.watch wraps storage.onChanged and the page re-reads the whole record** (a decision stub the verdict on sameera/raiden#194 confirmed). **Why:** Covers add, replace and remove without diffing **Refuted alternative:** Reading the changed value from the event
- **Nothing renders until the first read finishes** (a decision stub the verdict on sameera/raiden#194 confirmed). **Why:** Avoids a prompt that flashes for a connected owner **Refuted alternative:** Show the prompt first

## Deviation Rationale

- **Departs from record #184 R1 — sameera/raiden#193 DV1.** R1 says #178 tests that a content script's read and write are refused (G11). The tests added check source files for storage code and check the worker's access-level call; none runs a browser that refuses a content script's storage access. **Why:** the repo has no real-browser harness and jsdom cannot enforce chrome.storage access levels; source-level tests prove the content script holds no storage code and the worker calls setAccessLevel. The refusal itself is a manual real-Chrome check, tracked with the epic's other manual checks. **Accepted by:** @sameera (https://github.com/sameera/raiden/pull/193#issuecomment-7437491627)

## Guarantee Evidence

- G1 — judged
- G2 — judged
- G3 — judged
- G4 — judged
- G5 — judged
- G6 — judged
- G7 — judged
- G8 — judged
- G9 — judged
- G10 — judged
- G11 — judged
- G12 — judged
- G13 — judged
- G14 — judged
- G15 — judged
- G16 — judged
- G17 — judged
- G18 — judged
- G19 — judged
- G20 — judged

## Waived Stories

none

## Deferred Scope

none
