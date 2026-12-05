// @vitest-environment jsdom
// Epic #206, story #208: the backlog lists the open issues of the linked project.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { loadProjectBacklog } from "./projectbacklog.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue, type FakeItem } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await flush();
    }
}
async function open(gateway: FakeGitHub): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const rows = (): HTMLElement[] => $$<HTMLElement>(".rd-groom__body .rd-lb-row");
const refs = (): string[] => rows().map((r) => r.querySelector(".rd-ref__num")!.textContent!);

beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("fetch", vi.fn());
});
afterEach(async () => {
    await act(() => unmount?.());
    unmount = undefined;
    root.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const SYNC = { source: null, backlogProject: "P", sprints: [] };

describe("Project read: contents (epic #206, story #208)", () => {
    it("lists every open issue of the project and no issue outside it (206:G9)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }, { n: 2 }, { n: 3, inQuery: true }],
            projectItems: { P: [1, 2] },
            sync: SYNC,
        });
        await open(gateway);
        // #3 is an open issue the repository search would return, but it is not in the project.
        expect(refs()).toEqual(["#1", "#2"]);
    });

    it("lists an issue of another repository with its repository-qualified reference and its own link (206:G10, 206:G17)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }, { n: 7, repo: "acme/gadgets", title: "Gadget work" }],
            projectItems: { P: [1, "acme/gadgets#7"] },
            sync: SYNC,
        });
        await open(gateway);
        expect(refs()).toEqual(["#1", "acme/gadgets#7"]);
        const link = rows()[1]!.querySelector("a")!;
        expect(link.getAttribute("href")).toBe("https://github.com/acme/gadgets/issues/7");
        expect(rows()[0]!.querySelector("a")!.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/1");
    });

    it("leaves out draft items, pull requests and closed issues (206:G11)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }, { n: 2, state: "CLOSED" }],
            projectItems: { P: [1, { draft: true }, { pull: true }, 2] },
            sync: SYNC,
        });
        await open(gateway);
        expect(refs()).toEqual(["#1"]);
    });

    it("shows a project issue under its full chain of parents outside the project, even in another repository (206:G12)", async () => {
        const issues: FakeIssue[] = [
            { n: 10, title: "Initiative", repo: "acme/gadgets" },
            { n: 20, title: "Epic", parent: "acme/gadgets#10", repo: "acme/gadgets", state: "CLOSED" },
            { n: 30, title: "Story", parent: "acme/gadgets#20" },
        ];
        const gateway = fakeGitHub({ issues, projectItems: { P: [30] }, sync: SYNC });
        await open(gateway);
        expect(refs()).toEqual(["#30"]);
        const crumbs = $$<HTMLElement>(".rd-groom__body .rd-lb-crumb").map((c) => c.dataset.num);
        expect(crumbs).toEqual(["10", "20"]);
    });

    it("counts items whose issue the lead cannot read, lists none of them, and says how many (206:G13)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }],
            projectItems: { P: [1, { unreadable: true }, { unreadable: true }] },
            sync: SYNC,
        });
        await open(gateway);
        expect(refs()).toEqual(["#1"]);
        expect(root.querySelector(".rd-lb-unreadable")!.textContent).toMatch(/^2 project items could not be shown/);
    });

    it("says nothing about unreadable items when there are none (206:G13)", async () => {
        const gateway = fakeGitHub({ issues: [{ n: 1 }], projectItems: { P: [1] }, sync: SYNC });
        await open(gateway);
        expect(root.querySelector(".rd-lb-unreadable")).toBeNull();
    });

    it("shows a failure and no partial list when a later page fails (206:G14)", async () => {
        const issues: FakeIssue[] = Array.from({ length: 150 }, (_, i) => ({ n: i + 1 }));
        const gateway = fakeGitHub({
            issues,
            projectItems: { P: issues.map((i) => i.n) },
            sync: SYNC,
            override: (_i, request) => {
                const body = request.body as { query: string; variables: Record<string, unknown> };
                return body.query.startsWith("query ProjectBacklog") && body.variables.cursor
                    ? { ok: false, kind: "network" } as never
                    : undefined;
            },
        });
        await open(gateway);
        expect(rows()).toHaveLength(0);
        expect(root.textContent).toMatch(/The backlog could not load/);
    });

    it("reads every page of a project with more than one page of items (206:G9)", async () => {
        const issues: FakeIssue[] = Array.from({ length: 230 }, (_, i) => ({ n: i + 1 }));
        const gateway = fakeGitHub({ issues, projectItems: { P: issues.map((i) => i.n) }, sync: SYNC });
        await open(gateway);
        expect(rows()).toHaveLength(230);
    });
});

