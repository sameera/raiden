---
title: Daily Update Access
aliases: [who can read updates, not a member, members only, triage role, access question, public repository updates]
touches: [daily-update-reading, active-sprint-page, active-sprint-updates, issue-history-tab, aws-deployment, all-projects-active-sprint]
last_updated_by: "#458"
status: active
verification: verified
---

# Daily Update Access

One rule in Raiden's backend decides who may read a repository's saved daily updates. On a private or internal repository, anyone who can read it may. On a public one, only its members may: people with the triage role or higher.

## How It Works

On each request, Raiden asks GitHub, as the person, for the repository's identity, its visibility and the person's role. A person who cannot read the repository is refused first. On a public repository, a person with the read role is then refused as not a member. GitHub gives that role to every stranger there, so invited read-only people are shut out too. An unclear answer from GitHub is a failure, and the person can try again.

The Active Sprint read and the history read both use this rule. The access question is an Active Sprint read that names no issue. It asks only whether the person may read updates.

The Active Sprint page and the History tab show the same explanation to a person who is not a member. It says to ask for the triage role or, on a personal repository, to be added as a collaborator. The published daily updates page states the same rule for engineers, and says that readers see when each update was saved.

## Key Invariants

1. Updates are returned only after GitHub, asked with the person's own sign-in in that request, shows them the repository and says either that it is private or internal, or that it is public and their role is triage, moderate, write, maintain or admin.
2. A person is called not a member only when GitHub says that the repository is public and their role is read. That reason differs from the one for a repository they cannot read.
3. Raiden keeps neither the visibility nor the role, so a change counts from the next request.
4. The rule is stated once, in the backend. No page works out the role itself.
5. A refusal comes before any saved update is read, and does not say whether the issue exists.

## Integration Points

- [daily-update-reading](daily-update-reading.md) — both reads return updates only when this rule allows the person.
- [active-sprint-page](active-sprint-page.md) — the page asks the access question on each load and shows the explanation to a person who is not a member.
- [active-sprint-updates](active-sprint-updates.md) — the rule judges each repository of a sprint's issues and their epics alone, so one can refuse while the others answer.
- [issue-history-tab](issue-history-tab.md) — the tab shows the explanation when this rule refuses the history.
- [aws-deployment](aws-deployment.md) — the backend holds the rule, so it is updated before the web view, and rolling it back removes the rule.
- [all-projects-active-sprint](all-projects-active-sprint.md) — the page asks the access question for every repository, and the answers pick the one each project is read through.

## Decision Log

### 2026-12-25 — #393 — Only members read updates on a public repository
This page is split from daily-update-reading, which keeps what each read returns. Any signed-in GitHub user who knew the team's Raiden address could read every update on a public repository. The rule now also looks at visibility, so people with read access to a private repository keep their updates. That loss was the reason #363 refused the triage role. Refuted alternative: ask GitHub whether the person is a collaborator or an organization member. It could let invited read-only people in, but it needs a second request and more access than the App has.

- **Accepted cost:** invited read-only people and read-only organization members lose the updates of a public repository. They still see its sprints and goals on Grooming.
- **Unclear answers:** a missing or unknown visibility, or a missing or unknown role on a public repository, is a failure and not a refusal. Telling a maintainer to ask for a role after a partial answer would be wrong. If GitHub adds a role, its holders see a failure on public repositories until Raiden adds it. Refuted alternative: say "not a member" for everything that is not clearly allowed.
- **Private repositories:** when GitHub cannot give the role there, the read still works, because the role does not matter. Refuted alternative: treat every error beside the repository as an unusable answer.
- **Moderate role:** GitHub is renaming this role and drops the old name on 2027-04-01, so Raiden accepts both names. Refuted alternative: accept only the new name, which could shut a moderator out.
- **Access question:** only an explicitly empty list of issues asks it. A missing list is still a bad request, so a malformed request keeps its own cause. Refuted alternative: read a missing list as an empty one.
- **Planning requests:** the updates reads ask GitHub their own repository question, because planning requests must carry nothing about who may read updates. Refuted alternative: add the visibility to the question they share.
- **Release order:** a new web view in front of an older backend cannot open Active Sprint for anyone, because that backend refuses the access question. The deployment guide says to update the backend first, and that rolling it back opens a public repository's updates to every signed-in GitHub user again. Refuted alternative: show the list when the access question fails, which would show it to a person who is not a member after any passing fault.
- **Still to check:** nobody has seen which role GitHub reports for a public repository where Raiden's App is not installed. A role lower than the real one would refuse a member. The lead checks this by hand before release.

### 2026-12-26 — #408 — The rule also judges the repositories of epics outside the sprint
The Active Sprint page now reads updates of epics that head its issues from outside the sprint, and such an epic can be in another repository. The rule itself does not change. The epic's repository decides who may read its updates, not the story's. Refuted alternative: none.

### 2027-01-02 — #458 — Reciprocal link from all-projects-active-sprint
The new all-projects-active-sprint page names this page as a neighbour, so this page names it back.
