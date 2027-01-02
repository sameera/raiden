// @vitest-environment jsdom
// Epic #206, story #209: the repository backlog stays when no project is linked, and the
// behaviour the project backlog leaves as it was.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeSync } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await flush();
    }
}
async function open(gateway: FakeGitHub, repo: RepoStore = createRepoStore(WIDGETS)): Promise<RepoStore> {
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo,
        });
    });
    await settle();
    return repo;
}
const rows = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-groom__body .rd-lb-row"));
const refs = (): string[] => rows().map((r) => r.querySelector(".rd-ref__num")!.textContent!);
const queryOf = (g: FakeGitHub): string[] =>
    g.requests.map((r) => (r.body as { variables?: { q?: string } })?.variables?.q).filter((q): q is string => typeof q === "string");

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

describe("Fallback to the repository backlog (epic #206, story #209)", () => {
    it("lists the repository's open issues, by today's search, when the sync names no project (206:G6)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }, { n: 2 }, { n: 3, state: "CLOSED" }, { n: 4, inQuery: false }],
            projectItems: { P: [4] },
            sync: { source: null, backlogProject: null, sprints: [] },
        });
        await open(gateway);
        expect(refs()).toEqual(["#1", "#2"]);
        expect(queryOf(gateway)).toContain("repo:acme/widgets is:issue state:open");
        expect(root.querySelector(".rd-lb-unreadable")).toBeNull();
    });

    it("lists the repository's open issues on a reload after the only linked project is removed (206:G7)", async () => {
        const sync: FakeSync = { source: null, backlogProject: "P", sprints: [] };
        const gateway = fakeGitHub({ issues: [{ n: 1 }, { n: 2 }, { n: 9, inQuery: false }], projectItems: { P: [9] }, sync });
        await open(gateway);
        expect(refs()).toEqual(["#9"]);
        await act(() => unmount?.());
        unmount = undefined;
        sync.backlogProject = null;
        await open(gateway);
        expect(refs()).toEqual(["#1", "#2"]);
    });

    it("shows the sync's failure, reads no repository search, and lists no repository issue (206:G8)", async () => {
        for (const [result, text] of [
            [{ ok: false, kind: "network" }, "backend is not available"],
            [{ ok: false, kind: "permission", reason: "project-unreadable" }, "Ask its owner for access"],
        ] as const) {
            const gateway = fakeGitHub({ issues: [{ n: 1 }, { n: 2 }], sync: () => result });
            await open(gateway);
            expect(rows()).toHaveLength(0);
            expect(root.querySelector(".rd-lb-failed")!.textContent).toContain(text);
            expect(queryOf(gateway)).toEqual([]);
            await act(() => unmount?.());
            unmount = undefined;
        }
    });
});

describe("Behaviour the project backlog preserves (epic #206)", () => {
    it("starts a new load on a repository change and drops the answer for the previous one (206:G18)", async () => {
        const synced: string[] = [];
        const gateway = fakeGitHub({
            issues: [{ n: 1, title: "Widget issue" }],
            projectItems: { P: [1] },
            sync: (request) => {
                synced.push((request.body as { name: string }).name);
                return {
                    ok: true,
                    status: 200,
                    body: { source: null, backlogProject: null, sprints: [], milestones: [], goals: [], assignments: [], orders: [], mayEdit: false },
                };
            },
        });
        const repo = await open(gateway);
        expect(synced).toEqual(["widgets"]);
        expect(queryOf(gateway)).toEqual(["repo:acme/widgets is:issue state:open"]);
        await act(() => repo.set(GADGETS));
        await settle();
        expect(synced).toEqual(["widgets", "gadgets"]);
        expect(queryOf(gateway)).toEqual(["repo:acme/widgets is:issue state:open", "repo:acme/gadgets is:issue state:open"]);
        expect(refs()).not.toContain("#1");
    });

    it("renders no page and sends no project or backlog request while the repository is none (206:G19)", async () => {
        const gateway = fakeGitHub({ issues: [{ n: 1 }], projectItems: { P: [1] }, sync: { source: null, backlogProject: "P", sprints: [] } });
        await open(gateway, createRepoStore(null));
        expect(gateway.requests).toHaveLength(0);
        expect(root.querySelector(".rd-groom")).toBeNull();
    });

    it("sends every request through the host's gateway, with no direct network call (206:G20)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1 }, { n: 2, repo: "acme/gadgets" }],
            projectItems: { P: [1, "acme/gadgets#2"] },
            sync: { source: null, backlogProject: "P", sprints: [] },
        });
        await open(gateway);
        expect(gateway.requests.length).toBeGreaterThan(0);
        expect(globalThis.fetch).not.toHaveBeenCalled();
        for (const request of gateway.requests) {
            expect(["backend", "github"]).toContain((request as { to?: string }).to ?? "github");
        }
    });
});
