# Set up the GitHub App for sign-in

Raiden signs users in through a GitHub App that your team registers. Raiden's code asks for no
permission. The permissions come from this registration (D8, G11).

To deploy the backend and the web view to AWS from a terminal, follow [Deploy Raiden to AWS](deploy-aws.md) after you
register the App.

## Register the App

1. In GitHub, go to **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. Set these **repository permissions**:
   - **Issues:** Read and write
   - **Projects:** Read-only
   - **Metadata:** Read-only
   - **Pull requests:** Read-only
   - **Contents:** Read-only

   Contents read-only lets Raiden read a repository's concept pages in `.nexus/concepts/` for the feature graph. It
   lets Raiden change no file. GitHub offers no permission for one folder, so a sign-in through this App can read every
   file that person can read in the repositories where the App is installed, source code included. Raiden itself reads
   only the newest commit, the concept pages and comparisons of two commits. A public repository can be read without
   this permission.

   Pull requests read-only lets the Active Sprint page show that an issue is In review. It lets Raiden change no pull
   request.

   Raiden needs write on Issues only because GitHub has no milestone-only permission: GitHub offers no narrower
   permission for milestones. Raiden uses it only to create milestones. The same access would also let a lead's
   sign-in edit, close, label and comment on issues that the lead can already change in GitHub.
3. Set these two **Organization permissions** entries, and nothing else:
   - **Members:** Read-only
   - **Projects:** Read and write

   Members read-only lets the owner menu list the teams of a repository's organization. Raiden reads the teams in
   the lead's browser with the lead's own sign-in, and never writes them. Without it the menu lists people only.

   Grooming reads sprints from the iterations of a repository's linked project. The repository-level Projects
   permission does not reach a project that an organization owns, so without this one no organization repository
   gets sprints. A project owned by a person stays unreadable to the App.

   Read and write on organization Projects lets a lead's move set an issue's iteration in the linked project, and lets
   a lead add an iteration to that project.

   Raiden makes exactly five writes to GitHub:
   1. add a moved issue to the linked project
   2. set its iteration
   3. clear its iteration
   4. create a milestone
   5. add an iteration to the linked project
4. Grant no other write permission. Read and write on repository Issues and on organization Projects are the only
   write permissions Raiden asks for; it needs no other write permission. Organization members is read-only.
5. Keep **Expire user authorization tokens** turned **on**. Raiden renews tokens itself. A token that never expires is
   worth more to anyone who steals it (R3).
6. Under **Callback URL**, add the web view's return address, for example `https://raiden.your-team.example/`. The
   extension signs in to nothing, so it needs no callback URL.
