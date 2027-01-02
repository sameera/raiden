// @vitest-environment jsdom
// Story #91: the current sprint shows the one glow and a progress bar (D10, G31, G32).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { fakeGitHub, type FakeGitHub, type FakeIssue, type FakeSync } from "./testing/fakegraph.ts";
import { progressFilter } from "./progress.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SYNC: FakeSync = {
    source: { project: "P", field: "F" },
    sprints: [sprint("a", "2026-11-02", "2026-11-15"), sprint("b", "2026-11-16", "2026-11-29"), sprint("c", "2026-11-30", "2026-12-13")],
};
const inB: [string, string, string] = ["P", "F", "b"];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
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

async function open(issues: FakeIssue[], sync: FakeSync = SYNC): Promise<FakeGitHub> {
    const gateway = fakeGitHub({ issues, sync });
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    for (let i = 0; i < 10; i++) {
        await flush();
    }
    return gateway;
}

// Nine open and three closed issues in sprint b, one in sprint a, one in another repository.
function sprintB(): FakeIssue[] {
    const out: FakeIssue[] = [];
    for (let n = 1; n <= 12; n++) {
        out.push({ n, sprints: [inB], state: n <= 3 ? "CLOSED" : "OPEN" });
    }
    out.push({ n: 40, sprints: [["P", "F", "a"]] });
    out.push({ n: 41, repo: "acme/other", sprints: [inB], inQuery: false });
    return out;
}

// The sprint of each element that carries the glow. Only a whole sprint band may (D10, D17).
const glowing = (): (string | undefined)[] =>
    Array.from(root.querySelectorAll<HTMLElement>(".is-current, .rd-glow")).map((el) => {
        expect(el.classList.contains("rd-band")).toBe(true);
        return el.dataset.sprint;
    });

describe("the current sprint (story #91)", () => {
    it("gives the whole band of the sprint containing today the only glow (AC1, G31)", async () => {
        await open(sprintB());
        expect(glowing()).toEqual(["F#b"]);
        expect(root.querySelector('.rd-band.is-current .rd-band__rows .rd-lb-row')).not.toBeNull();
        expect(root.querySelectorAll(".rd-btn--primary")).toHaveLength(0);
    });

    it("shows the closed share of all its issues in GitHub, open and closed: 3 of 12 is 25% (AC2, G32)", async () => {
        await open(sprintB());
        const bar = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-band__card .rd-progress')!;
        expect(bar.getAttribute("aria-label")).toBe("3 of 12 issues closed, 25%");
        expect(bar.querySelector<HTMLElement>(".rd-progress__seg--done")!.style.width).toBe("25%");
        expect(root.querySelector('.rd-band[data-sprint="F#b"] .rd-progress__legend')!.textContent).toContain("3 of 12 closed");
        expect(root.querySelectorAll(".rd-progress")).toHaveLength(1);
        expect(root.querySelector(".rd-band__rows .rd-progress")).toBeNull();
    });

    it("picks the earliest start when several sprints contain today (D10)", async () => {
        await open(sprintB(), { ...SYNC, sprints: [...SYNC.sprints!, sprint("z", "2026-11-10", "2026-11-25")] });
        expect(glowing()).toEqual(["F#z"]);
    });

    it("shows no glow and no progress bar when no sprint contains today (AC3)", async () => {
        vi.setSystemTime(new Date(2027, 5, 1, 12, 0, 0));
        await open(sprintB());
        expect(glowing()).toHaveLength(0);
        expect(root.querySelector(".rd-progress")).toBeNull();
    });

    it("shows no bar from an incomplete read, only why, on the card, and keeps the bands (D10)", async () => {
        await open([...sprintB(), { n: 50, sprints: [inB], moreValues: true, inQuery: false, state: "CLOSED" }]);
        expect(root.querySelector(".rd-band")).not.toBeNull();
        expect(root.querySelector(".rd-progress")).toBeNull();
        const card = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-band__card')!;
        expect(card.closest(".rd-band")!.classList.contains("is-current")).toBe(true);
        expect(card.querySelector('[role="alert"]')!.textContent).toContain("Progress could not load");
        expect(Array.from(root.querySelectorAll("button")).filter((b) => b.textContent === "Try again")).toHaveLength(1);
    });
});

