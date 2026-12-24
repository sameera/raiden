# Save a daily update

A daily update records, for one issue and one day, what an engineer did, the next step and the date they expect to
finish it. A program outside a browser, such as a stand-up tool, saves it with one request.

Raiden keeps one update for each issue, engineer and day. A second save for the same three replaces the first one
whole. Nothing from the earlier save is kept. Raiden posts nothing to GitHub and deletes no update because of its age.
No Raiden page shows updates yet, so the answer to a save is how you see what Raiden kept.

**Not ready for a team yet.** Do not release or update a deployed backend from a version that has this request until
[#367](https://github.com/sameera/raiden/issues/367) is done. It adds the check that refuses sign-ins from other
programs.

## Sign in

Terminal sign-in is not built yet ([#367](https://github.com/sameera/raiden/issues/367)). To test against a local
backend, use the GitHub token of a web view sign-in.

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

A refused request keeps nothing. The body holds one reason in `error`, such as `{"error": "sign-in-needed"}`. A wrong
field also names the field: `{"error": "invalid-field", "field": "eta"}`.

Raiden names the first wrong field in the order of the table above. For a next step without an ETA, or an ETA without a
next step, it names the missing one. It reports one wrong field at a time.

| Status | `error` | Meaning | What to do |
|---|---|---|---|
| 404 | `not found` | This backend has no sign-in set up, so it saves no updates. | Ask the lead to set it up. |
| 403 | `browser-not-accepted` | The request named an `Origin`. | Send it from outside a browser, with no `Origin` header. |
| 401 | `sign-in-needed` | No token was sent, or GitHub rejects it because it expired or was revoked. | Sign in again. |
| 400 | `unreadable-request` | The body is not a JSON object. | Fix the body. |
| 400 | `invalid-field` | The field named in `field` breaks its rule. | Fix that field. |
| 403 | `repository-unreadable` | The repository does not exist, or this sign-in cannot read it. | Check `owner` and `name`, and the App's installation. |
| 403 | `no-write-access` | The signed-in account lacks write access to the repository. | Ask for the write role there. |
| 404 | `issue-not-found` | The repository has no issue with that number. A pull request is not an issue. | Check `issue`. A transferred issue has a new number. |
| 429 | `rate-limit` | GitHub's rate limit is reached. | Try again later. |
| 502 | `github-unavailable` | GitHub could not be reached or gave an unusable answer. | Try again later. |
| 503 | `store-unavailable` | Raiden could not store the update. | Try again later. |

Sending the same save again is safe: it writes the same record.
