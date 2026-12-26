---
title: AWS Deployment
aliases: [deploy to aws, aws setup, backend update, web view update, raiden deployment]
touches: [web-view-hosting, backend-settings, backend-settings-command, daily-update-access]
last_updated_by: "#393"
status: active
verification: verified
---

# AWS Deployment

A lead deploys the Raiden backend and the web view into the team's own AWS account from a terminal. Four commands do it: setup, settings, backend update and web view update. The repository defines every Raiden resource, and AWS keeps the record of what is deployed inside the account, so any lead with credentials and a fresh checkout can update the deployment.

## How It Works

The deployment has two parts whose stacks pass no values to each other. The backend part holds the table, the backend function, its public HTTPS address, its role and, with Secrets Manager, the three settings stores. The hosting part holds a private file bucket and a CloudFront distribution in front of it.

Setup runs the deployment tool's one-time account bootstrap when the account has none. It deploys both parts and fails unless the backend answers health with ok. It prints the backend address and the web view address. Once settings exist, setup also runs the web view update. A repeat run on an unchanged deployment changes nothing.

The backend update builds first, deploys only the backend part and ends with a health check. A failed deploy rolls back to the previous code. New code that deploys but fails the health check stays live until the lead redeploys the previous commit.

The web view update deploys only the hosting part, passing it the stored extension ID, as setup does. It builds the web view with the two addresses and the client ID read from the deployment. It uploads only changed files, then clears the edge cache and waits for that before it reports success.

## Key Invariants

1. An update never deletes, replaces or writes to the table, so stored sprint goals survive every update.
2. The backend address stays the same across every update.
3. A backend update changes nothing in the hosting, and a web view update changes nothing in the backend or its settings.
4. A failed build, upload or deploy leaves the previous backend serving, and the command exits with an error.
5. The repository's build, test and type-check commands need no AWS credentials and never change an AWS account.
6. The backend's role may use only its table, its three settings stores and its own logs.
7. The web view update refuses to build or upload when no client ID is set.

## Integration Points

- [web-view-hosting](web-view-hosting.md) — the web view update builds the web view against the deployment and uploads it to the hosting.
- [backend-settings](backend-settings.md) — the backend part creates the three empty settings stores when they are in Secrets Manager, and the web view update reads the client ID and extension ID from one of them.
- [backend-settings-command](backend-settings-command.md) — the command needs the deployed backend and its stores, and an older deployment must run the backend update before it adds a terminal App.
- [daily-update-access](daily-update-access.md) — the backend update puts this rule in force, so it runs before the web view update, and a rollback removes the rule.

## Decision Log

### 2026-11-28 — #96 — The deployment is AWS CDK code with two independent stacks
All Raiden resources are AWS CDK code in TypeScript, and CloudFormation keeps the deployment's state in the account, so a second lead needs only credentials to update it. The backend and the hosting are separate stacks that pass no value to each other, so a web view update never deploys the backend function and needs no Go build. The backend build is repeatable, so an unchanged checkout uploads no new code. A backend whose new code fails its health check is recovered by hand, as the lead chose, because the story asked only about failed builds and uploads. Refuted alternative: Terraform or OpenTofu, which needs no bootstrap resources. A local state file is lost with the machine, and a shared remote state needs a bucket created by hand before the first run.

### 2026-12-05 — #170 — The commands carry the stored extension ID into the hosting part
The hosting part now depends on one value from the sign-in settings store. Setup and the web view update read the extension ID and hand it to the hosting deploy. The commands always set the value, blank by default, so a value left in a lead's shell cannot reach the hosting. The stacks still pass no value to each other, so a web view update still never deploys the backend. Refuted alternative: keep the ID as a deployment tool setting on disk, which can go stale.

### 2026-12-05 — #203 — The backend part may hold no settings store
Secrets Manager bills per secret, so a team may keep its settings in SSM Parameter Store instead. CloudFormation cannot create an encrypted parameter, so the backend part then creates no store and only lets the backend function read the two parameters.

### 2026-12-06 — #131 — One release command raises the version and deploys
A lead needed a way to raise the release version without editing it by hand. One release command takes the next patch number after the last release tag, writes it into the package and the extension, runs the checks, deploys, and only then pushes the commit and the tag. The extension's version in Chrome is now the release version instead of a count of commits. Refuted alternative: none.

### 2026-12-24 — #362 — A third settings store for the terminal App's secret
The backend part now creates a third empty store, and the backend's role may read it. An existing deployment runs the backend update first, then the settings command. The web view needs no update. The third store is separate so that the format of the existing secret store does not change. The settings command now has its own page, backend-settings-command, and this entry records that new neighbour. Refuted alternative: keep both client secrets in one store, which would break the web view's sign-in after going back to an earlier backend.

### 2026-12-25 — #393 — Reciprocal link from daily-update-access
The access rule for daily updates depends on the order of the two updates, so the new page links here and this page links back.
