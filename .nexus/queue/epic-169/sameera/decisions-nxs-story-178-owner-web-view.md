## 2026-12-05 — The fragment writer lives in libs/shared, beside the web view's own reader
- **Choice:** `writeFragment` and `fragmentRepo` in `libs/shared/src/frame-fragment.ts`, with the same character rules as `apps/web/src/fragment.ts`.
- **Why:** The content script and the frame page both need the format, and apps must not import from each other.
- **Refuted alternative:** Import `parseFragment` from `apps/web`, which the project forbids.

## 2026-12-05 — The page host passes the theme to the runtime and tracks it on the host
- **Choice:** `mount` and `update` take a third argument, the resolved theme. The host records the last repository and theme as attributes and calls `update` when either differs, also while GitHub's tab bar is missing.
- **Why:** D2 needs one change signal for both values, and the existing repository check already worked this way.
- **Refuted alternative:** A separate `setTheme` method, which would let the two values drift apart.

## 2026-12-05 — Frame page shows nothing when the owner has no address
- **Choice:** In this story the frame page renders no frame and no prompt for an owner with no saved address. #179 adds the prompt.
- **Why:** G6 and the prompt belong to #179.
- **Refuted alternative:** A placeholder prompt here, which #179 would replace.

## 2026-12-05 — Dead worker-bound code stays; only the app mount goes
- **Choice:** Remove `app.ts`, its bundle and its web-accessible entries (`app.js`, the font). Keep `gateway.ts` and `port.ts`, the worker handlers and the identity permission.
- **Why:** D7 names the mount, the bundle load and the content script's storage use, and leaves the rest to #171.
- **Refuted alternative:** Remove `gateway.ts` and `port.ts` now, which is #171's scope.

## 2026-12-05 — R1's refusal test is a source-level check, not a browser run
- **Choice:** A test asserts the content script and its runtime hold no extension storage code, and #188's test asserts the worker makes the access-level call. Neither runs a real browser that refuses a content script's read and write.
- **Why:** The unit suite runs in node and jsdom, which cannot enforce `setAccessLevel`.
- **Refuted alternative:** A Chrome-driven test of the built extension, which the repository has no harness for.
