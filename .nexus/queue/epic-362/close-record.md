---
title: "Close Record: Engineers save daily updates to Raiden"
epic: "#362"
feature: "Active Sprint"
date: 2026-12-24
nexus_version: 1.53.0
analyze: ran 2026-12-24 @ 977efd5fd0ba9ebcc98522b507230d67791a0dfe
record: "#369"
record_hash: 920ebd1b730ab9f9992989a562ab37d926b90ce14f5e0ebe18c184030f668d34
range:
  - repo: sameera/raiden
    pr: 372
    base: ac0e60bbdf1e413604dc5b044f84a4d81b4e2894
    head: 5cc96a873a771595e9eaf7a2346a5a8c703f0163
story_ranges:
  - story: "#365"
    ranges:
      - { repo: sameera/raiden, pr: 372, base: ac0e60bbdf1e413604dc5b044f84a4d81b4e2894, head: 5cc96a873a771595e9eaf7a2346a5a8c703f0163 }
  - story: "#366"
    ranges:
      - { repo: sameera/raiden, pr: 372, base: ac0e60bbdf1e413604dc5b044f84a4d81b4e2894, head: 5cc96a873a771595e9eaf7a2346a5a8c703f0163 }
  - story: "#367"
    ranges:
      - { repo: sameera/raiden, pr: 372, base: ac0e60bbdf1e413604dc5b044f84a4d81b4e2894, head: 5cc96a873a771595e9eaf7a2346a5a8c703f0163 }
landed_check:
  - story: "#365"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 372, result: unchanged }
  - story: "#366"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 372, result: unchanged }
  - story: "#367"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 372, result: unchanged }
---

# Close Record: Engineers save daily updates to Raiden

## Key Decisions

