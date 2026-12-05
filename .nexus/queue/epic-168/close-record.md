---
title: "Close Record: A team's web view works inside the Raiden tab"
epic: "#168"
feature: "Project Context"
date: 2026-12-05
nexus_version: 1.26.3
analyze: ran 2026-12-05 @ fce4f9971b2ca8616b5eef2c207d6b525d025489
record: "#180"
record_hash: bfa0f80f8444040acd024a7abb6711d25c4d3a910d9acff2d81922e409c8758c
range:
  - repo: sameera/raiden
    pr: 186
    base: c372b94dca5f8d08ee6215b0e95a3165d877137d
    head: cd080c86f70aa89ca2d7b14aa8dee0eb097ad80f
  - repo: sameera/raiden
    pr: 189
    base: cd080c86f70aa89ca2d7b14aa8dee0eb097ad80f
    head: 914cb5a688871819c38f4eb0a717bac0bad700ad
  - repo: sameera/raiden
    pr: 191
    base: 914cb5a688871819c38f4eb0a717bac0bad700ad
    head: 8f61ae6170180dee305171a03352ec38c4c372c5
story_ranges:
  - story: "#172"
    ranges:
      - { repo: sameera/raiden, pr: 186, base: c372b94dca5f8d08ee6215b0e95a3165d877137d, head: cd080c86f70aa89ca2d7b14aa8dee0eb097ad80f }
  - story: "#173"
    ranges:
      - { repo: sameera/raiden, pr: 189, base: cd080c86f70aa89ca2d7b14aa8dee0eb097ad80f, head: 914cb5a688871819c38f4eb0a717bac0bad700ad }
  - story: "#174"
    ranges:
      - { repo: sameera/raiden, pr: 191, base: 914cb5a688871819c38f4eb0a717bac0bad700ad, head: 8f61ae6170180dee305171a03352ec38c4c372c5 }
landed_check:
  - story: "#172"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 186, result: unchanged }
  - story: "#173"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 189, result: unchanged }
  - story: "#174"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 191, result: unchanged }
waivers:
  - { repo: sameera/raiden, pr: 186, cause: finding, id: F1, severity: high, author: sameera, url: "https://github.com/sameera/raiden/pull/186#issuecomment-7437449379" }
  - { repo: sameera/raiden, pr: 189, cause: finding, id: F1, severity: high, author: sameera, url: "https://github.com/sameera/raiden/pull/189#issuecomment-7437449674" }
---

# Close Record: A team's web view works inside the Raiden tab

## Key Decisions

