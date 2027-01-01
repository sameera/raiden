// @vitest-environment jsdom
// Story #439 (epic #438): reading an issue's comments, page by page.
import { describe, expect, it } from "vitest";
import { createGitHubClient, type GitHubRequest, type GitHubResult, type SignInRecord } from "@raiden/shared";
import { applyAnswer, commentCount, KEPT_LIMIT, keepRead, keptViewer, loadCommentPage, newRead, readCommentPage, resumeRead, type CommentsRead, type IssueComment, type KeptComments, type PageAnswer } from "./comments.ts";

// A small seeded generator, so a failing case can be rerun.
function lcg(seed: number): () => number {
    let s: number = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

const comment = (n: number): IssueComment => ({ id: `C_${n}`, author: `user${n % 3}`, createdAt: "2026-12-01T12:00:00Z", html: `<p>${n}</p>`, hidden: false, reason: null });

const node = (n: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id: `C_${n}`, author: { login: "ada" }, createdAt: "2026-12-01T12:00:00Z", bodyHTML: `<p>${n}</p>`, isMinimized: false, minimizedReason: null, ...extra });

const answer = (nodes: unknown[], total: number = nodes.length, cursor: string | null = null, more: boolean = false, viewer: string = "U_ada"): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { viewer: { id: viewer }, node: { comments: { totalCount: total, pageInfo: { hasNextPage: more, endCursor: cursor }, nodes } } } },
});

const page = (numbers: number[], total: number, cursor: string | null, more: boolean, viewer: string = "U_ada"): PageAnswer => ({ ok: true, viewer, total, comments: numbers.map(comment), cursor, more });

interface Outcome {
    read: CommentsRead;
    sent: (string | null)[];
}

// Reads a thread of `total` comments in random page sizes, failing at random and trying again.
// A page may repeat comments the one before it gave.
function randomRead(next: () => number, check: (read: CommentsRead) => void): Outcome {
    const total: number = Math.floor(next() * 40);
    const sent: (string | null)[] = [];
    let read: CommentsRead = newRead();
    let guard: number = 0;
    while (read.status !== "done" && guard++ < 500) {
        if (read.status === "failed") {
            read = resumeRead(read);
        }
        sent.push(read.marker);
        const from: number = read.marker === null ? 0 : Number(read.marker);
        if (next() < 0.25) {
            read = applyAnswer(read, { ok: false, why: "network", viewer: null });
        } else {
            const to: number = Math.min(total, from + 1 + Math.floor(next() * 7));
            const again: number = Math.floor(next() * 3);
            const numbers: number[] = Array.from({ length: to - Math.max(0, from - again) }, (_, i) => Math.max(0, from - again) + i);
            read = applyAnswer(read, page(numbers, total, to > from ? String(to) : null, to < total));
        }
        check(read);
    }
    return { read, sent };
}

