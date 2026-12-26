# Deploy Raiden to AWS

This guide deploys the Raiden backend and the web view into your team's AWS account from a terminal. You need no step
in the AWS console.

One deployment lives in one AWS account and region. The commands create it on the first run. Later runs update it, and
they never change the team's stored data.

## What you need

- **Node** 24 or later, and **pnpm**. Run `pnpm install` once in a fresh checkout.
- **Go**, to build the backend. Put it on your `PATH` (for example `/usr/local/go/bin`).
- **AWS credentials** in your terminal for the target account and region, with the permissions in
  [AWS permissions](#aws-permissions). Set the region with `AWS_REGION` or your AWS profile.
  Set `RAIDEN_AWS_PROFILE` in `.env.backend.prod` to use the same profile for every `pnpm aws:*` command without a prompt.
  If it is unset, each command asks `AWS Profile [default]:`. If `AWS_ACCESS_KEY_ID` is set and `AWS_PROFILE` is not,
  the commands use those keys and do not ask.
- **A registered GitHub App**, as [Set up the GitHub App for sign-in](github-app.md) describes. Keep its client ID and
  client secret ready. To let terminal tools save daily updates, also
  [register the App for terminals](github-app.md#register-a-second-app-for-terminals).

You do not need the AWS command-line tool.

## Choose the AWS profile

Every `pnpm aws:*` command picks the AWS credentials first, before it makes any AWS call. It prints which ones it uses.

1. If `AWS_PROFILE` is set and there is no terminal, the command uses that profile.
2. Otherwise, if `AWS_ACCESS_KEY_ID` is set and `AWS_PROFILE` is not, it uses those keys and does not ask.
3. Otherwise, if `.env.backend.prod` sets `RAIDEN_AWS_PROFILE`, the command uses that profile without asking. It checks
   that the profile exists in `~/.aws/config` or `~/.aws/credentials` first.
4. Otherwise, in a terminal, it asks `AWS Profile [<default>]:`. The default is `AWS_PROFILE` when set, else
   `default`. An empty answer takes the default. If the name is not in
   `~/.aws/config` or `~/.aws/credentials`, the command lists the profiles it found and stops. It honours
   `AWS_CONFIG_FILE` and `AWS_SHARED_CREDENTIALS_FILE`.
5. With no terminal (in CI, for example) and no configured profile, it uses the default AWS credentials chain.

The command does not check which account the profile belongs to. Make sure the profile is the one you mean.
To pick a profile ahead of time, set `RAIDEN_AWS_PROFILE='<name>'` in `.env.backend.prod` and run
`aws sso login --profile <name>` when that profile uses SSO.

## What the deployment creates

The repository defines every Raiden resource in `infra/`, with AWS CDK. AWS CloudFormation keeps the record of what is
deployed, inside your account. So any lead with credentials and a fresh checkout can update the deployment.

There are two stacks:

| Stack | Holds |
|---|---|
| `RaidenBackend` | The `raiden` DynamoDB table, the `raiden-backend` Lambda function, its function URL (the backend address), its role, its log group, and three Secrets Manager stores: `raiden/github-client-secret`, `raiden/github-terminal-client-secret` and `raiden/signin-settings` (see [Choose the settings store](#choose-the-settings-store)) |
| `RaidenWeb` | A private S3 bucket for the web view files, and a CloudFront distribution in front of it (the web view address) |

The table keeps its data when its stack changes or is deleted, and its deletion protection is on. A backend update never
touches `RaidenWeb`. A web view update never touches `RaidenBackend`.

## Choose the settings store

The GitHub App settings live in one of two AWS services. Set `RAIDEN_SECRET_STORE` in `.env.backend.prod`:

| Value | Store | Cost |
|---|---|---|
| unset, blank or `secrets-manager` | AWS Secrets Manager | billed per secret per month |
| `ssm` | SSM Parameter Store, `SecureString`, encrypted with the account's `aws/ssm` key | no charge for standard parameters |

With `ssm`, the stack creates no store. `pnpm aws:settings` creates the parameters `/raiden/github-client-secret`,
`/raiden/signin-settings` and, with an App for terminals, `/raiden/github-terminal-client-secret`. Deleting the stack leaves them in the account.

`pnpm aws:setup` and `pnpm aws:update-backend` apply the value. The other commands follow what is deployed.

**To change the store of an existing deployment:**

1. Set `RAIDEN_SECRET_STORE`.
2. Run `pnpm aws:update-backend`. Sign-in is off from here until the next step.
3. Run `pnpm aws:settings`. No setting is copied from the old store.

Switching to `ssm` deletes the three secrets. AWS may keep a deleted secret's name reserved for some days, so switching
straight back can fail. Switching to `secrets-manager` leaves the parameters; delete them yourself.

Keep the value in the file. A backend deploy without it moves the deployment back to Secrets Manager.

## The AWS CDK bootstrap

AWS CDK needs a small set of its own resources, once per account and region. This repository does not define them.
`pnpm aws:setup` reuses an existing bootstrap. If the account has none, it runs the default bootstrap for you.

The default bootstrap creates a CloudFormation stack named `CDKToolkit`, which holds:

- A **staging bucket** (`cdk-hnb659fds-assets-<account>-<region>`). Deploys upload the backend zip and the templates to it.
- An **ECR repository** for container assets. Raiden does not use it.
- A **deploy role**, a **file publishing role**, an **image publishing role** and a **lookup role**
  (`cdk-hnb659fds-*-role-<account>-<region>`). Your credentials assume these roles to deploy.
- A **CloudFormation execution role**. CloudFormation uses it to create the stacks' resources. By default it has the
  `AdministratorAccess` managed policy, so it can create anything in the account. Only principals that can assume the
  deploy role can use it.
- An SSM parameter, `/cdk-bootstrap/hnb659fds/version`.

If your team needs a narrower execution role, bootstrap the account yourself before the first setup, with
`pnpm exec cdk bootstrap --cloudformation-execution-policies <policy-arn>`. Setup then reuses it.

## First deployment

Do these steps in this order.
Create `.env.backend.prod` and `.env.frontend.prod` in the repo root before running `pnpm aws:setup`.
The extension build does not use them; it reads `.env.extension.prod` (see [Build the extension](#build-the-extension-against-the-deployment)).

1. **Create the deployment.** Run `pnpm aws:setup`. It builds the backend, bootstraps the account if needed, deploys
   both stacks and checks that the backend answers a health request with ok. It prints two addresses:
   - **Backend address**: the web view build needs it as `RAIDEN_BACKEND_URL`.
   - **Web view address**: the GitHub App needs it as a callback URL.

   The backend has no settings yet, so sign-in is off and the web view is not uploaded. The command says so.
2. **Register the callback URL.** In the GitHub App's settings, add the web view address, with its trailing slash, as a
   **Callback URL**. The extension needs no callback URL. A team set up earlier may remove the extension's
`https://<extension-id>.chromiumapp.org/` entry; leaving it does no harm.
3. **Give the backend its settings.** Run `pnpm aws:settings`. See [Change the settings](#change-the-settings).
4. **Upload the web view.** Run `pnpm aws:setup` again. Now that the settings exist, it builds the web view against the
   deployed backend address, the web view address and the client ID, and uploads it.
5. **Sign in.** Open the web view address in Chrome. The Raiden sign-in screen shows. Sign in with GitHub. The sidebar and
   the Grooming page then show. Chrome offers to install the web view.

## Change the settings

Run `pnpm aws:settings` for the first settings and for every later change. If `.env.backend.prod` contains the client ID,
client secret, allowed return addresses and allowed origins, it first asks whether to use those values. Answer **yes**
to use the file without entering any of them at the terminal. The secret is never displayed. Answer **no** to enter them
manually. If the file is missing or incomplete, it uses the manual prompts:

- the GitHub App's **client ID**;
- the **extension ID** (32 letters, shown in `chrome://extensions`). It is also read from `RAIDEN_EXTENSION_ID` in
  `.env.backend.prod`. The command stores it with the other settings and reports it back. Leave it blank if the team
  does not use the extension: then no site may frame the web view until an ID is stored;
- the **client secret**, at a hidden prompt;
- the **allowed return addresses** and the **allowed origins**. It suggests both from the web view address and the
  extension ID. Press Enter to accept a suggestion. The suggestions still add the extension's return address and
  origin. The extension no longer uses them, so you may delete them from the suggestion; the web view's address is enough;
- the **client ID of the App for terminals**. Leave it blank if the team has none: saving daily updates is then off.
  A blank answer on a later run turns saving off again;
- with that ID, the App's **client secret**, at a hidden prompt.

The production file may supply the last two as `GITHUB_TERMINAL_CLIENT_ID` and `GITHUB_TERMINAL_CLIENT_SECRET`. The
command refuses one without the other, and the same client ID for both Apps, and then stores nothing. It ends by saying
whether saving daily updates is on.

The command takes no arguments, so the secret never goes in your shell history. It writes nothing to disk. To script
the manual prompts, pipe the answers to its standard input, one per line, in the order above. If the production file is
complete, put `no` on the first line to choose the manual prompts.

The client secret goes to `raiden/github-client-secret`, and the secret of the App for terminals to
`raiden/github-terminal-client-secret`. Everything else goes to `raiden/signin-settings`. With
`RAIDEN_SECRET_STORE='ssm'`, these are the parameters of the same names. The command then
restarts the backend function, waits for the restart and checks health. The next request uses the new values. No code is
rebuilt.

The restart sets a `RAIDEN_SETTINGS_VERSION` value on the function. A CloudFormation drift report shows it until the
next backend update. That is expected.

If the client ID changed, run `pnpm aws:update-web` afterwards, so the web view uses the same client ID as the backend.

## Update the backend

To turn on saving daily updates on an existing deployment, run `pnpm aws:update-backend` first, then
`pnpm aws:settings`. No web view update is needed, and nobody has to sign in again.

When a release adds objective owners, update the backend before the web view: run `pnpm aws:update-backend`, then
`pnpm aws:update-web`. A newer web view in front of an older backend cannot save owners, because the older backend
ignores a field it does not know. The page checks every answer, and the row shows "Not saved" until the backend is
updated. An older web view in front of a newer backend keeps every saved owner.

When a release limits daily updates on a public repository to its members, update the backend before the web view: run
`pnpm aws:update-backend`, then `pnpm aws:update-web`. The backend holds the rule, so the updates are protected as soon
as it is live. A newer web view in front of an older backend cannot open Active Sprint for anyone, because the older
backend refuses the page's new question. Rolling the backend back opens the updates on a public repository to every
signed-in GitHub user again, so do it only to recover from a failure, and update it again soon.

Run `pnpm aws:update-backend` after the backend code changes.
The command requires `.env.backend.prod` in the repo root.

1. It builds the backend first. A failed build stops the command before anything is uploaded.
2. It deploys only `RaidenBackend`. If the upload or the stack update fails, CloudFormation rolls back and the backend
   keeps serving the previous version. The command exits with an error.
3. It checks health. If the new code deployed but does not answer health with ok, the command exits with an error.

Stored data, such as sprint goals, is never replaced.

**Recovery when the new code fails its health check.** The new code is live, and AWS does not undo it. Check out the
previous commit and run `pnpm aws:update-backend` again. Then fix the code and deploy again.

## Update the web view

Run `pnpm aws:update-web` after the web view code changes.
The command requires `.env.frontend.prod` in the repo root.

It deploys only `RaidenWeb`, reads the backend address and the web view address from the stacks and the client ID from
`raiden/signin-settings`, and builds the web view with them. It never reads the client secret. It refuses to build when
no client ID is set.

The web view allows framing only by the Raiden extension on github.com. The command reads the extension ID from
`raiden/signin-settings` and deploys the response header
`Content-Security-Policy: frame-ancestors chrome-extension://<extension ID> https://github.com`. The header names
github.com too, because the browser checks every page above the frame. With no extension ID stored, the header is
`frame-ancestors 'none'` and no page may frame the web view. Run `pnpm aws:settings` to store the ID, then
`pnpm aws:update-web` to apply it. A stored ID that is not 32 letters from a to p stops the command before it deploys.

It uploads only the changed files, the page last, and deletes removed files after the page. Then it clears the
CloudFront cache and waits until that finishes. When the command ends, the web view address serves the new files. If a
run fails while it clears the cache, run it again: it clears the cache even though no file changed. Every
file tells the browser to check for a newer copy on each load, so no browser keeps a stale service worker or manifest.

## Repeat runs

`pnpm aws:setup` is safe to run again. On an unchanged deployment, from the same checkout, it changes no AWS resource,
uploads no file and clears no cache. A web view build from another machine uploads the service worker once, because its
cache name differs.

## AWS permissions

The permissions split by phase, so everyday credentials can leave out the broad bootstrap rights.

### Bootstrap, once per account and region

The default bootstrap creates IAM roles, an S3 bucket, an ECR repository, an SSM parameter and the `CDKToolkit` stack.
Use credentials with administrator rights for this one run, or let an account administrator bootstrap the account. See
[The AWS CDK bootstrap](#the-aws-cdk-bootstrap).

### Deploys through AWS CDK

`pnpm aws:setup`, `pnpm aws:update-backend` and `pnpm aws:update-web` deploy through the bootstrap roles. Your
credentials need:

| Action | Resource |
|---|---|
| `sts:AssumeRole` | `arn:aws:iam::<account>:role/cdk-hnb659fds-*` |
| `cloudformation:DescribeStacks` | the `CDKToolkit`, `RaidenBackend` and `RaidenWeb` stacks |
| `ssm:GetParameter` | `/cdk-bootstrap/hnb659fds/version` |

The CloudFormation execution role then creates the resources. Your credentials need no direct right on them.

### Direct calls the commands make

| Command | Action | Resource |
|---|---|---|
| `pnpm aws:settings` | `secretsmanager:PutSecretValue` | `raiden/github-client-secret-*`, `raiden/github-terminal-client-secret-*`, `raiden/signin-settings-*` |
| `pnpm aws:settings` | `lambda:GetFunctionConfiguration`, `lambda:UpdateFunctionConfiguration`, `lambda:GetFunction` | the `raiden-backend` function |
| `pnpm aws:setup`, `pnpm aws:update-web` | `secretsmanager:GetSecretValue` | `raiden/signin-settings-*` only |
| `pnpm aws:setup`, `pnpm aws:update-web` | `s3:ListBucket` | the `RaidenWeb` bucket |
| `pnpm aws:setup`, `pnpm aws:update-web` | `s3:PutObject`, `s3:DeleteObject` | the objects in the `RaidenWeb` bucket |
| `pnpm aws:setup`, `pnpm aws:update-web` | `cloudfront:CreateInvalidation`, `cloudfront:GetInvalidation`, `cloudfront:ListInvalidations` | the `RaidenWeb` distribution |

With `RAIDEN_SECRET_STORE='ssm'`, these replace the two `secretsmanager` rows:

| Command | Action | Resource |
|---|---|---|
| `pnpm aws:settings` | `ssm:PutParameter` | `parameter/raiden/github-client-secret`, `parameter/raiden/github-terminal-client-secret`, `parameter/raiden/signin-settings` |
| `pnpm aws:setup`, `pnpm aws:update-web` | `ssm:GetParameter` | `parameter/raiden/signin-settings` only |

Secrets Manager adds a random suffix to each secret's ARN, so a policy names the secrets with a trailing `-*`. `lambda:GetFunction` is what the settings command calls while it waits for the function to finish its update.

Every command also calls `cloudformation:DescribeStacks` to read the stack outputs.

No command needs to read either client secret store. Only the backend function reads it.

## Build the extension against the deployment

The extension is not deployed to AWS, and it holds no backend address or client ID. By default one build works for every team.
You can build web view addresses into it with `RAIDEN_WEB_VIEWS`; a build with them is specific to those teams.
Create `.env.extension.prod` in the repo root with the extension key (copy `.env.extension.example`), and build:

```sh
pnpm exec nx run extension:prod
```

The key fixes the extension ID. Your web view allows framing only by that ID, so enter the ID in `pnpm aws:settings`
(see [Change the settings](#change-the-settings)). One team builds the extension. Every team whose people use that build
enters that build's ID in its own settings. The command that builds the extension for a release,
`node infra/src/commands/build-extension.ts`, reads only the key and the optional `RAIDEN_WEB_VIEWS`. It needs no deployed backend and no sign-in settings,
and it fails when `.env.extension.prod` is missing, `RAIDEN_EXTENSION_KEY` is empty or `RAIDEN_WEB_VIEWS` is malformed.
Each web view listed in `RAIDEN_WEB_VIEWS` must allow this build's extension ID in its own settings.

## Release

Run a release from a clean, up-to-date `main` checkout after the AWS deployment and GitHub App
settings are configured. Set `RAIDEN_EXTENSION_KEY` in `.env.extension.prod` (required) so
the release extension keeps its ID. The command fetches tags, chooses the next patch version
(`v0.0.1` when no release tag exists), updates `package.json` and the extension manifest, and
commits the version. Use `pnpm release --version 1.2.3` to set both files to the specified
version, even if their current versions differ. The version must be greater than the highest release tag.

```sh
pnpm release
```

It runs typechecks and tests. It then builds the backend, the web view, and
`dist/apps/extension/prod` with the extension key from `.env.extension.prod`. It does not build the
local extension, so a release does not need `.env.extension.local`. It then deploys the backend and
web view. Only after those steps succeed does it push the release commit, create an annotated tag, and push the tag.
The extension folder is the release artifact; publishing it to a browser store is separate.
If a build, deployment, or push fails, resolve the failure and rerun the command; it resumes the
release commit on `main`, including when its tag exists locally. A failed deployment can leave the
new backend or web view live.

## Removing a deployment

Removal is not automated. The table has deletion protection on and is kept when its stack is deleted, so removing it
takes a manual step in DynamoDB.