// A small seeded generator, so the property runs the same cases on every run.
function rng(seed: number): () => number {
    let s: number = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

describe("Project read: property (epic #206, story #208)", () => {
    it("keeps exactly the open issues among the project's items, whatever the mix of items (206:G9, 206:G11, 206:G13)", async () => {
        for (let seed = 1; seed <= 40; seed++) {
            const next = rng(seed);
            const issues: FakeIssue[] = [];
            const items: FakeItem[] = [];
            const want: string[] = [];
            let unreadable = 0;
            const count: number = Math.floor(next() * 12);
            for (let i = 1; i <= count; i++) {
                const kind: number = Math.floor(next() * 5);
                if (kind === 0) {
                    items.push({ draft: true });
                } else if (kind === 1) {
                    items.push({ pull: true });
                } else if (kind === 2) {
                    items.push({ unreadable: true });
                    unreadable++;
                } else {
                    const repo: string = next() < 0.5 ? "acme/widgets" : "acme/gadgets";
                    const state: "OPEN" | "CLOSED" = kind === 3 ? "OPEN" : "CLOSED";
                    issues.push({ n: i, repo, state });
                    items.push(repo === "acme/widgets" ? i : `${repo}#${i}`);
                    if (state === "OPEN") {
                        want.push(`${repo}#${i}`);
                    }
                }
            }
            // Open issues outside the project must never come back.
            issues.push({ n: 900, state: "OPEN" });
            const gateway = fakeGitHub({ issues, projectItems: { P: items } });
            const out = await loadProjectBacklog(gateway, "P");
            expect(out.ok).toBe(true);
            if (out.ok) {
                const got: string[] = out.issues.filter((i) => i.inQuery).map((i) => `${i.repo}#${i.number}`);
                expect(got.sort()).toEqual(want.sort());
                expect(out.unreadable).toBe(unreadable);
            }
        }
    });
});

describe("Project read: GitHub's errors for unreadable items", () => {
    const ISSUE = {
        content: { __typename: "Issue", id: "I_1", number: 1, title: "One", state: "OPEN", issueType: null, labels: { nodes: [] }, repository: { nameWithOwner: "acme/widgets" }, parent: null },
    };
    const page = (nodes: unknown[], errors?: unknown[]) => ({
        request: async () => ({
            ok: true as const,
            status: 200,
            body: { data: { node: { items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } }, ...(errors ? { errors } : {}) },
        }),
    });
    const denied = (at: number, type = "FORBIDDEN") => ({ type, path: ["node", "items", "nodes", at, "content"], message: "Resource not accessible by integration" });

    it("counts an item GitHub denies with FORBIDDEN or NOT_FOUND as unreadable", async () => {
        const out = await loadProjectBacklog(page([ISSUE, { content: null }, { content: null }], [denied(1), denied(2, "NOT_FOUND")]) as never, "P");
        expect(out).toMatchObject({ ok: true, unreadable: 2 });
    });

    it("fails when the error points at an item that has content", async () => {
        const out = await loadProjectBacklog(page([ISSUE, { content: null }], [denied(0)]) as never, "P");
        expect(out).toEqual({ ok: false, cause: "other" });
    });

    it("fails on any other error", async () => {
        const out = await loadProjectBacklog(page([ISSUE], [{ type: "FORBIDDEN", path: ["node", "items"], message: "no" }]) as never, "P");
        expect(out).toEqual({ ok: false, cause: "other" });
    });

    it("names a project the lead cannot read, not a general failure", async () => {
        const gateway = {
            request: async () => ({ ok: true as const, status: 200, body: { data: { node: null }, errors: [{ type: "NOT_FOUND", path: ["node"], message: "Could not resolve to a node" }] } }),
        };
        expect(await loadProjectBacklog(gateway as never, "P")).toEqual({ ok: false, cause: "cannot-read" });
    });
});
