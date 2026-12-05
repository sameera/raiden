---
title: "Close Record: One extension build works for every team"
epic: "#171"
feature: "Project Context"
date: 2026-12-05
nexus_version: 1.26.3
analyze: ran 2026-12-05 @ 61ffd863042fea460b9c35cb7a743b886a859ee9
record: "#185"
record_hash: 6a8c728397219021240ab19383b84ca0ca7a7e4469028cb53282ca6679df7d2d
range:
  - repo: sameera/raiden
    pr: 197
    base: 6f29a5f4320d2fe69c5abb885fbde18cc78b7c4e
    head: 7fff7fe4b740a0695b0d3367fd312443425a7c5a
  - repo: sameera/raiden
    pr: 195
    base: 7fff7fe4b740a0695b0d3367fd312443425a7c5a
    head: faf31aca0a503029784458ba30531e81799045ce
  - repo: sameera/raiden
    pr: 196
    base: faf31aca0a503029784458ba30531e81799045ce
    head: d02a704361936447d65f5d5f01fdcdec0606bed3
story_ranges:
  - story: "#181"
    ranges:
      - { repo: sameera/raiden, pr: 195, base: 7fff7fe4b740a0695b0d3367fd312443425a7c5a, head: faf31aca0a503029784458ba30531e81799045ce }
  - story: "#182"
    ranges:
      - { repo: sameera/raiden, pr: 196, base: faf31aca0a503029784458ba30531e81799045ce, head: d02a704361936447d65f5d5f01fdcdec0606bed3 }
  - story: "#183"
    ranges:
      - { repo: sameera/raiden, pr: 197, base: 6f29a5f4320d2fe69c5abb885fbde18cc78b7c4e, head: 7fff7fe4b740a0695b0d3367fd312443425a7c5a }
landed_check:
  - story: "#181"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 195, result: unchanged }
  - story: "#182"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 196, result: unchanged }
  - story: "#183"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 197, result: unchanged }
---

# Close Record: One extension build works for every team

## Key Decisions

