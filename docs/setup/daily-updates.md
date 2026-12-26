# Save a daily update

A daily update records, for one issue and one day, what an engineer did, the next step and the date they expect to
finish it. A program outside a browser, such as a stand-up tool, saves it with one request.

Raiden keeps one update for each issue, engineer and day. A second save for the same three replaces the first one
whole. Nothing from the earlier save is kept. Raiden posts nothing to GitHub and deletes no update because of its age.
The Active Sprint page shows an issue's latest words. It does not show the next step or the ETA.

Raiden records when it receives each update, by its own clock. The tool sends no time.

**Not ready for a team yet.** Do not release or update a deployed backend from a version that has this request until
[#367](https://github.com/sameera/raiden/issues/367) has proved two things against real GitHub: that the role check
works through the read-only App on a private and on a public repository, and that a sign-in renews after its first 8
hours.

## Which issue to name

Name the epic: the first epic above the story you worked on, whether or not that epic is in the sprint. Send the
epic's own repository and number, which can differ from the story's. One update there is enough for all the stories
under it.

Naming a story as well is optional. The Active Sprint page shows the update on the story, and never asks for one.

When an issue has no epic above it, name the issue itself.

The epic's repository decides [who may save](#who-may-save) and [who can read](#who-can-read-an-engineers-words). If
you cannot write to it, you cannot save on the epic.

## Who can read an engineer's words

Who can read updates depends on whether the repository is public:

- On a private or internal repository, anyone who can read the repository on GitHub can read every saved update on an
  issue, with its next step and ETA, however old.
- On a public repository, only its members can read them. A member has the triage role or higher: triage, moderate,
  write, maintain or admin. Members can read every saved update too, with the same details.

The History tab of the issue sheet shows them. Write nothing in an update that those people must not see, about
people, customers or security for example.

They also see when Raiden received each update, so over time they can see when an engineer works.

The read role is not enough on a public repository. GitHub gives that role to every stranger there, so Raiden cannot
tell a stranger from a person who was invited to read. It shuts them all out. If you have the read role and need the
updates, ask for the triage role or, on a personal repository, to be added as a collaborator.

Raiden asks GitHub on each request whether the repository is public and what the person's role is. A person who loses
access reads nothing from the next request on. When a private repository becomes public, people with only the read role
lose access in the same way. Words already on their screen stay until they close the page.

## Sign in

Saving takes a sign-in from your team's [App for terminals](github-app.md#register-a-second-app-for-terminals) and
from nothing else. A web view sign-in, a personal access token and the GitHub command-line tool's sign-in are all
answered with `sign-in-needed`.

The engineer gives the tool only the backend's address. You need no client secret and no personal access token. Send
no `Origin` header on any request to Raiden. Send `accept: application/json` and a form body
(`application/x-www-form-urlencoded`) on each request to GitHub.

**Never approve a code you did not ask for.** Whoever started that sign-in gets to act as you. To end a sign-in, go to
GitHub **Settings → Applications → Authorized GitHub Apps** and choose **Revoke** beside your team's App.

### Once

1. Ask the backend which App to use: `GET /updates/sign-in`. It needs no sign-in and answers
   `{"clientId": "..."}`. It refuses with `saving-not-set-up` when the team has no App for terminals, and with
   `browser-not-accepted` when the request names an `Origin`.
2. Ask GitHub for a code:

   ```text
   POST https://github.com/login/device/code
   client_id=<client ID>
   ```

   GitHub answers `device_code`, `user_code`, `verification_uri`, `expires_in` and `interval`.
3. Show the engineer `user_code` and `verification_uri`. They open the address, type the code and approve. Keep
   `device_code` to yourself.
4. Every `interval` seconds, ask whether they have approved:

   ```text
   POST https://github.com/login/oauth/access_token
   client_id=<client ID>&device_code=<device_code>&grant_type=urn:ietf:params:oauth:grant-type:device_code
   ```

   GitHub answers with `access_token`, `expires_in`, `refresh_token` and `refresh_token_expires_in`, or with `error`:

   | `error` | What to do |
   |---|---|
   | `authorization_pending` | Ask again after `interval` seconds. |
   | `slow_down` | Add 5 seconds to `interval` and ask again. |
   | `expired_token` | The code lapsed. Start again at step 2. |
   | `access_denied` | The engineer refused. Stop. |

5. Keep both tokens on the engineer's machine, where only the engineer can read them.

### Before a save, when the access token has lapsed

The access token lasts 8 hours, so it has usually lapsed by the next day. The renewal token works once and lasts about
6 months. Renew with GitHub itself. Raiden never sees the renewal token.

```text
POST https://github.com/login/oauth/access_token
client_id=<client ID>&grant_type=refresh_token&refresh_token=<refresh_token>
```

- GitHub answers a new pair, and the old pair stops working. Store the new pair before you use the new access token.
- Let only one copy of the tool renew at a time. A second renewal with the same token is refused.
- Start a new sign-in only when GitHub refuses the renewal, with `bad_refresh_token` for example. A network fault or
  a GitHub outage is not a refusal: try again later.

When a save is answered `sign-in-needed`, renew and send it again. If the renewal is refused, sign in again. If a
freshly renewed token is still answered `sign-in-needed`, the tool is using another App's client ID: ask the backend
again and sign in.

## Who may save

Raiden records an update under the GitHub account that the token belongs to. No field in the request names a person, so
you cannot save for anyone else.

That account needs the write, maintain or admin role on the repository. The read and triage roles may not save. Raiden
asks GitHub for the role on every save. The engineer need not be assigned to the issue.

## The request

`POST /updates` on the backend's address, with these headers:

- `content-type: application/json`
- `authorization: Bearer <token>`

Send no `Origin` header. Raiden refuses every request that names one, including one from its own web view.

The body is one JSON object. Raiden ignores fields it does not list here.

| Field | Type | Needed | Rule |
|---|---|---|---|
| `owner` | string | yes | The repository's owner. Letters, digits, `.`, `_` and `-`. |
| `name` | string | yes | The repository's name, with the same characters. |
| `issue` | number | yes | The issue's number in that repository. A whole number from 1 to 2147483647. The issue may be open or closed. |
| `day` | string | yes | The day the update is for, `YYYY-MM-DD`. Send the engineer's local date. It need not be today. |
| `words` | string | unless `noChange` is true | What the engineer says. Only spaces counts as no words. At most 10,000 characters. |
| `nextStep` | string | with `eta` | The next step. At most 10,000 characters. |
| `eta` | string | with `nextStep` | The date the engineer expects to finish the next step, `YYYY-MM-DD`. It may be before `day`. |
| `blocked` | boolean | no | The blocked mark. It does not remove the need for words. |
| `noChange` | boolean | no | The no-change mark: nothing new to report. |

Leave `nextStep` and `eta` out, or send them empty, when there is no next step. A missing or `null` field counts as not
sent. A missing mark is false.

A character is one Unicode code point. Text must be valid Unicode. Raiden never trims, shortens or changes it.

```json
{
    "owner": "acme",
    "name": "widgets",
    "issue": 12,
    "day": "2026-12-24",
    "words": "Wired the save request.\nTests pass.",
    "nextStep": "Write the published page.",
    "eta": "2026-12-28",
    "blocked": false,
    "noChange": false
}
```

## The answer

Raiden answers 200 only after the update is stored. The body is the update it kept, with `engineer`, the GitHub login
it was kept for. `nextStep` and `eta` are empty strings when there is no next step.

```json
{
    "owner": "acme",
    "name": "widgets",
    "issue": 12,
    "day": "2026-12-24",
    "words": "Wired the save request.\nTests pass.",
    "nextStep": "Write the published page.",
    "eta": "2026-12-28",
    "blocked": false,
    "noChange": false,
    "engineer": "octocat"
}
```

## Refusals

A refused request keeps nothing. No other refusal means that a new sign-in is needed. The body holds one reason in `error`, such as `{"error": "sign-in-needed"}`. A wrong
field also names the field: `{"error": "invalid-field", "field": "eta"}`.

Raiden names the first wrong field in the order of the table above. For a next step without an ETA, or an ETA without a
next step, it names the missing one. It reports one wrong field at a time.

| Status | `error` | Meaning | What to do |
|---|---|---|---|
| 503 | `saving-not-set-up` | The backend has no App for terminals, or GitHub rejects its stored settings. | Ask the lead to set it up. |
| 403 | `browser-not-accepted` | The request named an `Origin`. | Send it from outside a browser, with no `Origin` header. |
| 401 | `sign-in-needed` | No token was sent, it expired or was revoked, or your team's App for terminals did not issue it. | Renew, and if GitHub refuses, sign in again. |
| 400 | `unreadable-request` | The body is not a JSON object. | Fix the body. |
| 400 | `invalid-field` | The field named in `field` breaks its rule. | Fix that field. |
| 403 | `repository-unreadable` | The repository does not exist, or this sign-in cannot read it. | Check `owner` and `name`, and the App's installation. |
| 403 | `no-write-access` | The signed-in account lacks write access to the repository. | Ask for the write role there. |
| 404 | `issue-not-found` | The repository has no issue with that number. A pull request is not an issue. | Check `issue`. A transferred issue has a new number. |
| 429 | `rate-limit` | GitHub's rate limit is reached. | Try again later. |
| 502 | `github-unavailable` | GitHub could not be reached or gave an unusable answer. | Try again later. |
| 503 | `store-unavailable` | Raiden could not store the update. | Try again later. |

Sending the same save again is safe: it keeps one record with the same content. It does renew the save time that the
Active Sprint page shows.
