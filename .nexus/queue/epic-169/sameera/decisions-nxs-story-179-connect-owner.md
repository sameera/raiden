## 2026-12-05 — Connect uses `chrome.tabs.create`, the toolbar uses `openOptionsPage`
- **Choice:** The frame page opens the settings page with `chrome.tabs.create` and the owner hint. The toolbar click calls `chrome.runtime.openOptionsPage`, which opens the same page with no owner.
- **Why:** Neither call needs the `tabs` permission, and `openOptionsPage` reuses an open settings tab.
- **Refuted alternative:** `window.open` from the frame page, which the browser can block inside a github.com frame.

## 2026-12-05 — Storage changes reach the frame page through the address store
- **Choice:** `AddressStore.watch` wraps `chrome.storage.onChanged`, filtered to the local area and the saved-addresses key. The frame page re-reads the whole record on each change.
- **Why:** D5 wants the repeat lookup on a change to the owner's entry, and re-reading the one record covers add, replace and remove without diffing.
- **Refuted alternative:** Reading the changed value from the event, which breaks for a record that is removed whole.

## 2026-12-05 — The frame page shows nothing until the first read finishes
- **Choice:** Before the saved addresses load, the page renders neither the prompt nor a frame.
- **Why:** A prompt that flashes and then turns into a web view would invite a click on Connect for an owner that already has an address.
- **Refuted alternative:** Show the prompt first, which flickers for every connected owner.