- **D1 — The extension build drops the backend address and client ID, and keeps the extension key (#185).** The extension build reads neither value and compiles no team settings into any bundle. The extension key stays as its only input, and it is optional for a local build. The web view build still reads the backend address, client ID and return address. **Why:** The extension no longer calls a backend, so the values have no use there. The key fixes the extension ID, and each team's web view needs that ID to allow framing (#170). **Refuted alternative:** Keep a build-time backend address as a pre-filled first connection. It saves one entry per person. It lost because each team would again need its own build, and the old value is a backend address, not a web view address.
- **D2 — Delete the extension's own sign-in and GitHub-request path completely (#185).** Remove everything in the extension that needs a token: the worker's sign-in, token renewal and GitHub request handling, the browser sign-in window flow, the message relay the Raiden tab used to reach the worker, and the extension-side reader of team settings. If #169 already removed any of it, #181 checks that it is gone. Nothing that needs a token stays disabled in place. **Why:** Once #169 frames the web view, this code is unreachable. Leaving it keeps an unused place for a token and a reason to keep the identity permission. **Refuted alternative:** none
- **D3 — The manifest drops all host permissions and the identity permission (#185).** The only host permission was the team's backend origin, so the host permissions go entirely. The identity permission was used only for the browser sign-in window, so it goes too. Storage stays for the connection map, and the key stays. **Why:** The story's acceptance criterion forbids any permission that only backend sign-in needed. Framing an https page from an extension page needs no host permission. Removing a permission does not prompt the person on update. **Refuted alternative:** none
- **D4 — The deployment build command stops reading the backend address and client ID (#185).** The command builds the extension from no team values. It does not read the backend stack's outputs or the sign-in settings store, and it does not require the backend to be deployed or the settings command to have run. It still fails when the extension key is missing, because a release build needs a stable ID. Its check mode, which the release script runs as a preflight, checks only the key. The command keeps its place and its name, so the release script and the guides keep the same entry point. **Why:** Requiring a deployment to build an artefact that holds nothing from the deployment is a false dependency, and story #183's notes say the command stops reading both values. **Refuted alternative:** Retire the command and have the release script call the plain extension build plus a key check. That removes a command that no longer touches AWS. It lost because it changes the release script's flow and the guides' entry point for no behaviour gain.
- **D5 — The old-data cleanup deletes named old keys on install or update and keeps the connection map (#185).** On the extension's installed event, for both install and update, the worker removes the sign-in record, any pending sign-in attempt, and each preference key the old Raiden tab wrote. It removes them by name and never clears the whole storage area. The cleanup does nothing when none of the keys exists. The engineer takes the exact key list from the code of the last version before #169. **Why:** Story #182 keeps the connection map. Deleting by name protects the map, and any key a later version adds, from being wiped on a future update. **Refuted alternative:** Delete everything except the connection map, gated on the previous version being older than this release. It catches keys nobody listed. It lost because a version gate is one more comparison to get wrong, and a keep-list that a later epic forgets to extend silently deletes new data. Deleting by name fails safe.
- **D6 — The shared sign-in and GitHub client code stays in the shared library (#185).** The shared description of a backend address plus client ID, the shared sign-in steps and the shared GitHub client stay where they are, because the web view uses them. Only the extension-side callers are deleted. The client's rule that it calls only GitHub or the team's configured backend stays as it is. **Why:** The web view still signs in and calls its backend through this code, and #168 builds popup sign-in on it. Moving it into the web app would be a refactor with no change a person can see. **Refuted alternative:** Move the shared sign-in and client code into the web view app now that only it uses them. That shrinks the shared library. It lost because it churns code #168 is changing at the same time, and it shuts out a future second host.
- **D7 — The guides list the backend address and client ID as web view settings and drop the extension's sign-in setup (#185).** The build settings table marks the backend address and client ID as web view only, and the extension key as extension only. The example environment file follows the same split. The GitHub App guide and the AWS guide stop telling administrators to register the extension's return address and to add the extension's origin to the backend's allowed origins. The "Fix the extension ID" section stays and now says why: the team's web view allows framing only by that ID. The AWS guide's extension build steps set no team value. The guides say that a team that already registered the extension's return address and origin may remove both, and one team builds the extension while every team its people use enters that build's ID. **Why:** Story #183 wants no setting the extension ignores. Leaving the extension's return address registered keeps an unused redirect target in each team's GitHub App. **Refuted alternative:** none
- **The AWS guide says the settings command still suggests the extension's return address and origin and the admin may drop them** (a decision stub the verdict on sameera/raiden#197 confirmed). **Why:** #185 leaves the suggestions unchanged **Refuted alternative:** Change infra/src/settings.ts
- **Replace teamManifest with a key-only keyedManifest in manifest-key.ts** (a decision stub the verdict on sameera/raiden#195 confirmed). **Why:** Nothing but the key is left to add to the manifest, so the name 'team' was wrong. **Refuted alternative:** Inline the key in build.ts with no tested function.
- **build-extension.ts exports requireExtensionKey and runs main only as the entry script** (a decision stub the verdict on sameera/raiden#195 confirmed). **Why:** G8 and G9 need a unit test, and the file used to run on import. **Refuted alternative:** Test by spawning the command with a fixture env file.
- **OLD_SIGN_IN_KEYS lists the seven keys the pre-#169 content script and worker wrote, with no pending-attempt key** (a decision stub the verdict on sameera/raiden#196 confirmed). **Why:** The old worker held the pending sign-in attempt in memory only, so it never reached storage. **Refuted alternative:** Add a guessed raiden.signin-pending key; the web view's key of that name lives in its own origin.
- **clearOldSignInData gets the listed keys and calls remove only when some exist** (a decision stub the verdict on sameera/raiden#196 confirmed). **Why:** An empty storage then sees no write (G13). **Refuted alternative:** Call remove with the whole list every time.

## Deviation Rationale

none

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
- G21 — judged

## Waived Stories

none

## Deferred Scope

none
