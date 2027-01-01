---
title: Issue Comments Tab
aliases: [comments tab, issue comments, hidden comment, comment image, no comments yet, list is not complete, issue discussion]
touches: [issue-sheet-tabs, issue-comments-kept]
last_updated_by: "#438"
status: active
verification: verified
---

# Issue Comments Tab

The Comments tab of the Issue View sheet shows every comment on the issue, oldest first, with its author, date and formatted text. The tab only reads. A list that is not complete always says so.

## How It Works

The read starts when the lead opens the tab and the issue itself has been read. Raiden asks GitHub for up to 100 comments at a time, each request starting after the last comment read. Comments show as each answer arrives, below those already shown. Until the last answer, the tab gives the number read and GitHub's total, above the first comment and below the last.

When an answer fails, the comments shown stay. The tab says in the same two places that the rest are missing and why, and offers Try again. Try again, or opening the tab again, continues after the last comment read.

The author is a GitHub login, or "ghost" for a deleted account. The date is the day of posting. A comment hidden on GitHub shows collapsed with GitHub's reason, and the lead can open it.

An image that fails to load says that Refresh may bring it back. An image the page's own rules refuse, or one with no usable address, shows its alternative text, or "Image not shown".

## Key Invariants

1. When a read has finished, every comment GitHub returned shows exactly once. A comment deleted on GitHub during the read never makes the read miss another.
2. "No comments yet" shows only after a successful read found none.
3. Each comment is cleaned on its own, by the cleaner the description uses. No script, handler, form, frame or style from a comment reaches the page, and its links open in a new tab with no handle back.
4. A hidden comment's text and images are not on the page until the lead opens it.
5. A comment with no text and no image left after cleaning keeps its place and says that Raiden cannot show its content.
6. A change of tab or layout neither stops a read nor starts a second one. Leaving the issue stops the read and drops an incomplete list.
7. A failed image sends no request.

## Integration Points

- [issue-sheet-tabs](issue-sheet-tabs.md) — Comments is the sheet's fifth tab, and opening it starts the read.
- [issue-comments-kept](issue-comments-kept.md) — a finished read is kept there, and a kept issue's comments show in this tab with no request.

## Decision Log

### 2027-01-01 — #438 — Comments show as they arrive, and an incomplete list says so
Decisions and questions often sit in the comments, so a lead had to leave Raiden to read them. The first 100 comments show after one request however long the thread is. The missing comments are the newest, so the message shows at both ends. Refuted alternative: show nothing until the whole thread has arrived. No partial list could then be mistaken for the whole, but the lead would wait for the last answer to read the first comment.

- **Following a marker:** each request names the last comment read, not a position, so a deletion should not shift later comments past the reader. GitHub does not document its marker. Altered markers were tried, not a real deletion, and a change by GitHub could break this without an error. Refuted alternative: GitHub's numbered pages, which are simpler but miss a comment after a deletion.
- **Only the shown issue:** an answer for an issue no longer shown is discarded, as on the issue-sheet-tabs page. Refuted alternative: finish the read in the background and keep it. That would let an unseen read drop another issue's comments.
- **One cleaner:** anyone can comment on a public repository, and the sheet runs in the page that holds the lead's sign-in. One cleaner gives one place to fix a gap. Refuted alternative: plain text, which removes the risk but loses the formatting the lead needs.
- **Hidden comments collapsed:** GitHub's total counts them, so leaving them out would make the count look wrong. Refuted alternative: show them in full, which would show spam or abuse that a maintainer hid.
- **Author and date as on GitHub:** GitHub returns no author for a deleted account, so the tab uses GitHub's own name for one.
- **Try again continues:** one failed request late in a long thread costs one request to repeat. Refuted alternative: start again from the first comment, which gives newer image addresses but costs the whole read.
- **Images:** GitHub's addresses for uploaded images stop working after 5 minutes, and a refresh brings new ones. No refresh helps a refused address, so that image never names Refresh. The browser's own report tells the two apart, because in the Raiden tab the rules are github.com's and Raiden cannot read them. Refuted alternative: read the comments again after 5 minutes, which breaks the rule that kept comments show with no request.