describe("reading the comments (story #439)", () => {
    it("shows every comment once in GitHub's order with the read count and total, through failures and retries (438:G3, 438:G4, 438:G8, 438:G11, 438:G13, 438:G16)", () => {
        const next: () => number = lcg(439);
        for (let i = 0; i < 300; i++) {
            let before: IssueComment[] = [];
            let marker: string | null = null;
            const { read, sent } = randomRead(next, (now: CommentsRead) => {
                // What was shown stays, in place, and new comments go below.
                expect(now.comments.slice(0, before.length)).toEqual(before);
                expect(new Set(now.comments.map((c) => c.id)).size).toBe(now.comments.length);
                if (now.status === "failed") {
                    expect(now.marker).toBe(marker);
                    expect(now.why).toBe("network");
                }
                if (now.status === "done") {
                    expect(now.comments.length).toBe(now.total);
                }
                before = now.comments;
                marker = now.marker;
            });
            expect(read.status).toBe("done");
            expect(read.comments.map((c) => c.id)).toEqual(Array.from({ length: read.total! }, (_, n) => `C_${n}`));
            for (let at = 1; at < sent.length; at++) {
                expect(Number(sent[at] ?? 0)).toBeGreaterThanOrEqual(Number(sent[at - 1] ?? 0));
            }
        }
    });

    it("keeps the tab's count until a read finishes, then takes that read's total (438:G24, 438:G25)", () => {
        const next: () => number = lcg(8);
        expect(commentCount(0, null)).toBe(0);
        expect(commentCount(null, null)).toBeUndefined();
        for (let i = 0; i < 200; i++) {
            const issueCount: number | null = next() < 0.2 ? null : Math.floor(next() * 50);
            expect(commentCount(issueCount, null)).toBe(issueCount ?? undefined);
            randomRead(next, (now: CommentsRead) => {
                expect(commentCount(issueCount, now)).toBe(now.status === "done" ? now.total : (issueCount ?? undefined));
            });
        }
    });

    it("drops an answer for a different person, with every comment read as the first one (438:G46)", () => {
        const next: () => number = lcg(46);
        for (let i = 0; i < 200; i++) {
            let read: CommentsRead = newRead();
            const pages: number = 1 + Math.floor(next() * 4);
            for (let n = 0; n < pages; n++) {
                read = applyAnswer(read, page([n], pages + 1, String(n + 1), true));
            }
            const other: PageAnswer = next() < 0.5 ? page([pages], pages + 1, null, false, "U_bob") : { ok: false, why: "other", viewer: "U_bob" };
            const after: CommentsRead = applyAnswer(read, other);
            expect(after).toEqual({ ...newRead(), status: "failed", why: "person" });
        }
    });

    it("reads a page's author, date, HTML, hidden state and reason, and shows a deleted account as ghost (438:G3, 438:G7)", () => {
        const read: PageAnswer = readCommentPage(answer([node(1, { author: null }), node(2, { isMinimized: true, minimizedReason: "spam" })], 2), null);
        expect(read).toEqual({
            ok: true,
            viewer: "U_ada",
            total: 2,
            cursor: null,
            more: false,
            comments: [
                { id: "C_1", author: "ghost", createdAt: "2026-12-01T12:00:00Z", html: "<p>1</p>", hidden: false, reason: null },
                { id: "C_2", author: "ada", createdAt: "2026-12-01T12:00:00Z", html: "<p>2</p>", hidden: true, reason: "spam" },
            ],
        });
    });

    it("names every deleted account ghost and keeps every other login, whatever the mix (438:G7)", () => {
        const next: () => number = lcg(7);
        for (let i = 0; i < 200; i++) {
            const logins: (string | null)[] = Array.from({ length: Math.floor(next() * 20) }, (_, n) => (next() < 0.4 ? null : `user${n}`));
            const read: PageAnswer = readCommentPage(answer(logins.map((login, n) => node(n, { author: login === null ? null : { login } }))), null);
            expect(read.ok && read.comments.map((c) => c.author)).toEqual(logins.map((login) => login ?? "ghost"));
        }
    });

    it("fails a page that misses a field, reports errors or repeats the marker, and takes none of its comments, whatever field is gone (438:G11, 438:G12)", () => {
        const fields: string[] = ["id", "author", "createdAt", "bodyHTML", "isMinimized", "minimizedReason"];
        const next: () => number = lcg(12);
        for (let i = 0; i < 200; i++) {
            const count: number = 1 + Math.floor(next() * 5);
            const bad: number = Math.floor(next() * count);
            const field: string = fields[Math.floor(next() * fields.length)]!;
            const nodes = Array.from({ length: count }, (_, n) => node(n, n === bad ? { [field]: undefined } : {}));
            const failed: PageAnswer = readCommentPage(answer(nodes, count), null);
            expect(failed, field).toEqual({ ok: false, why: "other", viewer: "U_ada" });
        }
        const good = answer([node(1)], 2, "next", true) as { ok: true; status: number; body: { data: unknown } };
        expect(readCommentPage({ ...good, body: { ...good.body, errors: [{ type: "FORBIDDEN" }] } }, null)).toMatchObject({ ok: false, why: "permission" });
        expect(readCommentPage({ ...good, body: { ...good.body, errors: [{ type: "RATE_LIMITED" }] } }, null)).toMatchObject({ ok: false, why: "rate-limit" });
        expect(readCommentPage(good, "next")).toMatchObject({ ok: false, why: "other" });
        expect(readCommentPage(answer([node(1)], 2, null, true), null)).toMatchObject({ ok: false });
        expect(readCommentPage({ ok: true, status: 200, body: { data: { viewer: { id: "U_ada" }, node: null } } }, null)).toMatchObject({ ok: false });
        expect(readCommentPage({ ok: true, status: 200, body: { data: { node: { comments: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } } } } }, null)).toMatchObject({ ok: false });
        expect(readCommentPage({ ok: false, kind: "network" }, null)).toEqual({ ok: false, why: "network", viewer: null });
    });

    it("asks by permanent identity, 100 a page after the marker, with a query that writes nothing (438:G13, 438:G41)", async () => {
        const seen: GitHubRequest[] = [];
        const gateway = { request: async (r: GitHubRequest): Promise<GitHubResult> => (seen.push(r), answer([])) };
        await loadCommentPage(gateway, "I_4", null);
        await loadCommentPage(gateway, "I_4", "abc");
        const bodies = seen.map((r) => r.body as { query: string; variables: unknown });
        expect(bodies.map((b) => b.variables)).toEqual([{ id: "I_4", after: null }, { id: "I_4", after: "abc" }]);
        for (const { query } of bodies) {
            expect(query.startsWith("query IssueComments")).toBe(true);
            expect(query).not.toMatch(/mutation/);
            expect(query).toMatch(/comments\(first: 100, after: \$after\)/);
            expect(query).toMatch(/viewer \{ id \}/);
        }
    });

    it("sends each request as the signed-in person through the shared client, and no answer carries the token (438:G44)", async () => {
        const record: SignInRecord = { login: "ada", accessToken: "secret-token" };
        const sent: { url: string; auth: string | undefined }[] = [];
        const client = createGitHubClient({
            settings: { clientId: "x", backendUrl: "https://backend.example" },
            records: { get: async () => record, set: async () => undefined },
            fetch: (async (url: string, init: RequestInit) => {
                sent.push({ url, auth: (init.headers as Record<string, string>).authorization });
                return new Response(JSON.stringify((answer([node(1)]) as { body: unknown }).body));
            }) as typeof fetch,
        });
        const seen: GitHubRequest[] = [];
        const read: PageAnswer = await loadCommentPage({ request: (r) => (seen.push(r), client.request(r)) }, "I_4", null);
        expect(sent).toEqual([{ url: "https://api.github.com/graphql", auth: "Bearer secret-token" }]);
        expect(JSON.stringify([seen, read])).not.toContain("secret-token");
        expect(Object.keys(seen[0]!).sort()).toEqual(["body", "method", "path"]);
    });

    it("reads a rejected request as a network failure (438:G12)", async () => {
        expect(await loadCommentPage({ request: () => Promise.reject(new Error("down")) }, "I_4", null)).toEqual({ ok: false, why: "network", viewer: null });
    });

    it("keeps at most 10 finished reads, dropping the one finished first, and never an unfinished one (438:G28, 438:G29, 438:G30)", () => {
        const next: () => number = lcg(28);
        for (let i = 0; i < 200; i++) {
            let kept: KeptComments = new Map();
            // The issues that should be kept, the one finished first in front.
            const order: string[] = [];
            for (let n = 0; n < 60; n++) {
                const id: string = `I_${n}`;
                const status: CommentsRead["status"] = next() < 0.3 ? (next() < 0.5 ? "failed" : "reading") : "done";
                // Showing an earlier entry changes nothing, so the order is that of finishing alone.
                kept.get(order[Math.floor(next() * order.length)] ?? "");
                kept = keepRead(kept, id, { ...newRead(), status, viewer: "U_ada" });
                if (status === "done") {
                    order.push(id);
                }
                while (order.length > KEPT_LIMIT) {
                    order.shift();
                }
                expect([...kept.keys()]).toEqual(order);
            }
            expect(KEPT_LIMIT).toBe(10);
        }
    });

    it("never adds an answer for another person than the kept comments' to a first read (438:G46)", () => {
        const next: () => number = lcg(146);
        for (let i = 0; i < 200; i++) {
            const kept: KeptComments = keepRead(new Map(), "I_1", { ...newRead(), status: "done", viewer: `U_${Math.floor(next() * 3)}` });
            const viewer: string = `U_${Math.floor(next() * 3)}`;
            const after: CommentsRead = applyAnswer({ ...newRead(), viewer: keptViewer(kept) }, page([1], 1, null, false, viewer));
            expect(after.why === "person").toBe(viewer !== keptViewer(kept));
            expect(after.comments.length).toBe(viewer === keptViewer(kept) ? 1 : 0);
        }
    });

    it("replaces a refreshed issue where it stands and drops none (438:G38)", () => {
        const next: () => number = lcg(38);
        for (let i = 0; i < 200; i++) {
            let kept: KeptComments = new Map();
            const count: number = 1 + Math.floor(next() * KEPT_LIMIT);
            for (let n = 0; n < count; n++) {
                kept = keepRead(kept, `I_${n}`, { ...newRead(), status: "done", viewer: "U_ada" });
            }
            const order: string[] = [...kept.keys()];
            const id: string = order[Math.floor(next() * order.length)]!;
            const read: CommentsRead = { ...newRead(), status: "done", viewer: "U_ada", total: i };
            const after: KeptComments = keepRead(kept, id, read);
            expect([...after.keys()]).toEqual(order);
            expect(after.get(id)).toBe(read);
        }
    });
});
