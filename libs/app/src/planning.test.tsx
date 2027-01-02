// @vitest-environment jsdom
// Epic #291, story #293: a repository on a Raiden Project keeps its planning in Raiden. The browser
// reads a GitHub project only when the server names one, and Grooming shows no GitHub sprint
// comparison and no progress bar (D4, D6, D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue, type FakeSync } from "./testing/fakegraph.ts";
import { applyEdits, type SyncOk } from "./groomingcache.ts";
import { REMEMBERED_SYNC } from "./syncmemory.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const github = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const mine = { id: "raiden:1", field: "", iteration: "", name: "Mine", start: "2026-11-16", end: "2026-11-29", origin: "raiden" };
const PROJECT: FakeSync = {
    source: { project: "P", field: "F" },
    backlogProject: "P",
    ownerUser: true,
    mayEdit: true,
    sprints: [github("a", "2026-11-02", "2026-11-15"), github("b", "2026-11-16", "2026-11-29")],
};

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
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = {};
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

async function open(gateway: FakeGitHub): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

const queryOf = (r: GitHubRequest): string => (r.body as { query?: string } | undefined)?.query ?? "";
// Every browser request that reads a GitHub project: the project backlog, the sprint values and the progress.
const projectReads = (g: FakeGitHub): string[] =>
    g.requests.map(queryOf).filter((q) => /^query (ProjectBacklog|SprintValues|Progress)/.test(q));
const issues = (n: number): FakeIssue[] => Array.from({ length: n }, (_, i) => ({ n: i + 1, title: `Issue ${i + 1}` }));
const refs = (): string[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-groom__body .rd-lb-row")).map((r) => r.querySelector(".rd-ref__num")!.textContent!);
const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);

describe("the browser follows the server's answer (D4)", () => {
    it("reads no GitHub project on a Raiden Project, even in a tab whose remembered answer names one (291:G12)", async () => {
        stored[REMEMBERED_SYNC] = { login: "ada", owner: "acme", name: "widgets", host: "https://github.com", backlogProject: "P", source: { project: "P", field: "F" } };
        const gateway = fakeGitHub({ issues: issues(3), projectItems: { P: [1, 2] }, sync: { ...PROJECT, onRaiden: true } });
        await open(gateway);
        expect(projectReads(gateway)).toEqual([]);
        expect(refs()).toEqual(["#1", "#2", "#3"]);
    });

    it("starts no early project read from a remembered answer, and reads the project only once the server names it (291:G12)", async () => {
        stored[REMEMBERED_SYNC] = { login: "ada", owner: "acme", name: "widgets", host: "https://github.com", backlogProject: "P", source: null };
        let release: (r: GitHubResult) => void = () => undefined;
        const gateway = fakeGitHub({
            issues: issues(2),
            projectItems: { P: [1] },
            sync: () => new Promise<GitHubResult>((resolve) => (release = resolve)),
        });
        await open(gateway);
        expect(projectReads(gateway)).toEqual([]);
        await act(async () => release({ ok: true, status: 200, body: { source: null, backlogProject: "P", sprints: [], milestones: [], goals: [], assignments: [], orders: [], mayEdit: false } }));
        await settle();
        expect(projectReads(gateway)).toHaveLength(1);
        expect(refs()).toEqual(["#1"]);
    });

    it("keeps today's project backlog, sprint values and progress for a repository that is not on a Raiden Project (291:G30)", async () => {
        const gateway = fakeGitHub({ issues: [{ n: 1, sprints: [["P", "F", "b"]] }, { n: 2 }], projectItems: { P: [1, 2] }, sync: PROJECT });
        await open(gateway);
        expect(projectReads(gateway).length).toBeGreaterThan(0);
        expect($(".rd-progress")).not.toBeNull();
    });
});

describe("the backlog of a Raiden Project (D6)", () => {
    it("lists the repository's open issues and counts any past the 1,000 limit in a note (291:G17)", async () => {
        const gateway = fakeGitHub({ issues: issues(1200), sync: { ...PROJECT, onRaiden: true } });
        await open(gateway);
        expect(projectReads(gateway)).toEqual([]);
        expect(root.querySelectorAll(".rd-groom__body .rd-lb-row")).toHaveLength(1000);
        expect($(".rd-lb-capped")?.textContent).toContain("200 issues are not shown");
    });
});

describe("no GitHub comparison and no progress bar on a Raiden Project (D7)", () => {
    const onRaiden: FakeSync = { ownerUser: true, mayEdit: true, onRaiden: true, sprints: [mine], assignments: { "I_acme/widgets#1": "raiden:1" } };

    it("shows no row mark and no progress bar, but keeps the glow of the current sprint (291:G18)", async () => {
        const gateway = fakeGitHub({ issues: issues(3), sync: onRaiden });
        await open(gateway);
        expect($('.rd-band[data-sprint="raiden:1"]')?.classList.contains("is-current")).toBe(true);
        expect($(".rd-progress")).toBeNull();
        expect($(".rd-band__progress")).toBeNull();
        expect(root.textContent).not.toContain("In GitHub:");
        expect(root.textContent).not.toContain("Reading progress from GitHub");
        expect(projectReads(gateway)).toEqual([]);
    });

    it("hides the mark and the bar at once when the lead switches, without a reload (291:G18)", async () => {
        const gateway = fakeGitHub({ issues: [{ n: 1, sprints: [["P", "F", "a"]] }, { n: 2 }], projectItems: { P: [1, 2] }, sync: { ...PROJECT, sprints: [...PROJECT.sprints!, mine] } });
        await open(gateway);
        expect($(".rd-progress")).not.toBeNull();
        const button = $<HTMLButtonElement>(".rd-bands__sync-warning button");
        // A readable iteration project is linked here, so no banner offers the switch: switch from the server's side.
        expect(button).toBeNull();
        gateway.onRaiden = true;
        await open(gateway);
        expect($(".rd-progress")).toBeNull();
        expect(root.textContent).not.toContain("In GitHub:");
        expect($(".rd-band.is-current")).not.toBeNull();
    });
});

