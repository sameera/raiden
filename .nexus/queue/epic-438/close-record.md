---
title: "Close Record: Issue sheet shows an issue's comments"
epic: "#438"
feature: "Issue View"
date: 2027-01-01
nexus_version: 1.54.1
analyze: ran 2027-01-01 @ 760599e5efd226189706282fe2ca989aa8cb42ce
record: "#442"
record_hash: 50c5321019dba8ff6afd955d2958e2a8419714661e701ae31689a747ff04df5a
range:
  - repo: sameera/raiden
    pr: 452
    base: a203475da84837de7dcc11584ce915a37d9627cf
    head: 479e0e13f17377d014164d96c38c90898c945d63
story_ranges:
  - story: "#439"
    ranges:
      - { repo: sameera/raiden, pr: 452, base: a203475da84837de7dcc11584ce915a37d9627cf, head: 479e0e13f17377d014164d96c38c90898c945d63 }
  - story: "#440"
    ranges:
      - { repo: sameera/raiden, pr: 452, base: a203475da84837de7dcc11584ce915a37d9627cf, head: 479e0e13f17377d014164d96c38c90898c945d63 }
  - story: "#441"
    ranges:
      - { repo: sameera/raiden, pr: 452, base: a203475da84837de7dcc11584ce915a37d9627cf, head: 479e0e13f17377d014164d96c38c90898c945d63 }
landed_check:
  - story: "#439"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 452, result: unchanged }
  - story: "#440"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 452, result: unchanged }
  - story: "#441"
    result: unchanged
    prs:
      - { repo: sameera/raiden, pr: 452, result: unchanged }
---

# Close Record: Issue sheet shows an issue's comments

## Key Decisions

