// @vitest-environment jsdom
// The backlog read starts from the last sync's remembered answer, while the sync still runs.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub } from "./testing/fakegraph.ts";
import { REMEMBERED_SYNC, readRememberedSync, sameSource } from "./syncmemory.ts";
import type { SyncSource } from "./groomingsync.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const SPRINT: SyncSource = { project: "P", field: "F", fieldName: "Sprint" };

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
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
            prefs,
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
const queryNames = (g: FakeGitHub, name: string): { project?: string; field?: string }[] =>
    g.requests
        .map((r) => (r.body as { query?: string; variables?: { project?: string; field?: string } }))
        .filter((b) => b?.query?.startsWith(`query ${name}`))
        .map((b) => b.variables ?? {});
const projectReads = (g: FakeGitHub): { project?: string; field?: string }[] => queryNames(g, "ProjectBacklog");

function remembered(repo: Repo, backlogProject: string | null, source: SyncSource | null): Record<string, unknown> {
    return { login: "ada", owner: repo.owner, name: repo.name, host: "https://github.com", backlogProject, source };
}
function answer(backlogProject: string | null, source: SyncSource | null): GitHubResult {
    return {
        ok: true,
        status: 200,
        body: { source, backlogProject, sprints: [], milestones: [], goals: [], assignments: [], orders: [], mayEdit: false },
    };
}
// A sync the test answers by hand, one call at a time.
function heldSync(): { sync: () => Promise<GitHubResult>; release: (result: GitHubResult, call?: number) => Promise<void>; calls: () => number } {
    const waiting: ((r: GitHubResult) => void)[] = [];
    return {
        sync: () => new Promise<GitHubResult>((resolve) => waiting.push(resolve)),
        release: async (result, call = 0) => {
            waiting[call]!(result);
            await settle();
        },
        calls: () => waiting.length,
    };
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("fetch", vi.fn());
    stored = {};
    prefs = {
        get: async (k: string) => stored[k],
        set: async (k: string, v: unknown) => {
            stored[k] = v;
        },
    };
});
afterEach(async () => {
    await act(() => unmount?.());
    unmount = undefined;
    root.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const ISSUES = [{ n: 1, title: "One" }, { n: 2, title: "Two" }];

describe("starting the backlog read from the remembered sync", () => {
    // Story #293, D4, G12: the browser reads a project only when the server names one, so a remembered
    // project starts nothing before the sync answers.
    it("starts no read of the remembered project before the sync answers, and reads it when the sync names it", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        expect(held.calls()).toBe(1);
        expect(projectReads(gateway)).toHaveLength(0);
        expect(rows()).toHaveLength(0);
        await held.release(answer("P", null));
        expect(refs()).toEqual(["#1", "#2"]);
        expect(projectReads(gateway)).toHaveLength(1);
    });

    it("reads the project the sync names, not the remembered one", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1], Q: [2] }, sync: held.sync });
        await open(gateway);
        await held.release(answer("Q", null));
        expect(projectReads(gateway).map((v) => v.project)).toEqual(["Q"]);
        expect(refs()).toEqual(["#2"]);
    });

    it("reads the repository when the sync names no project, though a project is remembered", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1] }, sync: held.sync });
        await open(gateway);
        await held.release(answer(null, null));
        expect(refs()).toEqual(["#1", "#2"]);
    });

    it("starts the repository read early when the remembered answer names no project", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, null, null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, sync: held.sync });
        await open(gateway);
        const searches = (): number => gateway.requests.filter((r) => (r.body as { variables?: { q?: string } })?.variables?.q).length;
        expect(searches()).toBe(1);
        await held.release(answer(null, null));
        expect(refs()).toEqual(["#1", "#2"]);
        expect(searches()).toBe(1);
    });

    it("shows the sync's failure and reads no project", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        expect(projectReads(gateway)).toHaveLength(0);
        await held.release({ ok: false, kind: "network" });
        expect(projectReads(gateway)).toHaveLength(0);
        expect(rows()).toHaveLength(0);
        expect(root.querySelector(".rd-lb-failed")!.textContent).toContain("backend is not available");
    });

    it("starts no early read when nothing is remembered, and remembers the sync's answer", async () => {
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        expect(projectReads(gateway)).toHaveLength(0);
        await held.release(answer("P", SPRINT));
        expect(projectReads(gateway)).toHaveLength(1);
        expect(refs()).toEqual(["#1", "#2"]);
        expect(stored[REMEMBERED_SYNC]).toEqual(remembered(WIDGETS, "P", SPRINT));
        expect(JSON.stringify(stored[REMEMBERED_SYNC])).not.toContain("One");
    });

    it("ignores an answer remembered for another person or repository", async () => {
        stored[REMEMBERED_SYNC] = remembered(GADGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1] }, sync: held.sync });
        await open(gateway);
        expect(projectReads(gateway)).toHaveLength(0);
        stored[REMEMBERED_SYNC] = { ...remembered(WIDGETS, "P", null), login: "grace" };
        expect(readRememberedSync(stored[REMEMBERED_SYNC], "ada", WIDGETS)).toBeNull();
    });

    it("skips the separate sprint values step when the project pages carry the values for an equal source", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", SPRINT);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        expect(projectReads(gateway)).toEqual([]);
        await held.release(answer("P", { ...SPRINT }));
        expect(projectReads(gateway)).toEqual([{ project: "P", field: "Sprint", filter: "is:open is:issue", cursor: null }]);
        expect(refs()).toEqual(["#1", "#2"]);
        expect(queryNames(gateway, "SprintValues")).toHaveLength(0);
    });

    it("does not let the project pages skip the sprint values step for a source that differs", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", SPRINT);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        // The sync's source is on another project, so the project pages cannot carry its values.
        await held.release(answer("P", { project: "Q", field: "F", fieldName: "Sprint" }));
        expect(projectReads(gateway).map((v) => v.field)).toEqual([undefined]);
        expect(queryNames(gateway, "SprintValues")).toHaveLength(1);
        expect(refs()).toEqual(["#1", "#2"]);
    });

    it("reads with the sync's field when only the field name differs from the remembered one", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", SPRINT);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        await held.release(answer("P", { ...SPRINT, fieldName: "Other" }));
        expect(projectReads(gateway).map((v) => v.field)).toEqual(["Other"]);
        expect(queryNames(gateway, "SprintValues")).toHaveLength(0);
        expect(refs()).toEqual(["#1", "#2"]);
    });

    it("compares sources by value", () => {
        expect(sameSource(SPRINT, { ...SPRINT })).toBe(true);
        expect(sameSource(SPRINT, { ...SPRINT, field: "G" })).toBe(false);
        expect(sameSource(SPRINT, { ...SPRINT, project: "Q" })).toBe(false);
        expect(sameSource(SPRINT, { ...SPRINT, fieldName: "Other" })).toBe(false);
        expect(sameSource({ project: "P", field: "F" }, SPRINT)).toBe(false);
        expect(sameSource(undefined, SPRINT)).toBe(false);
        expect(sameSource(SPRINT, null)).toBe(false);
    });

    it("reads as loading for an earlier repository, and starts no early read for a repository with nothing remembered", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1] }, sync: held.sync });
        const repo = await open(gateway);
        expect(projectReads(gateway)).toHaveLength(0);
        await act(() => repo.set(GADGETS));
        await settle();
        expect(held.calls()).toBe(2);
        // The widgets answer arrives late. It must not show for gadgets.
        await held.release(answer("P", null), 0);
        expect(rows()).toHaveLength(0);
        expect(projectReads(gateway)).toHaveLength(0);
        await held.release(answer("P", null), 1);
        expect(refs()).toEqual(["↗1"]);
        expect(projectReads(gateway)).toHaveLength(1);
    });

    it("reads again on try again, without extra reloads", async () => {
        stored[REMEMBERED_SYNC] = remembered(WIDGETS, "P", null);
        const held = heldSync();
        const gateway = fakeGitHub({ issues: ISSUES, projectItems: { P: [1, 2] }, sync: held.sync });
        await open(gateway);
        await held.release({ ok: false, kind: "network" });
        expect(held.calls()).toBe(1);
        const retry = root.querySelector<HTMLButtonElement>(".rd-lb-failed button")!;
        await act(() => retry.click());
        await settle();
        expect(held.calls()).toBe(2);
        expect(projectReads(gateway)).toHaveLength(0);
        await held.release(answer("P", null), 1);
        expect(refs()).toEqual(["#1", "#2"]);
        expect(held.calls()).toBe(2);
        expect(projectReads(gateway)).toHaveLength(1);
    });
});