describe("the progress read never holds back the bands", () => {
    const progressQuery = (request: GitHubRequest): boolean => (request.body as { query: string }).query.startsWith("query Progress");

    async function openHeld(issues: FakeIssue[], answer: (request: GitHubRequest) => Promise<GitHubResult | undefined>): Promise<FakeGitHub> {
        const gateway = fakeGitHub({ issues, sync: SYNC, override: (_i, request) => (progressQuery(request) ? answer(request) : undefined) });
        await act(async () => {
            unmount = await mountApp(root, {
                initialPage: "grooming",
                prefs,
                signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
                gateway,
                repo: createRepoStore(WIDGETS),
            });
        });
        for (let i = 0; i < 10; i++) {
            await flush();
        }
        return gateway;
    }

    it("shows the bands and rows while progress is read, then the bar", async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((r) => (release = r));
        await openHeld(sprintB(), async () => {
            await held;
            return undefined;
        });
        expect(root.querySelectorAll(".rd-band").length).toBeGreaterThan(0);
        expect(root.querySelectorAll(".rd-lb-row").length).toBeGreaterThan(0);
        const card = root.querySelector<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-band__card')!;
        expect(card.closest(".rd-band")!.classList.contains("is-current")).toBe(true);
        expect(card.querySelector('[role="status"]')!.textContent).toContain("Reading progress");
        expect(root.querySelector(".rd-progress")).toBeNull();
        release();
        for (let i = 0; i < 5; i++) {
            await flush();
        }
        expect(root.querySelector(".rd-progress")!.getAttribute("aria-label")).toBe("3 of 12 issues closed, 25%");
    });

    it("a failed read names its cause on the card, and Try again repeats the choice read, then rereads progress only (291:G14)", async () => {
        let broken = true;
        const gateway = await openHeld(sprintB(), async () => (broken ? { ok: false, kind: "rate-limit" } : undefined));
        const card = (): HTMLElement => root.querySelector<HTMLElement>('.rd-band[data-sprint="F#b"] .rd-band__card')!;
        expect(card().querySelector('[role="alert"]')!.textContent).toContain("rate limit");
        expect(root.querySelector(".rd-progress")).toBeNull();
        const syncs: number = gateway.backend.length;
        const choices: number = gateway.choiceReads.length;
        broken = false;
        await act(async () => card().querySelector<HTMLButtonElement>("button")!.click());
        for (let i = 0; i < 5; i++) {
            await flush();
        }
        expect(root.querySelector(".rd-progress")!.getAttribute("aria-label")).toBe("3 of 12 issues closed, 25%");
        // Epic #291, D4, 291:G14: Try again first repeats the choice read, which says whether the repository is on a Raiden Project.
        expect(gateway.choiceReads.length).toBe(choices + 1);
        expect(gateway.backend.length).toBe(syncs);
    });
});

describe("the progress read filters the project's items on GitHub", () => {
    const filters = (gateway: FakeGitHub): unknown[] =>
        gateway.requests
            .map((r) => r.body as { query: string; variables: Record<string, unknown> })
            .filter((b) => b.query.startsWith("query Progress"))
            .map((b) => b.variables.filter);

    it("asks GitHub for this repository's items in the sprint, by field and sprint name, and counts the same", async () => {
        const gateway = await open(sprintB(), { ...SYNC, source: { project: "P", field: "F", fieldName: "Iteration" } });
        expect(filters(gateway)).toEqual(['repo:acme/widgets iteration:"Sprint b"']);
        expect(root.querySelector(".rd-progress")!.getAttribute("aria-label")).toBe("3 of 12 issues closed, 25%");
    });

    it("reads every item when the backend sends no field name", async () => {
        const gateway = await open(sprintB());
        expect(filters(gateway)).toEqual([null]);
        expect(root.querySelector(".rd-progress")!.getAttribute("aria-label")).toBe("3 of 12 issues closed, 25%");
    });

    it("uses the filter only for names it can write safely", () => {
        const s = { id: "F#b", field: "F", iteration: "b", name: "Sprint 14", start: "2026-11-16", end: "2026-11-29", synced: true };
        expect(progressFilter(WIDGETS, { project: "P", field: "F", fieldName: "Sprint" }, s)).toBe('repo:acme/widgets sprint:"Sprint 14"');
        expect(progressFilter(WIDGETS, { project: "P", field: "F", fieldName: "Team Sprint" }, s)).toBeNull();
        expect(progressFilter(WIDGETS, { project: "P", field: "F" }, s)).toBeNull();
        expect(progressFilter(WIDGETS, { project: "P", field: "F", fieldName: "Sprint" }, { ...s, name: 'The "big" one' })).toBeNull();
    });
});
