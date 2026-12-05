## 2026-12-05 — Replace teamManifest with a key-only keyedManifest
- **Choice:** `apps/extension/src/team.ts` becomes `manifest-key.ts` with `keyedManifest(manifest, key)`; the key stays the one build input.
- **Why:** Nothing but the key is left to add to the manifest, so the name "team" was wrong.
- **Refuted alternative:** Inline the key in `build.ts` with no tested function.

## 2026-12-05 — Make the deployment build command importable
- **Choice:** `build-extension.ts` exports `requireExtensionKey` and runs `main` only when it is the entry script.
- **Why:** G8 and G9 need a unit test, and the file used to run on import.
- **Refuted alternative:** Test by spawning the command with a fixture env file.