- **D1 — The web view enters framed mode only when it is not the top-level page (#180).** Framed mode depends on one fact checked at start-up: the web view runs inside a frame. A fragment alone never turns framed mode on. Outside a frame, the fragment is never read. **Why:** The standalone web view must behave exactly as today. If the fragment decided the mode, a link could strip the banner from the standalone web view or force a repository on it. **Refuted alternative:** Turn framed mode on with a marker in the fragment that the extension sets. It is easy to test in a plain tab. It lost because any link could flip the standalone web view into a mode without a repository menu, which breaks the "exactly as before" metric.
- **D2 — The fragment carries the repository and the theme, and this epic owns the format (#180).** The extension sends a theme already resolved to light or dark, never "auto". A fragment change updates the repository context and the theme in place. A missing or malformed repository is treated as no repository. A missing or unknown theme falls back to the system preference. While framed, the web view neither loads nor remembers a repository list. **Why:** The GitHub page already shows the repository, and the extension already resolves GitHub's color mode. A repository list in the frame would cost requests and keep private names in storage for a menu that framed mode hides. #169 writes the fragment, so its format must be fixed here first. **Refuted alternative:** Pass the repository and theme by message from the extension page after load. It avoids parsing the address. It lost because the spike showed the fragment hand-off works without a reload, and a reload of the frame would lose any value that arrived by message. The fragment survives a reload.
- **D3 — Popup sign-in returns to the same return address and relays the code; the frame does the exchange (#180).** The frame keeps the pending attempt and exchanges the code with its own backend. The popup only relays, and posts only to the web view's own origin. The frame accepts a result only if it comes from its own origin, from the popup it opened, and with a state that matches its pending attempt. The pending attempt is used up on the first result, whether it succeeds or fails. **Why:** The browser keeps the frame's storage separate from the popup's, so a sign-in saved in the popup never reaches the frame. The exchange in the frame puts the sign-in where the frame reads it. The backend sees the same origin as today, so its origin check and allowed return addresses do not change, and the GitHub App needs no new callback. **Refuted alternative:** The popup exchanges the code and posts the finished sign-in to the frame. It reuses the existing return handling unchanged. It lost because tokens would cross a window boundary in a message and the popup would hold them in its own storage. Relaying only the one-time code, with the proof value kept in the frame, exposes less.
- **D4 — The frame opens the popup in the same click that starts sign-in (#180).** Sign in opens an empty popup at once, then points it at GitHub when the attempt is ready. If the popup is closed, or never reports back, the Sign in control becomes usable again and the person stays signed out. **Why:** Building an attempt is asynchronous today, and browsers block a popup that opens after an asynchronous step. That would break the first criterion of #172. **Refuted alternative:** none
- **D5 — Framed mode leaves out the banner and repository menu, and the sidebar shows the username and Sign out (#180).** Framed mode uses the shell's existing no-banner path. The sidebar account shows Sign out whenever there is no banner and the host supplies a sign-out step. The extension supplies no sign-out step, so its sidebar does not change. **Why:** The shell already hides the repository menu and shows the sidebar username when there is no banner. The rule keys on "the host supplies a sign-out step", not on "framed", so the shell still knows nothing about the host. **Refuted alternative:** none
- **D6 — In framed mode, Sign out reloads the frame at its own address and keeps the fragment (#180).** The removal steps, the refresh lock and the signed-out marker stay as today. Only the reload address changes in framed mode. Outside a frame, the reload still drops the query and fragment. **Why:** The third criterion of #174 needs the same repository and theme after Sign out. The fragment holds no token or login, so the reason for dropping it, clearing all memory, still holds. **Refuted alternative:** Reset state in place with no reload. The sign-out page already refuted this: one missed piece shows the last person's data.
- **D7 — In framed mode, the theme comes from the fragment (#180).** The frame sets its theme from the fragment and does not follow system-preference changes while the fragment names a theme. **Why:** #173 requires the Raiden tab to match the GitHub page's theme, and the frame cannot read GitHub's color mode itself. **Refuted alternative:** none
- **The popup relays only when the address carries a sign-in return, window.opener exists and its own session storage holds no pending attempt.** (a decision stub the verdict on sameera/raiden#186 confirmed). **Why:** The popup never holds a pending attempt, while the full-page flow always does. **Refuted alternative:** Mark the popup by window name or a query parameter on the return address.
- **A wrong-state result from the own popup consumes the attempt; other origins or windows are ignored.** (a decision stub the verdict on sameera/raiden#186 confirmed). **Why:** D3 says the first result from the popup uses the attempt up, success or failure. **Refuted alternative:** Ignore a wrong state and keep waiting.
- **Fragment syntax is #repo=<owner>/<name>&theme=<light|dark>, parsed with URLSearchParams with strict owner and name characters.** (a decision stub the verdict on sameera/raiden#189 confirmed). **Why:** D2 fixes what the fragment carries but not its syntax; key=value pairs tolerate added or reordered values. **Refuted alternative:** A path-like fragment such as #/owner/name/dark.
- **Framed boot passes banner: undefined and its own repository store.** (a decision stub the verdict on sameera/raiden#189 confirmed). **Why:** D5 names the shell's no-banner path, which already gates the list and remembered repository. **Refuted alternative:** A separate framed flag in the shell.
- **Sidebar Account shows Sign out when it shows the username (no banner) and the controller has a sign-out step.** (a decision stub the verdict on sameera/raiden#191 confirmed). **Why:** D5 keeps the shell host-agnostic; the extension supplies no step so its sidebar is unchanged. **Refuted alternative:** A framed prop on the shell.
- **Framed reload target is the return address plus fragment; location.reload() when it equals the current address, else assign.** (a decision stub the verdict on sameera/raiden#191 confirmed). **Why:** A fragment-only assign is a same-document navigation and would not reload. **Refuted alternative:** Always assign.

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

## Waived Stories

none

## Deferred Scope

none
