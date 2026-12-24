---
title: Web View Repository Picker
aliases: [repo picker, remembered repository, kept repository list, reachable list]
touches: [raiden-banner, repository-context, raiden-web-view, github-client, github-sign-in, web-view-sign-out, repository-menu, all-projects-load, picker-excluded-projects]
last_updated_by: "#351"
status: active
verification: verified
---

# Web View Repository Picker

In the web view, a breadcrumb in the banner opens a menu that lets a signed-in person pick the repository. The web view remembers the last pick and the last repository list, so it opens ready on a repeat visit.

## How It Works

The repository menu opens from the banner's breadcrumb, beside the Raiden mark and word, and only while a person is signed in. Its search and keys are on the repository-menu page. The extension has none.

The list is every repository the person can reach through the installations of Raiden's GitHub App, including organisation repositories. The web view reads every installation and every page until it reaches the total GitHub reports for that installation. It then sorts by owner and name. All requests go through the shared GitHub client, as the signed-in person.

Picking a repository makes it the current repository and the remembered repository. The remembered repository and the kept list sit in the web view's local storage, each with the login of the person who wrote it. Sign-in resolves first. A value with another person's login is ignored and later overwritten. A value with the same login is used at once: the remembered repository becomes current and the kept list fills the menu, before GitHub answers.

The remembered value can hold the All Projects choice in place of a repository, tagged with the same login. Sign out removes the remembered repository and the kept list.

Only a complete list counts, meaning every request succeeded. A complete list replaces the kept list. If it lacks the current repository, the current repository becomes "none" and the remembered one is cleared. A complete list never clears the All Projects choice. A failed or partial load changes nothing.

## Key Invariants

1. The picker lists every reachable repository except those the person unticked in Settings. With nothing unticked, it lists all of them.
2. A person never sees, or opens on, another person's kept list or remembered repository.
3. Only a complete list replaces the kept list or clears the remembered repository.
4. The stored values hold only a login and repository owners, names and addresses, never a token or sign-in data.
5. A storage error reads as "nothing stored", and a failed write is dropped without breaking the page.
6. After sign out, neither stored value is left in the browser.

## Integration Points

- [repository-context](repository-context.md) — a pick sets the shared current repository, and a complete list without it clears the repository.
- [raiden-web-view](raiden-web-view.md) — the picker sits in the web view's banner and uses its preference store.
- [raiden-banner](raiden-banner.md) — the breadcrumb opens the menu, one of the banner's two controls beside the avatar.
- [github-client](github-client.md) — the list requests go through the shared client as the signed-in person.
- [github-sign-in](github-sign-in.md) — the login from sign-in tags and checks the stored values.
- [web-view-sign-out](web-view-sign-out.md) — sign out removes both stored values, because they hold private repository names.
- [repository-menu](repository-menu.md) — the menu lists this list, and a pick from the menu becomes the remembered repository.
- [all-projects-load](all-projects-load.md) — All Projects starts discovery only from a complete reachable list.
- [picker-excluded-projects](picker-excluded-projects.md) — the picker leaves out the repositories the person unticked in Settings, and Settings lists the picker's full reachable list.

## Decision Log

### 2026-11-22 — #50 — List by App installation, native control, one stored slot tagged with the login
Listing by installation gives exactly the repositories both the person and the App can reach, and each installation's total lets the web view know the list is complete, because the gateway exposes no paging headers. The native list control gives type-to-jump, keyboard and screen-reader support for hundreds of entries without extra work. Values are tagged with the login, so a new person on a shared browser never inherits the previous person's repository. One slot per value keeps storage bounded. Only a complete list may clear anything, because one page refused by a rate limit would make a present repository look missing. The banner page records that the banner now allows this one control. Refuted alternative: list through GitHub's general listing for the signed-in user. It is one call family, but under an App token it is unclear whether it filters to installed repositories, and a bare list leaves completeness to a guess from a short last page. A second refuted alternative: one stored entry per login. People who take turns would each keep their last repository, but the map would keep every past person's private repository names indefinitely and need pruning.

### 2026-11-22 — #58 — Sign out removes the stored values, although the login tag already hides them
The tag hides one person's values from the next person in Raiden, but the saved list still sits in the browser's plain storage with the person's private repository names. A shared computer is why sign out exists, so sign out removes the remembered repository and the kept list. The tag rule stays for the case of a new sign-in without a sign out. The drop-down is now one of the banner's two controls. Refuted alternative: keep both values and rely on the tag, so the same person opens ready on the next sign-in, which leaves private repository names on the shared computer.

### 2026-11-24 — #66 — The searchable menu moves to its own page, and the picker keeps the list
The picker page would pass the 400-word cap if the search rules stayed in it. The menu's search, keys and messages now sit on the repository-menu page. The list, the remembered repository, the complete-list rule and sign-out stay here, because they decide what a person may see and keep. The drop-down's wording becomes the breadcrumb's menu. Refuted alternative: keep the menu here and drop still-true text to fit under the cap, which would remove rules a reviewer checks. The same entry records the reciprocal link from repository-menu: the menu lists this list, and a pick from it becomes the remembered repository.

### 2026-12-19 — #337 — The All Projects choice is remembered in the same value, and the list reports when it is complete
The All Projects choice is stored in the same login-tagged value as the remembered repository, and a fresh complete list never clears it. Sign-out already removes this value and a value from another login is already ignored, so "signing out clears that choice" needs no new code; only the complete-list rule had to skip All Projects, or the first list load would undo the choice. The list now reports when a complete fresh load has arrived, and All Projects waits for it, because a kept or failed list would look empty and show the no-sprints message wrongly. The new neighbour all-projects-load is recorded in this entry. Refuted alternative: a separate stored key for All Projects, which keeps the repository value's shape but needs its own sign-out removal, its own login check and a rule for which key wins.

### 2026-12-24 — #351 — The picker leaves out the repositories the person unticked
Invariant 1 said that the menu lists every reachable repository, including accounts with several hundred. It now excepts the repositories the person unticked in Settings. The person controls which repositories the picker lists, and all are listed unless they filter. The lead accepted this change of the invariant. The load itself is unchanged: it still reads every page of every installation. The new neighbour picker-excluded-projects is recorded in this entry. Refuted alternative: none.
