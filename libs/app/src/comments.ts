// An issue's comments, read a page at a time (epic #438, story #439). Everything here is pure but
// the one request, which goes through the host's gateway as the signed-in person.
import type { GitHubFailureKind, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";

// By the issue's permanent identity, each page starting after the last comment read (D2). Every
// answer names the person GitHub answered (D13).
const COMMENTS: string = `query IssueComments($id: ID!, $after: String) {
  viewer { id }
  node(id: $id) {
    ... on Issue {
      comments(first: 100, after: $after) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { id author { login } createdAt bodyHTML isMinimized minimizedReason }
      }
    }
  }
}`;

export interface IssueComment {
    id: string;
    // The GitHub login, or "ghost" for a deleted account (D6).
    author: string;
    createdAt: string;
    html: string;
    // Hidden on GitHub, and why when GitHub says (D5).
    hidden: boolean;
    reason: string | null;
}

// "person" is an answer for a different person than the comments shown were read as.
export type CommentsFailure = GitHubFailureKind | "person";

export type PageAnswer =
    | { ok: true; viewer: string; total: number; comments: IssueComment[]; cursor: string | null; more: boolean }
    | { ok: false; why: CommentsFailure; viewer: string | null };

export interface CommentsRead {
    status: "reading" | "done" | "failed";
    why?: CommentsFailure;
    comments: IssueComment[];
    // Where the next page starts: the end of the last page taken.
    marker: string | null;
    // GitHub's newest total from this read.
    total: number | null;
    // The person the comments were read as.
    viewer: string | null;
    // Shown from the kept list, with no read in this visit.
    kept?: boolean;
}

// The finished reads of up to 10 issues, by permanent identity, in the order they finished. They
// are in page memory only and all read as one person (epic #438, story #440, D9).
export type KeptComments = ReadonlyMap<string, CommentsRead>;

export const KEPT_LIMIT: number = 10;

// Only a finished read is kept. An issue past the limit drops the one whose read finished first.
export function keepRead(kept: KeptComments, issueId: string, read: CommentsRead): KeptComments {
    if (read.status !== "done") {
        return kept;
    }
    const next: Map<string, CommentsRead> = new Map(kept);
    next.set(issueId, read);
    for (const first of next.keys()) {
        if (next.size <= KEPT_LIMIT) {
            break;
        }
        next.delete(first);
    }
    return next;
}

// The person the kept comments were read as, or null when none are kept.
export function keptViewer(kept: KeptComments): string | null {
    return kept.values().next().value?.viewer ?? null;
}

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | null {
    return typeof value === "object" && value !== null ? (value as Fields) : null;
}

function readComment(value: unknown): IssueComment | null {
    const c: Fields | null = fields(value);
    if (!c || typeof c.id !== "string" || typeof c.createdAt !== "string" || Number.isNaN(Date.parse(c.createdAt))) {
        return null;
    }
    if (typeof c.bodyHTML !== "string" || typeof c.isMinimized !== "boolean" || (c.minimizedReason !== null && typeof c.minimizedReason !== "string")) {
        return null;
    }
    const login: unknown = fields(c.author)?.login;
    if (c.author !== null && typeof login !== "string") {
        return null;
    }
    return { id: c.id, author: typeof login === "string" ? login : "ghost", createdAt: c.createdAt, html: c.bodyHTML, hidden: c.isMinimized, reason: c.minimizedReason };
}

function failureOf(errors: unknown[]): GitHubFailureKind {
    const types: unknown[] = errors.map((e) => fields(e)?.type);
    if (types.includes("RATE_LIMITED")) {
        return "rate-limit";
    }
    return types.some((t) => t === "FORBIDDEN" || t === "NOT_FOUND") ? "permission" : "other";
}

// One answer, asked for the comments after `after`. It is taken whole or not at all.
export function readCommentPage(result: GitHubResult, after: string | null): PageAnswer {
    if (!result.ok) {
        return { ok: false, why: result.kind, viewer: null };
    }
    const body: Fields | null = fields(result.body);
    const data: Fields | null = fields(body?.data);
    const id: unknown = fields(data?.viewer)?.id;
    const viewer: string | null = typeof id === "string" && id !== "" ? id : null;
    const failed = (why: GitHubFailureKind): PageAnswer => ({ ok: false, why, viewer });
    if (Array.isArray(body?.errors) && body.errors.length > 0) {
        return failed(failureOf(body.errors as unknown[]));
    }
    const side: Fields | null = fields(fields(data?.node)?.comments);
    const info: Fields | null = fields(side?.pageInfo);
    if (viewer === null || !side || typeof side.totalCount !== "number" || !Array.isArray(side.nodes) || !info || typeof info.hasNextPage !== "boolean") {
        return failed("other");
    }
    const cursor: unknown = info.endCursor;
    if (cursor !== null && typeof cursor !== "string") {
        return failed("other");
    }
    // A marker that does not move would ask for the same page again.
    if ((cursor !== null && cursor === after) || (info.hasNextPage && cursor === null)) {
        return failed("other");
    }
    const comments: (IssueComment | null)[] = (side.nodes as unknown[]).map(readComment);
    if (comments.some((c) => c === null)) {
        return failed("other");
    }
    return { ok: true, viewer, total: side.totalCount, comments: comments as IssueComment[], cursor, more: info.hasNextPage };
}

export function loadCommentPage(gateway: GitHubGateway, issueId: string, after: string | null): Promise<PageAnswer> {
    return gateway.request({ path: "/graphql", method: "POST", body: { query: COMMENTS, variables: { id: issueId, after } } }).then(
        (result: GitHubResult) => readCommentPage(result, after),
        (): PageAnswer => ({ ok: false, why: "network", viewer: null }),
    );
}

export function newRead(): CommentsRead {
    return { status: "reading", comments: [], marker: null, total: null, viewer: null };
}

// The read after one more answer. A comment already there is skipped, and the comments shown keep
// their places. An answer for another person is never added: it drops what was read.
export function applyAnswer(read: CommentsRead, answer: PageAnswer): CommentsRead {
    if (read.viewer !== null && answer.viewer !== null && answer.viewer !== read.viewer) {
        return { ...newRead(), status: "failed", why: "person" };
    }
    if (!answer.ok) {
        return { ...read, status: "failed", why: answer.why };
    }
    const seen: Set<string> = new Set(read.comments.map((c) => c.id));
    const added: IssueComment[] = [];
    for (const comment of answer.comments) {
        if (!seen.has(comment.id)) {
            seen.add(comment.id);
            added.push(comment);
        }
    }
    return { status: answer.more ? "reading" : "done", comments: [...read.comments, ...added], marker: answer.cursor ?? read.marker, total: answer.total, viewer: answer.viewer };
}

// A failed read, to be continued after the last comment read (D12).
export function resumeRead(read: CommentsRead): CommentsRead {
    return { status: "reading", comments: read.comments, marker: read.marker, total: read.total, viewer: read.viewer };
}

// The number on the Comments tab: the issue read's until a read finishes, then that read's total (D8).
// Showing kept comments finishes no read.
export function commentCount(issueCount: number | null, read: CommentsRead | null): number | undefined {
    return (read?.status === "done" && !read.kept ? read.total : issueCount) ?? undefined;
}