- **D1 — Comments is the fifth tab, after History (#442).** Add Comments after History. When five tabs do not fit on one line, the row wraps to a second line, as the tab row already does. **Why:** The other tabs keep their places. Wrapping keeps every name and count visible at the narrowest width. The lead accepted this on 2027-01-01. **Refuted alternative:** Put Comments beside Overview. It puts the discussion next to the description. It lost because it moves three tabs that leads already know.
- **D2 — Read by permanent identity, in pages that follow a marker (#442).** Ask GitHub for the comments by the issue's permanent identity, 100 a page, each page starting after the last comment read. Skip a comment whose identity was already read. Keep GitHub's order, which is by posted date. **Why:** The marker names a comment, not a position, so a deletion between pages should not shift later comments past the reader. A comment added during the read lands at the end and is included. The same marker lets Try again continue where the read stopped. Each answer also gives the total and the hidden reason. **Refuted alternative:** GitHub's other comment list, with numbered pages. It is simpler and returns formatted text the same way as the description. It lost because a deletion between two pages moves every later comment up by one, and the reader misses one without knowing.
- **D3 — Only the shown issue is read, and leaving it stops the read (#442).** At most one comments read runs at a time, for the current visit. Ending the visit stops it and drops what it read, and an answer already on its way is dropped when it arrives. Changing tab or layout does not. **Why:** This keeps invariant 6 of the issue-sheet-tabs page: an answer for an issue no longer shown is discarded. An unseen read can then never push another issue out of the 10. **Refuted alternative:** Let the read finish in the background and keep it. A lead who leaves a long thread early would find it ready on return. It lost because it breaks that invariant and lets an unseen read drop another issue's comments.
- **D4 — Comment text goes through the cleaner the description uses (#442).** Clean each comment separately with the same cleaner and the same allowed list. Show author, date and reason as plain text. Change none of the web view's script, connection or image rules. A comment in which cleaning leaves no text and no image says that Raiden cannot show its content. **Why:** On a public repository anyone can comment, and the sheet runs in the page that holds the lead's sign-in. One cleaner means one place to fix a gap. Cleaning each comment alone stops broken markup in one from swallowing the next. **Refuted alternative:** Show comments as plain text. It removes the risk. It lost because the epic asks for formatted text.
- **D5 — A hidden comment shows collapsed, with its reason (#442).** A comment hidden on GitHub keeps its place, author and date, and says that it is hidden on GitHub and why. The lead can open it. Its text and images are not put on the page until then. **Why:** GitHub collapses these comments too. GitHub's total counts them, so leaving them out would make the count look wrong. The lead chose this on 2027-01-01. **Refuted alternative:** Show them like any other comment. It needs no extra control. It lost because spam or abuse that a maintainer hid would show in full.
- **D6 — Author and date follow GitHub (#442).** Show the author's GitHub login. A deleted account shows as "ghost". The date is the day the comment was posted, in the lead's time zone, with the year when it is not this year. **Why:** These are the names GitHub itself uses. GitHub returns no author for a deleted account, so the tab needs a fixed name. The lead accepted this on 2027-01-01. **Refuted alternative:** none
- **D7 — A first read shows comments as they arrive and says when the list is not complete (#442).** Show each page of a first read when it arrives, below the comments already shown. Until the read is finished, say above the first comment and below the last one that the list is not complete, with the number read and GitHub's total. When a page fails, keep what is shown, and say in the same two places that the rest are missing and why, with Try again. Raiden sets no limit of its own on the number of comments. **Why:** The first 100 comments show after one request however long the thread is. In a timed read on 2027-01-01, 366 comments took four requests of about 2 seconds each. A partial list can look like a whole one, and the missing comments are the newest, so the message shows at both ends. The lead chose this on 2027-01-01. **Refuted alternative:** Show nothing until every page has arrived. A part of a thread could then never be mistaken for the whole, and no partial state is needed. It lost because the lead would wait for the last page before reading the first comment.
- **D8 — The tab's count changes when a read finishes (#442).** The count starts from the issue read. When a first read or a refresh finishes, the count becomes the total that read returned. A read that is under way, failed or stopped does not change it. The not-complete message gives the newest total of its own read. **Why:** The epic asks for GitHub's number. Without the update, a refresh that finds new comments would list more than the tab counts. During a refresh, the count keeps describing the list still on screen. The lead accepted on 2027-01-01 that the count updates after a read or refresh finishes. **Refuted alternative:** Count the comments listed. It always matches the list. It lost because the epic asks for GitHub's number, which must show before the tab is opened.
- **D9 — Ten finished reads are kept in page memory, for one person (#442).** Hold the kept list above the sheet, so closing the sheet or changing page or repository does not lose it. Identify an entry by the issue's permanent identity. A place is taken when a read finishes, and showing an entry never moves it. An empty thread is kept too. A partial list is never kept. Show an entry only after the issue read of the current visit succeeded. **Why:** An entry shows with no request and no warning, so it must be a whole thread. Permanent identity keeps one entry when an issue is opened from different places or its repository is renamed. Waiting for the issue read means a lead who has lost access does not see kept comments. **Refuted alternative:** Drop the issue that was not opened for the longest time. It keeps the threads a lead returns to. It lost because the epic fixes the order as first read, first dropped.
- **D10 — An image that no longer loads says so (#442).** When an image in a comment comes from an address that the web view's image rules do not allow, show its alternative text, or "Image not shown" when it has none, with no mention of Refresh. Decide this by the page's own image rules, and leave those rules as they are. When any other image fails to load, show a short text in its place saying that it could not be loaded and that Refresh may bring it back. Send no request because of either. **Why:** GitHub's addresses for uploaded images stop working after 5 minutes. Images load only when scrolled near, so this affects kept threads and any thread left open. A refresh brings new addresses. A few GitHub emoji, such as ":shipit:" and ":octocat:", are images from a GitHub address outside the image rules. They can never load, so naming Refresh would be false for them. GitHub gives each its name as alternative text. The lead chose both on 2027-01-01. **Refuted alternative:** Read the comments again when they are older than 5 minutes. Images would work on return. It lost because the epic asks that kept comments show with no new request.
- **D11 — Refresh works on a complete list and replaces it only when it succeeds (#442).** Offer Refresh once a list is complete, including "No comments yet". While it runs, the earlier list stays, the tab says that it is refreshing, and a second press does nothing. The new answer replaces the whole list only when its last page has arrived. Any failure drops the new pages, keeps the earlier list and says that the refresh failed and why. **Why:** The lead already has a whole list, so showing part of a new one would take comments away. Replacing the whole list also picks up edits and deletions. A partial list has no complete earlier list to protect, and Try again is what completes it. **Refuted alternative:** Ask only for comments added since the last read. It is much faster on a long thread. It lost because edited, hidden and deleted comments would stay wrong.
- **D12 — Try again continues after the last comment read (#442).** After a failed first read, Try again keeps the comments shown and continues from the last good marker. With nothing read, it starts from the first page. Opening the tab again for the same shown issue does the same. After the visit ended, the read starts from the first page. **Why:** The lead keeps the comments already on screen, and one failed request late in a long thread costs one request to repeat. The epic asks Raiden to read again when the tab is opened after a failure. One behaviour for both ways of trying again is easier to predict. The lead chose on 2027-01-01 that both continue. **Refuted alternative:** Start again from the first page. Every comment in the finished list would then be equally recent, and image addresses would be new. It lost because a late failure in a long thread would cost the whole read again.
- **D13 — A change of person starts the issue again, and every answer names its person (#442).** Each comments answer also asks GitHub for the permanent identity of the person it answered. An answer for a different person than the comments shown, kept or collected is dropped and treated as a change of person. A change of person, found this way or by Raiden's sign-in check, ends the visit, empties the kept list and drops the issue's type, description, state, pipeline labels, comment count, sub-issues, parent, dependencies, history and comments. Exactly one new visit follows. When an answer showed the change, that visit waits for a sign-in check to finish. The selected tab stays selected, as it does today. When it is Comments, its read starts again once the new visit's own issue read succeeded. It counts as a change also when the first person returns. **Why:** #440 says that no kept comments show after a different person signs in. Today a change of person does not make the sheet read its issue again, so the new person would keep the earlier person's description and count. Without the wait, the sign-in check could report the new person after the new visit had started, and the same change would start the sheet a second time. Without the visit on each issue read, Comments could start from the earlier person's read. The sign-in is taken from the browser's storage for each request, and another browser tab can replace it. Raiden checks for that only when the page gets focus, becomes visible or once a minute, so two pages of one read could come from two people. Only the answer itself says whose sign-in was used. **Refuted alternative:** Check the signed-in name before and after each request. It needs no extra field in the answer. It lost because one request can renew the sign-in and be sent again as the other person, and because a person who renamed their GitHub account would no longer match the stored name.
- **Where a comments read lives: the sheet provider holds a visit object in a ref, and the read loop stops once it is replaced or the person changed** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** One identity check before each request and on each answer covers move, Back, close, fresh open and a change of person **Refuted alternative:** State with attempt symbols, as the History hook does
- **Viewer identity: rely on viewer { id }, not checked live with a main App token** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** No such token is available in the build session, and the backend already requires this field from a GitHub App user token **Refuted alternative:** none
- **Issue reads live in the sheet provider, keyed by visit** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** Grooming and All Projects reload their layout when the person changes, which remounts the sheet and would read the issue more than once (G47) **Refuted alternative:** Keep the reads in the sheet and cache the last answer for a remount
- **The provider waits for the sign-in check through SignInController.recheck(), which chains a fresh check after a running one** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** check() is ignored while one is running and gives no way to know when its result applied **Refuted alternative:** Subscribe to the controller and count state changes, which misses a check that changes nothing
- **A refused image is told from an expired one by the browser's securitypolicyviolation event** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** D10 decides by the page's own rules, and in the extension those are github.com's header, which Raiden cannot read **Refuted alternative:** Keep a copy of the web view's img-src list and match addresses against it
- **A refreshed comment is drawn again for each new comment object, not only when its HTML changes** (a decision stub the verdict on sameera/raiden#452 confirmed). **Why:** An unchanged address would otherwise leave the failed-image text after Refresh **Refuted alternative:** Key the list by a refresh number, which also closes hidden comments the lead opened

## Deviation Rationale

none

## Named-Test Results

- G1 — named test passed at the head
- G2 — no named test result shown
- G3 — named test passed at the head
- G4 — named test passed at the head
- G5 — no named test result shown
- G6 — named test passed at the head
- G7 — named test passed at the head
- G45 — named test passed at the head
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
- G46 — named test passed at the head
- G47 — named test passed at the head
- G32 — named test passed at the head
- G33 — named test passed at the head
- G34 — named test passed at the head
- G35 — named test passed at the head
- G36 — named test passed at the head
- G37 — named test passed at the head
- G38 — named test passed at the head
- G39 — named test passed at the head
- G48 — named test passed at the head
- G40 — named test passed at the head
- G41 — named test passed at the head
- G42 — named test passed at the head
- G43 — named test passed at the head
- G44 — named test passed at the head

## Waived Stories

none

## Deferred Scope

none