describe("Try again on sprint progress follows a fresh answer (291:G14)", () => {
    const PLAIN: FakeSync = { ...PROJECT, backlogProject: null };
    const progress = (request: GitHubRequest): boolean => queryOf(request).startsWith("query Progress");

    it("reads no project when the repository was switched since the page loaded, and hides the card's progress (291:G14)", async () => {
        const gateway = fakeGitHub({
            issues: [{ n: 1, sprints: [["P", "F", "b"]] }],
            sync: PLAIN,
            override: (_i, request) => (progress(request) ? { ok: false, kind: "rate-limit" } : undefined),
        });
        await open(gateway);
        const card = (): HTMLElement => $<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-band__card')!;
        expect(card().querySelector('[role="alert"]')).not.toBeNull();
        const reads: number = gateway.requests.filter(progress).length;
        gateway.onRaiden = true;
        await act(async () => card().querySelector<HTMLButtonElement>("button")!.click());
        await settle();
        expect(gateway.requests.filter(progress)).toHaveLength(reads);
        expect($(".rd-band__progress-state")).toBeNull();
        expect($(".rd-progress")).toBeNull();
    });

    it("reads the project again only after the server answers that the repository is not on a Raiden Project (291:G14)", async () => {
        let broken = true;
        const gateway = fakeGitHub({
            issues: [{ n: 1, sprints: [["P", "F", "b"]] }],
            sync: PLAIN,
            override: (_i, request) => (progress(request) && broken ? { ok: false, kind: "rate-limit" } : undefined),
        });
        await open(gateway);
        const syncs: number = gateway.backend.length;
        const choices: number = gateway.choiceReads.length;
        broken = false;
        await act(async () => $<HTMLButtonElement>('.rd-band[data-sprint="F#b"] .rd-band__card button')!.click());
        await settle();
        // The retry repeats the choice read, not the whole sync (D4).
        expect(gateway.backend.length).toBe(syncs);
        expect(gateway.choiceReads.length).toBe(choices + 1);
        expect($(".rd-progress")).not.toBeNull();
    });

    it("shows the failure again, and reads no project, when the fresh answer cannot be had (291:G14)", async () => {
        const reads = (g: FakeGitHub): number => g.requests.filter(progress).length;
        let choiceFails = false;
        const gateway = fakeGitHub({
            issues: [{ n: 1, sprints: [["P", "F", "b"]] }],
            sync: PLAIN,
            choice: () => (choiceFails ? { ok: false, kind: "network" } : undefined),
            override: (_i, request) => (progress(request) ? { ok: false, kind: "rate-limit" } : undefined),
        });
        await open(gateway);
        choiceFails = true;
        const before: number = reads(gateway);
        await act(async () => $<HTMLButtonElement>('.rd-band[data-sprint="F#b"] .rd-band__card button')!.click());
        await settle();
        expect(reads(gateway)).toBe(before);
        expect($('.rd-band[data-sprint="F#b"] .rd-band__card [role="alert"]')).not.toBeNull();
    });
});

describe("the switch edit over every sprint list (291:G10, 291:G18)", () => {
    // A small seeded generator keeps the cases the same on every run.
    function rand(seed: number): () => number {
        let x: number = seed;
        return () => {
            x = (x * 1664525 + 1013904223) % 4294967296;
            return x / 4294967296;
        };
    }
    it("keeps every Raiden sprint and its goal, and drops the source, every synced sprint and its goal", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const next: () => number = rand(seed);
            const sprints = Array.from({ length: Math.floor(next() * 8) }, (_, i) => ({
                id: `${next() < 0.5 ? "raiden" : "F"}:${i}`,
                field: "",
                iteration: "",
                name: `S${i}`,
                start: "2026-11-01",
                end: "2026-11-14",
                synced: next() < 0.5,
            }));
            const goals: Record<string, string> = Object.fromEntries(sprints.filter(() => next() < 0.7).map((s) => [s.id, `goal ${s.id}`]));
            const sync = { ok: true, source: { project: "P", field: "F" }, backlogProject: "P", sprints, milestones: [], goals, orders: new Map(), objectives: {}, objectiveLimit: 3, mayEdit: true, ownerUser: true, onRaiden: false, current: null } as unknown as SyncOk;
            const after: SyncOk = applyEdits(sync, [{ kind: "raiden", at: 1 }]);
            const kept = sprints.filter((s) => !s.synced);
            expect(after.onRaiden).toBe(true);
            expect(after.source).toBeNull();
            expect(after.backlogProject).toBeNull();
            expect(after.sprints).toEqual(kept);
            expect(Object.keys(after.goals).sort()).toEqual(kept.filter((s) => s.id in goals).map((s) => s.id).sort());
        }
    });
});
