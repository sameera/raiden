---
title: Daily Updates
aliases: [daily update, dsu, stand-up update, save request, blocked mark, no-change mark, update refusal]
touches: [terminal-sign-in, raiden-records, daily-update-reading, active-sprint-update-requests]
last_updated_by: "#408"
status: active
verification: verified
---

# Daily Updates

An engineer's terminal tool saves one daily update for each issue, engineer and day, and Raiden's backend keeps it in its own records. An update holds the engineer's words, an optional next step with the date the engineer expects to finish it (its ETA), and an optional blocked or no-change mark. Raiden records when it received each update, the Active Sprint page shows the latest words, and the History tab shows every update.

## How It Works

The tool sends the repository, the issue number, the day and the update. The backend refuses when saving is not set up, a browser origin is named, or the token is missing. It then checks the form, asks GitHub which App issued the token, and asks GitHub for the engineer, their role and the issue. The role is judged before the issue.

An update needs words or the no-change mark, and words made only of spaces count as none. A next step and an ETA come together. The day and ETA must be real dates, but the day need not be today and the ETA may be before it. Words and the next step may each hold 10,000 characters. A refusal names the first wrong field.

The issue may be open or closed, and need not be assigned to the engineer. A pull request or a transferred issue is refused.

Raiden answers with the update it kept, only after storing it. One published setup page describes the request and every refusal, and a test checks that it lists every reason.

## Key Invariants

1. Raiden holds at most one update for an issue, engineer and day. A later save replaces all of it and changes no other record.
2. Raiden keeps text exactly as sent, or refuses it. It never trims, shortens or alters it.
3. An update is recorded under the account GitHub names for the token. Nothing in the request can change that.
4. Raiden saves only after GitHub, asked with the engineer's own token during that save, reports the write, maintain or admin role and finds the issue in the named repository.
5. A refused save keeps nothing and carries exactly one reason from the published list.
6. The engineer's words and next step never appear in a log or a refusal.
7. Saving writes nothing to GitHub, and Raiden deletes no update because of its age.

## Integration Points

- [terminal-sign-in](terminal-sign-in.md) — a save accepts only a sign-in that the team's terminal App issued, and is off until that App is set up.
- [raiden-records](raiden-records.md) — updates are kept in the repository's second partition, apart from its planning records.
- [daily-update-reading](daily-update-reading.md) — Raiden's pages get saved updates here: the latest words with save times, or one issue's whole history with next steps and ETAs.
- [active-sprint-update-requests](active-sprint-update-requests.md) — the published page tells engineers to name the epic, because the epic's heading asks for the update.

## Decision Log

### 2026-12-24 — #362 — One update per issue, engineer and day, saved from a terminal by anyone with write access
Stand-up notes were pasted into chat and lost, so Raiden now keeps them. They are not posted to GitHub, because comments would add too much noise to the issue page. A record is identified by issue, day and engineer, using GitHub's permanent identities, so two saves at the same moment still leave one record. The issue comes first so that an issue's history can be read alone. The login is stored for display and can go out of date. Refuted alternative: keep every save and show the newest. It keeps a trail of corrections, but the epic says the new update replaces the old one.

- **Text:** longer or invalid text is refused, because the promise is a character-for-character match and the table refuses very large records. The limit of 10,000 is a chosen number, not a measured need.
- **Form only:** Raiden records what it receives and does not judge it. There is no percentage and no progress count, because the later chart is calculated from the ETAs. Refuted alternative: one status of normal, blocked or no change. An engineer who is still blocked with nothing new would have to drop one of the two facts. Only an empty next step counts as none, so one made of spaces needs an ETA. Refuted alternative: treat a blank next step as none.
- **Role:** write access is enough, although Raiden's other saves need maintain or admin, because most engineers lack those roles. Refuted alternative: reuse the maintain-or-admin rule. The role refusal comes before the issue refusal, so a person who may not save learns nothing about which issues exist. Refuted alternative: check the issue first.
- **Issue by number:** a person following the published page has the number, and the GitHub read used here does not follow a transferred issue. Refuted alternative: the tool sends the issue's permanent identity, which costs it an extra lookup.
- **No browser:** every request that names an origin is refused, the web view's own included, because no story saves from a page. Refuted alternative: accept the web view's origin. It is a small change to add later.
- **Refusals:** each kind has one fixed reason, so an outage or a wrong setting never looks like a lost sign-in. Refuted alternative: separate reasons for expired, revoked and wrong-App tokens. GitHub's answer does not say which one applies.
- **No expiry:** the lead decided to keep every update. Refuted alternative: delete after 180 days. No story asks for it and the number was never settled.
- **Release:** saving was held back until all three stories were done, because the later ones add the checks that keep strangers and other programs out. The published page still tells teams not to deploy it. #379 must first prove, against real GitHub, the role check through the read-only App and a renewal after 8 hours. Refuted alternative: put every check into the first story, which would hold most of the epic.

### 2026-12-25 — #363 — Saved updates now show in Raiden, with their save time
Updates could be saved but no page showed them. Each save now also keeps the time Raiden received it, and a later save replaces that time with the rest. Refuted alternative: the tool sends the time, which would change every tool.

### 2026-12-25 — #364 — Every saved update now shows, with its next step and ETA
The Active Sprint page shows only the latest words, so a next step and its ETA were saved but shown nowhere. The issue sheet's History tab now shows them for every update. The published page tells engineers so, because they decide from that page what to write. Engineers may write less openly in a next step. Refuted alternative: none.

### 2026-12-26 — #408 — Reciprocal link from active-sprint-update-requests
The published page now says which issue to name. What a save accepts does not change.