- **D1 — One record per issue, engineer and day, replaced whole (#369).** A record is identified by the repository, issue, day and engineer, with the issue before the day. The repository, issue and engineer are named by GitHub's permanent identities. The engineer's login at the time of the save is kept for display. A second save for the same issue, engineer and day replaces the whole record. Updates stay in Raiden and are not posted to GitHub. **Why:** The epic asks for one update per issue, engineer and day. The identity itself enforces that, even for two saves at the same moment. Whole replacement means nothing from the earlier save survives by accident. A login can be renamed, so the permanent identity is used. Putting the issue first lets the issue history (#364) read one issue alone. Initiative #361 settled that updates are not posted to GitHub. The lead's reason is that updates as comments create too much noise on the GitHub issue page. **Refuted alternative:** Keep every save and show the newest. It keeps a trail of corrections. It lost because the epic says the new update replaces the old one, and every reader would have to pick the newest.
- **D2 — Daily updates get their own partition for each repository (#369).** Updates live in Raiden's existing table, in a second partition per repository, keyed by the same permanent repository identity. This departs from the standard of one partition per repository. **Why:** Every planning request reads the whole planning partition. That includes a goal save, a sprint move and each repository in All Projects. Planning records grow slowly, and updates grow every day. As an estimate, 10 engineers with 3 issues a day make about 6,600 records a year, or about 4.6 MB. The table returns at most 1 MB per read, so after one year each planning request would need about 5 more reads in a row. **Refuted alternative:** Keep updates in the planning partition, as the standard says. It keeps one place per repository. It lost because every Grooming load and goal save would slow down as updates pile up.
- **D3 — Text is kept exactly or refused, up to 10,000 characters (#369).** Raiden never trims, shortens or rewrites the words or the next step. Each may hold up to 10,000 characters. Raiden refuses longer text and text that is not valid Unicode. **Why:** The epic's first success metric is a character-for-character match. The table refuses a record over 400 KB. Without a limit, a very long update would fail as a storage fault, which misleads the engineer. The backend's normal way of reading a request replaces invalid characters silently, so that case must be refused first. **Refuted alternative:** none
- **D4 — Checks cover the form of an update only (#369).** An update needs words or the no-change mark, and words made only of spaces count as no words. The next step and its ETA come together or not at all. The day and the ETA must be real calendar dates. Either mark, both or neither may be set, and a blocked update still needs words unless it also carries the no-change mark. An ETA before the day is accepted, and so is a day that is not today. A refusal names the first wrong field, in the order the published page lists them, and names the missing one of a pair. An update carries no percentage and no count of progress days. **Why:** The epic says Raiden records what it receives and does not judge it. An engineer can be blocked and have nothing new on the same day. Initiative #361 settled that there is no percentage and no count, because the later chart is calculated from the ETAs. **Refuted alternative:** One status with three values: normal, blocked, no change. It rules out odd combinations. It lost because an engineer who is still blocked with nothing new would have to drop one of the two facts.
- **D5 — The engineer is whoever GitHub says the token belongs to (#369).** On every save the backend asks GitHub whose token it is, and records the update under that account. The save request has no field for a person, and Raiden ignores one if it is sent. **Why:** The epic says nobody may put words in another person's mouth. The request cannot change GitHub's answer. The same question also returns the role and the issue, so it costs no extra request. **Refuted alternative:** none
- **D6 — Saving needs the write, maintain or admin role (#369).** On every save the backend asks GitHub, with the engineer's own token, for the engineer's role on the repository. Write, maintain and admin may save. Read, triage and moderate may not. The engineer need not be assigned to the issue. **Why:** The epic requires write access. On a public repository anyone can sign in, and this stops strangers. Asking each time means a removed engineer loses the right at once. **Refuted alternative:** Reuse the maintain-or-admin rule of Raiden's other saves. It keeps one rule. It lost because most engineers do not have those roles.
- **D7 — The issue is named by number, and GitHub confirms it is in the repository (#369).** The request names the repository and the issue number. The backend refuses a number GitHub does not find as an issue there. That covers a missing issue, a pull request and an issue transferred away. Open and closed issues are both accepted. **Why:** The epic says `/dsu` works out the repository and number. The GitHub read that Raiden's backend already uses does not follow a transferred issue. GitHub's other read redirects to the new repository, which would file an update against an issue outside the named one. **Refuted alternative:** The tool sends the issue's permanent identity, as a sprint move does. It fits the existing check. It lost because the tool would need an extra GitHub lookup, and a person following the published page has the number.
- **D8 — The terminal requests serve programs outside a browser only (#369).** The save request and the setup request accept a request that names no browser origin. They refuse one that names any origin, including the web view's own. Raiden's existing requests keep their origin rules. **Why:** Raiden's planning requests refuse a caller with no origin, so a terminal could never use them. An origin rule protects browser users, and a terminal sends no origin. The token, role and issue checks protect a save. No story saves an update from a page. **Refuted alternative:** Accept the web view's origin as well, so a later page could save. It lost because no story needs it, and adding it later is a small change.
- **D9 — Terminal tools sign in with device flow, through a second, read-only GitHub App (#369).** Each team registers a terminal App beside its main App. Device flow is on only for the terminal App. The terminal App has read-only access to repository Issues and Metadata, and no organization permission. It keeps token expiry on, needs no return address and receives no webhooks. The team installs it on every repository where engineers save updates, public ones included. The sign-in asks for no scope. **Why:** The lead chose a second App because a stolen sign-in could then change nothing on GitHub. Issues read-only finds the issue by its number, and Metadata read-only covers the repository. Device flow needs no client secret, no return address and no browser on the same machine. The github-sign-in page refuted device flow for the web view in #39, for three reasons. First, the person must copy a code to a second page. That is still true, but here it happens once, and again only after a long absence or a revoked sign-in. Second, the web view still needs a server. That does not apply, because a terminal can call GitHub's sign-in addresses and a browser page cannot. Third, device codes are easy to phish. That is still true, and the read-only App limits what a stolen sign-in can do. R1 states what remains. **Refuted alternative:** Device flow on the main App. The team registers nothing new and the backend needs no new settings. It lost because a stolen sign-in from a lead could edit issues and organization projects.; A browser sign-in that returns to the engineer's own machine. It is harder to phish. It lost because it needs a browser and a listening port on the machine that runs the tool, which fails over a remote connection.
- **D10 — A save accepts only a sign-in from the terminal App (#369).** Before it uses a token, the backend asks GitHub whether the terminal App issued it, and compares the App that GitHub names. Every other token is refused as a missing sign-in. That includes the web view's token, a personal access token and the GitHub command-line tool's own sign-in. **Why:** Without the check, any program that holds a GitHub token for an engineer could save under that engineer's name. The standards already forbid personal access tokens. Accepting one App keeps one rule and one check. **Refuted alternative:** Also accept the web view's token. A later page could save without a change. It lost because no story needs it, and each save would have to try two Apps.
- **D11 — The terminal App's settings are optional, and its secret gets a store of its own (#369).** The terminal App's client ID joins the existing sign-in settings store. Its client secret goes in a new third store. The settings command asks for the terminal client ID after its existing questions, and a blank answer means no terminal App. With an ID, it asks for the secret at a hidden prompt. The production settings file may supply both. The command refuses one value without the other, and a terminal client ID equal to the main App's, before it writes any store. Without both values, saving is off and says it is not set up, and everything else works as before. A store that cannot be read still makes health fail. A local backend reads two new optional environment values. **Why:** GitHub's App check needs the client ID and client secret of the App that issued the token. The backend reads the existing secret store as one plain value. Putting two secrets there would change its format, and going back to an earlier backend version would then break the web view's sign-in. A third store changes nothing that is already stored. Settings stored before this change still load, because the backend treats a missing field as empty. **Refuted alternative:** Keep both client secrets in the existing store. No new store or right is needed. It lost because of the format change above.
- **D12 — The backend tells a tool which App to sign in with (#369).** The setup request answers the terminal App's client ID, or that saving is not set up. It needs no sign-in and returns nothing else. **Why:** sameera/ripples#51 has the engineer give only the team's Raiden address. The client ID is public. A team that changes its terminal App then has nothing to send to its engineers. **Refuted alternative:** The lead gives each engineer the address and the client ID. Raiden needs no new request. It lost because sameera/ripples#51 asks for the address only, and a copied ID goes stale when the App changes.
- **D13 — The tool renews the sign-in directly with GitHub (#369).** The tool renews with GitHub itself, using the client ID and the renewal token. The backend never sees the renewal token. The published page tells a tool author to renew before a save when the access token has lapsed, to store the new pair before using it, to let only one copy of the tool renew at a time, to keep the tokens where only the engineer can read them, and to start a new sign-in only when GitHub refuses the renewal. **Why:** GitHub requires no client secret to renew a device-flow sign-in. A renewal token lasts about 6 months, so 30 days fits. The lead decided that `sameera/ripples` builds the tool's side. **Refuted alternative:** Renew through Raiden's existing renewal request. The tool would then talk to one address after sign-in. It lost because it sends a six-month token through the backend for no gain, and that request works for the main App only.
- **D14 — Each kind of refusal has its own fixed reason (#369).** Every refusal carries one reason from a fixed list: saving is not set up, browser not accepted, request not readable, a wrong field with its name, sign-in needed, no write access, repository not readable with this sign-in, issue not in this repository, GitHub's rate limit reached, GitHub unavailable, or storage unavailable. "Sign-in needed" covers a missing, expired or revoked sign-in and one from another App, and nothing else. If GitHub rejects the stored terminal App settings themselves, the reason is that saving is not set up. A refusal never repeats the engineer's text or text GitHub sent, and the engineer's text is never logged. **Why:** The tool needs one clear signal to renew or sign in again. A GitHub outage or a wrong setting must not look like a lost sign-in, or engineers would sign in again for nothing. Sending the same save again is safe, because it writes the same record. **Refuted alternative:** Separate reasons for expired, revoked and wrong-App tokens. They would help a tool author. It lost because GitHub's answer does not say which one applies.
- **D15 — One published page describes signing in and saving (#369).** One page in Raiden's setup documentation describes the requests, the fields, their order and limits, the answers, every refusal reason and the sign-in steps. An automated check fails when a refusal reason is missing from it. **Why:** The caller lives in another repository, so its author has only this page. Raiden's setup documentation already describes its requests, and tests already check that documentation. **Refuted alternative:** none
- **D16 — Saving is not deployed until #367 is done (#369).** #365 and #366 may be merged first. No release and no backend update includes them until #367 is done. **Why:** The backend is reachable from the internet. With #365 alone, a stranger could save on a public repository. With #366 but not #367, another program holding an engineer's GitHub token could save as that engineer. Engineers cannot sign in from a terminal before #367, so waiting costs them nothing. **Refuted alternative:** Put the terminal App, its settings and all checks into the first story. Nothing unsafe would ever be merged. It lost because it would put most of the epic into one story.
- **D17 — Updates do not expire in this epic (#369).** Raiden keeps every update. Nothing deletes one by age. **Why:** The lead decided this. Initiative #361 left a 180-day expiry open, and the epic has no expiry story. An expiry can be added later, because each record holds its day. **Refuted alternative:** Delete updates after 180 days. It limits growth and how long personal text is kept. It lost because no story asks for it and the number was never settled.
- **Only an empty next step counts as none; one made of spaces needs an ETA.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** D4 states the only-spaces rule for words only, and text is kept as sent. **Refuted alternative:** Treat a blank next step as none.
- **POST /updates with a flat JSON body, and refusals as error plus field.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** It matches the error key of every existing refusal. **Refuted alternative:** A route under /grooming/.
- **The role refusal comes before the issue refusal, and an unknown role is refused.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** Someone who may not save learns nothing about which issues exist. **Refuted alternative:** Check the issue first.
- **The setup request is GET /updates/sign-in and answers saving-not-set-up when off, also with no sign-in settings at all.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** D14 has no not-found reason, and G20 makes no exception for a backend with no settings. **Refuted alternative:** Keep 404 not found when the main App is unset.
- **In the App check, 404 or another App is sign-in-needed, 401 is saving-not-set-up, and anything else unusable is an outage.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** Only GitHub not knowing the token for the App proves that a sign-in is missing. **Refuted alternative:** Treat 422 as a missing sign-in.
- **The deployment warning stays on the published page until R2 and R3 are proved against real GitHub.** (a decision stub the verdict on sameera/raiden#372 confirmed). **Why:** Neither proof can be made from a checkout. **Refuted alternative:** Drop the warning with this commit.

## Deviation Rationale

none

## Named-Test Results

- G1 — named test passed at the head
- G2 — named test passed at the head
- G3 — named test passed at the head
- G4 — named test passed at the head
- G5 — named test passed at the head
- G6 — named test passed at the head
- G7 — named test passed at the head
- G8 — named test passed at the head
- G9 — named test passed at the head
- G10 — named test passed at the head
- G11 — named test passed at the head
- G12 — named test passed at the head
- G13 — named test passed at the head
- G14 — named test passed at the head
- G15 — named test passed at the head
- G16 — named test passed at the head
- G17 — named test passed at the head
- G18 — named test passed at the head
- G19 — named test passed at the head
- G20 — named test passed at the head
- G21 — named test passed at the head
- G22 — named test passed at the head
- G23 — named test passed at the head
- G24 — named test passed at the head
- G25 — named test passed at the head
- G26 — named test passed at the head
- G27 — named test passed at the head
- G28 — named test passed at the head
- G29 — named test passed at the head
- G30 — named test passed at the head
- G31 — named test passed at the head
- G32 — named test passed at the head
- G33 — named test passed at the head
- G34 — named test passed at the head
- G35 — named test passed at the head
- G36 — named test passed at the head
- G37 — named test passed at the head

## Waived Stories

none

## Deferred Scope

Deferred items filed as epic stub issues:

- #379 — Prove against real GitHub that a terminal sign-in renews after its first 8 hours and that the role check works through the read-only App on a private and a public repository, then remove the "Not ready for a team yet" warning. No team deployment before that.