7. Turn **Webhook** off. Raiden does not use it here.
8. Generate a **client secret**. Give it only to the backend (see below). Never put it in a host build.
9. Keep **Enable Device Flow** turned **off** on this App. Only the [App for terminals](#register-a-second-app-for-terminals) signs in by typed code.

## Fix the extension ID

An unpacked extension gets an ID that depends on its folder. Your team's web view allows framing only by the
extension with one ID, so that ID must not change from build to build (R1).

1. Make a key pair for the extension and keep the private key out of the repository.
2. Put the public key in `RAIDEN_EXTENSION_KEY` in `.env.extension.local` for local builds or `.env.extension.prod` for production builds (copy `.env.extension.example`). Each build needs its file and fails without a key. An exported `RAIDEN_EXTENSION_KEY` takes precedence over the file value.
3. Read the extension ID from `chrome://extensions`. It is now the same on every machine.
4. Enter that ID in your team's settings command (`pnpm aws:settings`). The web view then lets that extension frame it.

By default the extension build holds no team value, so one team can build the extension and share it. It may carry
built-in web view addresses (`RAIDEN_WEB_VIEWS`, below). A build with them is specific to those teams. Every team whose
people use that build enters that build's extension ID in its own settings. A person who uses two teams with one installed
extension can open a team's web view only if that team entered the installed extension's ID.

**Upgrading a deployment set up before the extension stopped signing in.** The extension's return address
(`https://<extension-id>.chromiumapp.org/`) in the App's **Callback URL** list, and `chrome-extension://<extension-id>`
in the backend's allowed origins, are no longer used. You may remove them. Leaving them does no harm.

## Install the App on your repositories

A user token reaches only repositories where the App is **installed**. On any other repository, Raiden gets empty or
"not found" answers. They look like a bug. They are not (R4).

1. Open the App's page and choose **Install App**.
2. Select the organization and the repositories Raiden should read.
3. Users who can see a repository in GitHub then see it in Raiden. Users never see more than GitHub shows them.

When you add a permission to an App that is already installed, GitHub asks each
organization's owner to approve the new permission. It does not apply to an organization until its owner approves.

**Upgrading a deployment set up before the feature graph.** Add the repository **Contents** entry, set to Read-only, on
the main App only. Each organization's owner must approve the new permission. After that, every person must sign out and
sign in again, so their token carries it. While you are there, check that **Pull requests** is Read-only. Nothing else
in the App changes, and no write permission is added. Until then, Raiden answers a request for a private repository's
feature graph with missing file access, and every other page works as before.

**Upgrading a deployment set up before Active Sprint showed status badges.** Add the repository **Pull requests**
entry, set to Read-only. Each organization's owner must approve the new permission. After that, every person must sign
out and sign in again, so their token carries it. Nothing else in the deployment changes, and no write permission is
added. Until then, the Active Sprint badges come from labels, and an issue in review can read In progress, Needs design
or To do.

**Upgrading a deployment set up before the owner menu.** Add the organization **Members** entry, set to Read-only. Each
organization's owner must approve the new permission. After that, every lead must sign out and sign in again, so
their token carries it. Nothing else in the deployment changes, and no write permission is added. Until then, the
owner menu lists people only, and its last line says that teams are not available yet. Raiden checks again each time
the menu opens, so teams appear soon after the owner approves and the lead signs in again. A repository owned by a
personal account lists people only, and needs no approval.

**Upgrading a deployment set up before moves were written to GitHub.** Change the organization **Projects** entry from
Read-only to **Read and write**. Each organization's owner must then approve the new permission. After that, every lead
must sign out and sign in again, so their token carries the new permission. Nothing else in the deployment changes.
Until then, a move into a project sprint fails and the page says the team may need to grant Raiden permission to change
project items.

**Upgrading a deployment set up before Grooming created milestones.** Change the repository **Issues** entry from
Read-only to **Read and write**. Each organization's owner must approve the new permission. After that, every lead must
sign out and sign in again, so their token carries the new permission. Nothing else in the deployment changes. Until
then, GitHub refuses a new milestone.

## Register a second App for terminals

This App is optional. Terminal tools, such as a stand-up tool, sign engineers in through it to [save daily
updates](daily-updates.md). Without it, saving is off and everything else works. It can read issues and can change
nothing on GitHub.

1. Create a second GitHub App beside the first.
2. Set these **repository permissions**, and no other permission. Give it no organization permission:
   - **Issues:** Read-only
   - **Metadata:** Read-only
3. Turn **Enable Device Flow** on.
4. Keep **Expire user authorization tokens** turned **on**.
5. Turn **Webhook** off. It needs no callback URL.
6. Generate a **client secret**. Give it only to the backend. Engineers never need it.
7. Install this App on every repository where engineers save updates, public ones included.
8. Give the backend its client ID and client secret (see below).

**Warn your engineers.** Never approve a code you did not ask for. Someone else can start a sign-in and send you its
code. If you approve it, they hold a sign-in as you: they can read the issues you can read through this App and save
or replace updates in your name. With the maintain or admin role, they can also change Raiden's own planning records.
They can change nothing on GitHub. To end a sign-in, go to GitHub **Settings → Applications → Authorized GitHub Apps**
and choose **Revoke** beside this App.

## Give the backend its settings

**On AWS**, run `pnpm aws:settings`. It uses `RAIDEN_AWS_PROFILE` from `.env.backend.prod` when set (see [Choose the AWS profile](deploy-aws.md#choose-the-aws-profile)). If `.env.backend.prod` has the four required settings below, it offers to use them without asking you to enter them. Otherwise, it asks for them and reads each client secret at a hidden prompt. It stores the settings in AWS Secrets Manager and restarts the backend so it uses them at once. See
[Deploy Raiden to AWS](deploy-aws.md#change-the-settings).

**For a local backend**, the backend keeps no tokens. It needs these environment values:

| Name | Value |
|---|---|
| `GITHUB_CLIENT_ID` | The App's client ID |
| `GITHUB_CLIENT_SECRET` | The App's client secret. It stays in the backend only. |
| `RAIDEN_ALLOWED_REDIRECTS` | Comma-separated return addresses from the step above |
| `RAIDEN_ALLOWED_ORIGINS` | Comma-separated origins: the web view's origin |
| `GITHUB_TERMINAL_CLIENT_ID` | Optional. The client ID of the App for terminals. |
| `GITHUB_TERMINAL_CLIENT_SECRET` | Optional. Its client secret. Without both, saving daily updates is off. |

For local checks, run `go run ./cmd/local` in `backend/` with these set.

If `/auth/exchange` fails, its `reason` field identifies GitHub's safe error category:

| Reason | Check |
|---|---|
| `incorrect_client_credentials` | Confirm the backend client ID and secret belong to the same GitHub App; rebuild the frontend with that client ID. |
| `redirect_uri_mismatch` | Confirm the exact callback URL is registered in the App and matches `RAIDEN_ALLOWED_REDIRECTS` and the frontend return URL. |
| `bad_verification_code` or `invalid_grant` | Start a fresh sign-in; authorization codes can expire or be used only once. |
| `unverified_user_email` | Verify the primary email address on the GitHub account. |

A 502 without a `reason` means GitHub could not be reached or gave an unrecognized response. The backend never returns GitHub's free-form error description, authorization codes, or secrets.

## Deploy the backend's data path

Grooming sends one data request when it opens: `POST /grooming/sync`. The backend reads the repository's sprints and
milestones from GitHub as the signed-in user, updates Raiden's records, and returns them with the sprint goals.

When a lead saves a sprint goal, Grooming sends `POST /grooming/goal`. The backend asks GitHub for the user's role on
the repository and saves the goal only for the maintain or admin role. It writes the goal to Raiden's table only, never
to GitHub.

When a lead adds an objective, the sprint then holds more than one, and it has no goal, Grooming sends the same request
with the goal "(Multiple objectives)" and `ifEmpty`. The backend then keeps any goal the sprint already has.

When a lead of a personal repository clicks the red banner's button, Grooming sends `POST /grooming/switch`. The backend
asks GitHub, as the user, who owns the repository and what role the user has, and saves the choice to manage the
project in Raiden only for a user-account owner and the maintain or admin role. It writes one record to Raiden's table
and nothing to GitHub.

A request for a repository's feature graph is `POST /features/graph`. The backend first asks GitHub, as the user, for
the repository. An opening answers with the kept graph and whether a build is due, and writes nothing. When a build is
due, the page sends a second request. That one reads the repository's concept pages and its feature and epic issues,
and keeps the new graph in Raiden's table. It says when Raiden may not read the repository's files or pull requests.
Neither request writes to GitHub. The backend logs how long each build took, in a line that starts with
`feature graph build ended`.

When a Raiden page opens, the repository changes or someone signs in, the page sends `POST /grooming/choice`. The
backend asks GitHub, as the user, whether the user can read the repository, and answers only whether the repository is on
a Raiden Project. The answer decides the Raiden Project indicator beside the repository name. The request writes nothing
and sends no GitHub project request. If Raiden's records cannot be read, it fails instead of answering "not on".

When the web view opens All Projects, it sends `POST /grooming/records` with the repositories the user can reach. The
backend asks GitHub, as the user and in batches of up to 100, to confirm each one, then reads only the records of the
confirmed repositories. It answers with those that already hold a sprint record. A repository GitHub does not return is
never looked up in Raiden's records. The request writes nothing.

When a lead moves an issue to another sprint, Grooming sends `POST /grooming/move` with the issue's identity and the
target sprint. The backend asks GitHub for the user's role on the repository and for the issue's repository, and saves
the move only for the maintain or admin role and an issue of that repository. In a repository with a linked
project, a move into a project sprint sets the issue's iteration in that project as the lead, adding the issue to the
project first when needed. A move to no sprint, or to a sprint made in Raiden, clears the issue's iteration and never
removes the issue from the project. In a repository with no linked project, the move is written to Raiden's table only.

When a lead reorders a band that is not a project sprint, Grooming sends `POST /grooming/order` with the band and its
rows in order. The backend saves it only for the maintain or admin role, and only for a sprint made in Raiden or the
band of issues with no sprint. It writes the order to Raiden's table only, never to GitHub.

When a lead creates a sprint, Grooming sends `POST /grooming/sprint` with the sprint's name and dates. The backend
asks GitHub for the user's role on the repository and acts only for the maintain or admin role. When the last sync
recorded a linked project that supplies sprints, the backend adds an iteration to the linked project's sprint field as
that user: it reads the field's iterations, sends them back unchanged with the new one, and checks that every earlier
iteration survived. With no recorded linked project, it writes the sprint to Raiden's table only, never to GitHub, and
a later sync never changes or deletes it. When a lead
edits a sprint made in Raiden, Grooming sends the same request with the sprint's identity. The backend changes only that
sprint's name and dates, and refuses an edit of a sprint synced from GitHub.

When a lead creates a milestone, Grooming sends `POST /grooming/milestone` with its title, optional due date and
optional description. The backend asks GitHub for the user's role on the repository and, only for the maintain or admin
role, creates the milestone in GitHub as that user. It then writes the record the next sync would write.

**The table.** The backend keeps Raiden's records in one DynamoDB table. Name it in `RAIDEN_TABLE` (default `raiden`).
It has a string partition key `pk` and a string sort key `sk`, as in `backend/local/table.json`. Each repository's
planning records share one partition, keyed by GitHub's permanent identity for the repository. Daily updates are held in
a second partition per repository, which Grooming never reads or writes. See [Save a daily update](daily-updates.md).
The kept feature graph, built from the repository's concept pages and feature and epic issues, is held in a third
partition per repository, which no Grooming or daily updates request reads or writes.

**What a kept feature graph holds.** The graph holds text from the repository, also for private repositories:

- the title and the whole description of each feature issue
- the title of each epic issue, and whether it is open
- the title, other names, summary and decision history of each concept page

Anyone who can read the repository in GitHub can see this text in Raiden. Anyone who can read the table in AWS can see
it too. Text removed from GitHub can stay in the table until two newer graphs are built, because Raiden also keeps the
graph before the current one. A newer graph is normally built only after a distill pull request merges. When the
repository is deleted or the App is removed from it, no newer graph is built, and the text stays for good unless you
delete it.

**Delete a kept feature graph by hand.** You need the AWS CLI, with credentials that may query and delete items in the
table. The graph's partition key is `graph#` followed by GitHub's permanent number for the repository.

1. Get the repository's number:

   ```sh
   gh api repos/<owner>/<name> --jq .id
   ```

   For a repository that is deleted, list the numbers of all kept graphs instead. Run `gh api repositories/<number>`
   for each one. A "Not Found" answer means that the repository is deleted or that your account cannot read it, so make
   sure which one it is before you delete:

   ```sh
   aws dynamodb scan --table-name raiden --filter-expression "begins_with(pk, :g) AND sk = :c" \
       --expression-attribute-values '{":g":{"S":"graph#"},":c":{"S":"current"}}' --query "Items[].pk.S"
   ```

2. Delete every item of that partition. Use your table's name if it is not `raiden`:

   ```sh
   table=raiden
   id=<number>
   aws dynamodb query --table-name "$table" --consistent-read --key-condition-expression "pk = :pk" \
       --expression-attribute-values "{\":pk\":{\"S\":\"graph#$id\"}}" --query "Items[].[sk.S]" --output text |
   while read -r sk; do
       aws dynamodb delete-item --table-name "$table" --key "{\"pk\":{\"S\":\"graph#$id\"},\"sk\":{\"S\":\"$sk\"}}" </dev/null
   done
   ```

3. Run the `aws dynamodb query` command from step 2 alone. It lists nothing when the graph is gone. If someone opened
   Features meanwhile, it lists the parts of a new graph.

This deletes no planning record and no daily update. Raiden builds a new graph the next time someone opens Features for
that repository, from what GitHub holds then.

**The backend's permission on the table.** Give the Lambda's role these actions on the table, and no others:

| Action | Why |
|---|---|
| `dynamodb:DescribeTable` | The `/health` check |
| `dynamodb:Query` | Reads a repository's records |
| `dynamodb:PutItem` | Writes a synced sprint or milestone, a sprint made in Raiden, a sprint goal, an issue's sprint assignment, a band order, a daily update, or a kept feature graph |
| `dynamodb:DeleteItem` | Deletes a sprint or milestone that GitHub no longer has, a cleared sprint goal, or the parts of an old feature graph |

**The request header.** The browser sends the signed-in user's GitHub token on the data request, in the
`authorization` header. The backend answers the cross-origin preflight for `/grooming/sync`, `/grooming/switch`, `/grooming/choice`, `/grooming/records`, `/grooming/goal`, `/grooming/move`, `/grooming/order`, `/grooming/sprint`, `/grooming/milestone` and `/features/graph` itself, and allows the
`content-type` and `authorization` headers for the origins in `RAIDEN_ALLOWED_ORIGINS` only. If API Gateway handles
CORS for you instead, allow the `authorization` header there too. The backend never stores, logs or returns the token.

**The App's permissions.** The repository **Issues** and organization **Projects** permissions, both read and write, from
the registration steps above.

## Build settings for each host

By default the extension is one shared build. Each team builds its own web view. Set these before `pnpm build`. The web view reads
`.env.frontend.local` or `.env.frontend.prod`; the extension reads `.env.extension.local` or `.env.extension.prod`:

| Name | Used by | Value |
|---|---|---|
| `RAIDEN_GITHUB_CLIENT_ID` | web view only | The App's client ID |
| `RAIDEN_BACKEND_URL` | web view only | The backend's address |
| `RAIDEN_WEB_RETURN_URL` | web view only | The web view's return address |
| `RAIDEN_EXTENSION_KEY` | extension only | The public key from above. It fixes the extension ID. Your team's web view needs that ID to allow framing. |
| `RAIDEN_WEB_VIEWS` | extension only | Optional. Built-in web view addresses as comma-separated `owner=address` pairs, such as `acme=https://raiden.acme.com, octo-org=https://raiden.octo.dev`. They work with no setup. A person can replace one in the extension settings. Each listed web view must still allow this build's extension ID. |

The extension build needs no other value.

## Signing out

In the web view, click your avatar at the top right of the banner and choose Sign out. This ends the session on that
browser only. It does not revoke the App or the token at GitHub. GitHub may still be signed in in the same browser, so the
sign-in screen links to GitHub's sign-out and the next sign-in asks GitHub for its account chooser.

In the extension's Raiden tab, open **Settings** and choose **Sign Out from Raiden**. Your GitHub browser session stays signed in.
