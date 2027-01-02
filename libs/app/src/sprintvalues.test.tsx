// @vitest-environment jsdom
// The sprint values step: each query issue's iteration on the sync source, read after the backlog
// search and the sync have answered, in batches sent at once (D6, G13, G24).
import type { GitHubRequest } from "@raiden/shared";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions, type FakeSync } from "./testing/fakegraph.ts";
import { SPRINT_BATCH } from "./sprintvalues.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-11-02", "2026-11-15"), sprint("b", "2026-11-16", "2026-11-29")];
const inA: [string, string, string] = ["P", "F", "a"];
const inB: [string, string, string] = ["P", "F", "b"];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
};

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function mount(gateway: FakeGitHub): Promise<RepoStore> {
    const repo: RepoStore = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo,
        });
    });
    await settle();
    return repo;
}

async function open(issues: FakeIssue[], sync: FakeSync = { source: SOURCE, sprints: SPRINTS }, rest: Partial<FakeOptions> = {}): Promise<FakeGitHub> {
    const gateway = fakeGitHub({ issues, sync, ...rest });
    await mount(gateway);
    return gateway;
}

type Body = { query: string; variables: Record<string, unknown> };
const isSprintValues = (r: GitHubRequest): boolean => (r.body as Body).query.startsWith("query SprintValues");
const sprintReads = (gateway: FakeGitHub): Body[] => gateway.requests.filter(isSprintValues).map((r) => r.body as Body);
const bandNums = (id: string): string[] =>
    Array.from(root.querySelectorAll<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-lb-row`), (r) => r.dataset.num!);
const tryAgain = (): HTMLButtonElement[] => Array.from(root.querySelectorAll("button")).filter((b) => b.textContent === "Try again");
const failed = (): void => {
    expect(root.querySelector(".rd-band")).toBeNull();
    expect(tryAgain()).toHaveLength(1);
};

describe("the sprint values step", () => {
    it("reads the sprint values of the query issues only, and places each issue in its band", async () => {
        const gateway = await open([
            { n: 1, title: "Initiative", state: "CLOSED", sprints: [inB] },
            { n: 2, parent: 1, sprints: [inA] },
            { n: 3, parent: 1 },
        ]);
        const ids: unknown[] = sprintReads(gateway).flatMap((b) => b.variables.ids as string[]);
        expect(ids.sort()).toEqual([idOf("acme/widgets", 2), idOf("acme/widgets", 3)]);
        expect(bandNums("F#a")).toEqual(["2"]);
        expect(bandNums("F#b")).toEqual([]);
    });

    it("reads no sprint values in the backlog search", async () => {
        const gateway = await open([{ n: 1, sprints: [inA] }]);
        const searches: Body[] = gateway.requests.map((r) => r.body as Body).filter((b) => b.query.startsWith("query Backlog"));
        expect(searches.length).toBeGreaterThan(0);
        expect(searches.every((b) => !b.query.includes("projectItems"))).toBe(true);
    });

    it("sends every batch before any answer arrives", async () => {
        const count: number = SPRINT_BATCH + 5;
        let seen: number = 0;
        let release: () => void = () => undefined;
        const all = new Promise<void>((r) => (release = r));
        const issues: FakeIssue[] = Array.from({ length: count }, (_, i) => ({ n: i + 1, sprints: [inA] }));
        const gateway = await open(issues, { source: SOURCE, sprints: SPRINTS }, {
            override: async (_i, request) => {
                if (isSprintValues(request)) {
                    seen++;
                    if (seen === 2) {
                        release();
                    }
                    await all;
                }
                return undefined;
            },
        });
        const reads: Body[] = sprintReads(gateway);
        expect(reads.map((b) => (b.variables.ids as string[]).length)).toEqual([SPRINT_BATCH, 5]);
        expect(bandNums("F#a")).toHaveLength(count);
    });

    it("reads the value by the field's name when the sync names it, and checks project and field identity", async () => {
        const gateway = await open(
            [
                { n: 1, sprints: [inB] },
                // Another project with a field of the same name: its value is not the source's.
                { n: 2, sprints: [["Q", "G", "a"]] },
            ],
            { source: { ...SOURCE, fieldName: "Iteration" }, sprints: SPRINTS },
            { fieldNames: { G: "Iteration" } },
        );
        const reads: Body[] = sprintReads(gateway);
        expect(reads.every((b) => b.variables.field === "Iteration" && b.query.includes("fieldValueByName"))).toBe(true);
        expect(bandNums("F#b")).toEqual(["1"]);
        expect(bandNums("F#a")).toEqual([]);
    });

    it("reads every value of each item when the sync names no field", async () => {
        const gateway = await open([{ n: 1, sprints: [inB] }]);
        const reads: Body[] = sprintReads(gateway);
        expect(reads.every((b) => b.variables.field === undefined && b.query.includes("fieldValues"))).toBe(true);
        expect(bandNums("F#b")).toEqual(["1"]);
    });

    it("fails the load when GitHub reports more project items than it returned, read by name (G24)", async () => {
        await open([{ n: 1, sprints: [inA], moreValues: true }], { source: { ...SOURCE, fieldName: "Iteration" }, sprints: SPRINTS });
        failed();
    });

    it("fails the load when GitHub reports more field values than it returned (G24)", async () => {
        await open([{ n: 1, sprints: [inA], moreFieldValues: true }]);
        failed();
    });

    it("fails the load when one batch reports errors, and Try again loads it (G13)", async () => {
        let failing: boolean = true;
        const issues: FakeIssue[] = Array.from({ length: SPRINT_BATCH + 1 }, (_, i) => ({ n: i + 1, sprints: [inA] }));
        let reads: number = 0;
        await open(issues, { source: SOURCE, sprints: SPRINTS }, {
            override: (_i, request) => {
                if (isSprintValues(request) && failing && ++reads === 2) {
                    return { ok: true, status: 200, body: { data: { nodes: [null] }, errors: [{ type: "INTERNAL", message: "Something went wrong" }] } };
                }
                return undefined;
            },
        });
        failed();
        expect(root.textContent).toContain("The backlog could not load");
        failing = false;
        await act(async () => tryAgain()[0]!.click());
        await settle();
        expect(bandNums("F#a")).toHaveLength(SPRINT_BATCH + 1);
    });

    it("fails the load when a batch answers for other issues than it asked for", async () => {
        await open([{ n: 1, sprints: [inA] }], { source: SOURCE, sprints: SPRINTS }, {
            override: (_i, request) =>
                isSprintValues(request)
                    ? { ok: true, status: 200, body: { data: { nodes: [{ id: "I_other", projectItems: { pageInfo: { hasNextPage: false }, nodes: [] } }] } } }
                    : undefined,
        });
        failed();
    });

    it("reads no sprint values when the sync names no source, and shows every issue with no sprint", async () => {
        const raiden = { ...sprint("r", "2026-11-02", "2026-11-15"), id: "own", field: "", iteration: "", origin: "raiden" };
        const gateway = await open([{ n: 1, sprints: [inA] }, { n: 2 }], { source: null, sprints: [raiden] });
        expect(sprintReads(gateway)).toHaveLength(0);
        expect(root.querySelector('.rd-band[data-sprint="own"]')).not.toBeNull();
        expect(bandNums("own")).toEqual([]);
        expect(Array.from(root.querySelectorAll<HTMLElement>('[data-band="none"] .rd-lb-row'), (r) => r.dataset.num).sort()).toEqual(["1", "2"]);
    });

    it("shows no bands while the sprint values are still being read", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((r) => (release = r));
        await open([{ n: 1, sprints: [inA] }], { source: SOURCE, sprints: SPRINTS }, {
            override: async (_i, request) => {
                if (isSprintValues(request)) {
                    await held;
                }
                return undefined;
            },
        });
        expect(root.querySelector(".rd-band")).toBeNull();
        release();
        await settle();
        expect(bandNums("F#a")).toEqual(["1"]);
    });

    it("drops an answer read for an earlier repository (G12)", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((r) => (release = r));
        let reads: number = 0;
        const gateway = fakeGitHub({
            issues: [{ n: 1, sprints: [inA] }],
            sync: { source: SOURCE, sprints: SPRINTS },
            override: async (_i, request) => {
                if (!isSprintValues(request)) {
                    return undefined;
                }
                if (++reads === 1) {
                    // The earlier repository's answer arrives last, and says sprint a.
                    await held;
                    return undefined;
                }
                const ids: string[] = (request.body as Body).variables.ids as string[];
                const nodes = ids.map((x) => ({
                    id: x,
                    projectItems: {
                        pageInfo: { hasNextPage: false },
                        nodes: [{ project: { id: "P" }, fieldValues: { pageInfo: { hasNextPage: false }, nodes: [{ iterationId: "b", field: { id: "F" } }] } }],
                    },
                }));
                return { ok: true, status: 200, body: { data: { nodes } } };
            },
        });
        const repo: RepoStore = await mount(gateway);
        expect(root.querySelector(".rd-band")).toBeNull();
        await act(() => repo.set(GADGETS));
        await settle();
        expect(bandNums("F#b")).toEqual(["1"]);
        release();
        await settle();
        expect(bandNums("F#b")).toEqual(["1"]);
        expect(bandNums("F#a")).toEqual([]);
    });
});

describe("sprint values read in the project pages", () => {
    const NAMED = { ...SOURCE, fieldName: "Iteration" };
    const isProjectRead = (r: GitHubRequest): boolean => (r.body as Body).query.startsWith("query ProjectBacklog");
    const projectReads = (gateway: FakeGitHub): Body[] => gateway.requests.filter(isProjectRead).map((r) => r.body as Body);

    it("reads each item's value in the project pages and skips the sprint values step", async () => {
        const gateway = await open(
            [{ n: 1, sprints: [inA] }, { n: 2, sprints: [inB] }, { n: 3 }],
            { source: NAMED, backlogProject: "P", sprints: SPRINTS },
            { projectItems: { P: [1, 2, 3] } },
        );
        const reads: Body[] = projectReads(gateway);
        expect(reads.length).toBeGreaterThan(0);
        expect(reads.every((b) => b.variables.field === "Iteration" && b.query.includes("fieldValueByName"))).toBe(true);
        expect(sprintReads(gateway)).toHaveLength(0);
        expect(bandNums("F#a")).toEqual(["1"]);
        expect(bandNums("F#b")).toEqual(["2"]);
    });

    it("keeps a value only when its field is the source's field", async () => {
        // Another field of the same name on the same project: its value is not the source's.
        const gateway = await open(
            [{ n: 1, sprints: [["P", "G", "a"]] }, { n: 2, sprints: [inB] }],
            { source: NAMED, backlogProject: "P", sprints: SPRINTS },
            { projectItems: { P: [1, 2] }, fieldNames: { F: "Iteration", G: "Iteration" } },
        );
        expect(sprintReads(gateway)).toHaveLength(0);
        expect(bandNums("F#a")).toEqual([]);
        expect(bandNums("F#b")).toEqual(["2"]);
    });

    it("still runs the step when the source is on another project than the backlog", async () => {
        const gateway = await open(
            [{ n: 1, sprints: [inA] }],
            { source: NAMED, backlogProject: "Q", sprints: SPRINTS },
            { projectItems: { Q: [1] } },
        );
        expect(projectReads(gateway).every((b) => b.variables.field === undefined && !b.query.includes("fieldValueByName"))).toBe(true);
        expect(sprintReads(gateway).length).toBeGreaterThan(0);
        expect(bandNums("F#a")).toEqual(["1"]);
    });

    it("still runs the step when the sync names no field name", async () => {
        const gateway = await open([{ n: 1, sprints: [inA] }], { source: SOURCE, backlogProject: "P", sprints: SPRINTS }, { projectItems: { P: [1] } });
        expect(projectReads(gateway).every((b) => !b.query.includes("fieldValueByName"))).toBe(true);
        expect(sprintReads(gateway).length).toBeGreaterThan(0);
        expect(bandNums("F#a")).toEqual(["1"]);
    });

    it("still runs the step on the repository read", async () => {
        const gateway = await open([{ n: 1, sprints: [inA] }], { source: NAMED, backlogProject: null, sprints: SPRINTS });
        expect(projectReads(gateway)).toHaveLength(0);
        expect(sprintReads(gateway).length).toBeGreaterThan(0);
        expect(bandNums("F#a")).toEqual(["1"]);
    });

    it("fails the whole load when a later page fails, and Try again loads it (G13)", async () => {
        let failing: boolean = true;
        const issues: FakeIssue[] = Array.from({ length: 150 }, (_, i) => ({ n: i + 1, sprints: [inA] }));
        const gateway = await open(issues, { source: NAMED, backlogProject: "P", sprints: SPRINTS }, {
            projectItems: { P: issues.map((i) => i.n) },
            override: (_i, request) =>
                failing && isProjectRead(request) && (request.body as Body).variables.cursor ? ({ ok: false, kind: "network" } as never) : undefined,
        });
        failed();
        failing = false;
        await act(async () => tryAgain()[0]!.click());
        await settle();
        expect(bandNums("F#a")).toHaveLength(150);
        expect(sprintReads(gateway)).toHaveLength(0);
    });

    it("drops a project read held for an earlier repository (G12)", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((r) => (release = r));
        let reads: number = 0;
        const gateway = fakeGitHub({
            issues: [{ n: 1, sprints: [inA] }],
            projectItems: { P: [1] },
            sync: { source: NAMED, backlogProject: "P", sprints: SPRINTS },
            override: async (_i, request) => {
                if (!isProjectRead(request)) {
                    return undefined;
                }
                if (++reads === 1) {
                    // The earlier repository's answer arrives last, and says sprint a.
                    await held;
                    return undefined;
                }
                const nodes = [{ content: { __typename: "Issue", id: idOf("acme/widgets", 1), number: 1, title: "One", state: "OPEN", issueType: null, labels: { nodes: [] }, repository: { nameWithOwner: "acme/widgets" }, parent: null }, fieldValueByName: { iterationId: "b", field: { id: "F" } } }];
                return { ok: true, status: 200, body: { data: { node: { items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } } };
            },
        });
        const repo: RepoStore = await mount(gateway);
        expect(root.querySelector(".rd-band")).toBeNull();
        await act(() => repo.set(GADGETS));
        await settle();
        expect(bandNums("F#b")).toEqual(["1"]);
        release();
        await settle();
        expect(bandNums("F#b")).toEqual(["1"]);
        expect(bandNums("F#a")).toEqual([]);
        expect(sprintReads(gateway)).toHaveLength(0);
    });
});
