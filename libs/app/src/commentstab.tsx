// The Comments tab of the Issue View sheet (epic #438, story #439). The read starts the first time
// the lead opens the tab. Names, dates and reasons show as plain text, and each comment's HTML is
// cleaned on its own, so one comment's markup cannot reach another.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { cleanBody } from "./cleanbody.ts";
import { applyAnswer, loadCommentPage, newRead, resumeRead, type CommentsFailure, type CommentsRead, type IssueComment } from "./comments.ts";
import type { GitHubGateway } from "./gateway.ts";
import { formatDate } from "./history.ts";
import { localToday } from "./progress.ts";

// The time the sheet shows one issue to one person (D3). A tab or layout change keeps it.
interface Visit {
    of: object | null;
    person: string | undefined;
    read: CommentsRead | null;
    // False once the signed-in person changed since the read started, also when they come back.
    same: () => boolean;
}

const startVisit = (of: object | null, person: string | undefined): Visit => ({ of, person, read: null, same: () => true });

export interface IssueComments {
    // Changes when the visit does.
    visit: object;
    // Null until the tab is opened in this visit.
    read: CommentsRead | null;
    // Starts the visit's read, unless it has one.
    open: (issueId: string | null) => void;
    // Continues a failed read.
    retry: (issueId: string | null) => void;
}

// `of` stands for the issue the sheet shows: a new one stops the read and drops it, and so does
// another person. `watchPerson` answers whether the person has stayed the same since it was called.
export function useIssueComments(gateway: GitHubGateway | undefined, of: object | null, person: string | undefined, watchPerson?: () => () => boolean): IssueComments {
    const [, setDrawn] = useState<number>(0);
    const redraw = (): void => setDrawn((n: number) => n + 1);
    const held = useRef<Visit>(startVisit(of, person));
    if (held.current.of !== of || held.current.person !== person) {
        held.current = startVisit(of, person);
    }
    const visit: Visit = held.current;
    // A sheet that is gone asks for nothing more.
    useEffect(
        () => () => {
            held.current = startVisit(null, undefined);
        },
        [],
    );
    const run = async (issueId: string | null, from: CommentsRead): Promise<void> => {
        let read: CommentsRead = from;
        // A later read of the same visit has its own watch, which ends this one.
        const same: () => boolean = visit.same;
        const current = (): boolean => held.current === visit && visit.same === same && same();
        const show = (next: CommentsRead): void => {
            read = next;
            visit.read = next;
            redraw();
        };
        show(read);
        if (!gateway || issueId === null) {
            show({ ...read, status: "failed", why: "other" });
            return;
        }
        // One page at a time, checked before each request and on each answer.
        while (read.status === "reading" && current()) {
            const answer = await loadCommentPage(gateway, issueId, read.marker);
            if (!current()) {
                return;
            }
            show(applyAnswer(read, answer));
        }
    };
    return {
        visit,
        read: visit.same() ? visit.read : null,
        open(issueId: string | null): void {
            if (visit.read && visit.same()) {
                return;
            }
            visit.same = watchPerson?.() ?? (() => true);
            void run(issueId, newRead());
        },
        retry(issueId: string | null): void {
            if (visit.read?.status === "failed" && visit.same()) {
                void run(issueId, resumeRead(visit.read));
            }
        },
    };
}

const WHY: Record<CommentsFailure, string> = {
    "sign-in-needed": "Your sign-in has ended. Sign in again to read them.",
    permission: "You may not have permission to read them, or Raiden cannot access their repository.",
    network: "The network request failed.",
    "rate-limit": "GitHub's rate limit was reached. Try again later.",
    other: "GitHub did not return them.",
    person: "The signed-in person changed.",
};

// The comment's cleaned HTML, or a note when cleaning leaves no text and no image.
function CommentBody({ html }: { html: string }): VNode {
    const host = useRef<HTMLDivElement>(null);
    const cleaned: DocumentFragment = useMemo(() => cleanBody(html, document), [html]);
    const empty: boolean = useMemo(() => (cleaned.textContent ?? "").trim() === "" && !cleaned.querySelector("img"), [cleaned]);
    useEffect(() => {
        host.current?.replaceChildren(cleaned);
    }, [cleaned]);
    return empty ? <p class="rd-comments__empty rd-text-small">Raiden cannot show this comment's content.</p> : <div class="rd-issue-sheet__body rd-comments__body" ref={host} />;
}

function Comment({ comment, today }: { comment: IssueComment; today: string }): VNode {
    // A hidden comment's text and images are not on the page until the lead opens it (D5).
    const [opened, setOpened] = useState<boolean>(false);
    return (
        <li class="rd-comments__item">
            <div class="rd-comments__meta rd-text-small">
                <span class="rd-comments__who">{comment.author}</span>
                <span>{formatDate(localToday(new Date(comment.createdAt)), today)}</span>
            </div>
            {comment.hidden && (
                <div class="rd-comments__hidden rd-text-small">
                    <span>Hidden on GitHub{comment.reason ? `: ${comment.reason}` : ""}</span>
                    <button type="button" class="rd-btn rd-btn--sm" aria-expanded={opened} onClick={() => setOpened(!opened)}>
                        {opened ? "Hide comment" : "Show comment"}
                    </button>
                </div>
            )}
            {(!comment.hidden || opened) && <CommentBody html={comment.html} />}
        </li>
    );
}

function Status({ children }: { children: string }): VNode {
    return (
        <p class="rd-issue-sheet__status rd-text-small" role="status">
            {children}
        </p>
    );
}

export function CommentsPanel({ read, onRetry }: { read: CommentsRead | null; onRetry: () => void }): VNode {
    if (!read || (read.status === "reading" && read.total === null)) {
        return <Status>Loading the comments.</Status>;
    }
    if (read.status === "done" && read.comments.length === 0) {
        return <p class="rd-issue-sheet__empty">No comments yet</p>;
    }
    const today: string = localToday();
    const shown: boolean = read.comments.length > 0;
    // Said above the first comment and below the last, so a lead at either end sees it (D7).
    const note = (): VNode | false => {
        if (read.status === "done") {
            return false;
        }
        if (read.status === "reading") {
            return (
                <div class="rd-comments__note" role="status">
                    <span>
                        This list is not complete. {read.comments.length} of {read.total} read.
                    </span>
                </div>
            );
        }
        return (
            <div class="rd-comments__note" role="status">
                <span>
                    {shown ? "The rest are missing." : "The comments could not be loaded."} {WHY[read.why ?? "other"]}
                </span>
                <button type="button" class="rd-btn rd-btn--sm" onClick={onRetry}>
                    Try again
                </button>
            </div>
        );
    };
    return (
        <div class="rd-comments">
            {note()}
            <ol class="rd-comments__list" aria-label="Comments">
                {read.comments.map((comment: IssueComment) => (
                    <Comment key={comment.id} comment={comment} today={today} />
                ))}
            </ol>
            {/* With no comment shown there is one end, so the note shows once. */}
            {shown && note()}
        </div>
    );
}
