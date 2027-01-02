// @vitest-environment jsdom
// The carry-over section at the top of the Active Sprint page (epic #472, story #473). The property
// tests generate lists from a fixed seed, so a failure repeats.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { splitCarried } from "./activegroups.ts";
import type { LiveIssue } from "./backlogload.ts";
import type { Sprint } from "./groomingsync.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprint, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW: FakeSprint = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST: FakeSprint = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const OLDER: FakeSprint = { number: 3, start: "2026-10-19", end: "2026-11-01" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
const old = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => issue(number, { iteration: 2, ...extra });
const world = (issues: FakeIssue[], extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [NOW, PAST, OLDER], issues, ...extra });
const said = (words: string, day: string = "2026-11-19"): FakeUpdates => ({ day, entries: [{ login: "ada", words }] });

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
const prefs: PreferenceStore = { get: async (key) => stored[key], set: async (key, value) => void (stored[key] = value) };

beforeEach(() => {
    stored = {};
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});

const settle = async (): Promise<void> => {
    for (let i = 0; i < 16; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};
const signedIn = (): SignInController => createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });

async function open(gateway: FakeSprintGitHub): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn: signedIn(), gateway, repo: createRepoStore(WIDGETS) });
    });
    await settle();
    await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === "Active Sprint")!.click());
    await settle();
}

const section = (): HTMLElement | null => root.querySelector<HTMLElement>(".rd-active__carry");
const groups = (within: Element): HTMLElement[] => [...within.querySelectorAll<HTMLElement>(".rd-active__group")];
const currentGroups = (): HTMLElement[] => groups(root).filter((g) => !section()?.contains(g));
const current = (epic: number | "none"): HTMLElement => currentGroups().find((g) => g.dataset.epic === String(epic))!;
const carried = (epic: number | "none"): HTMLElement => groups(section()!).find((g) => g.dataset.epic === String(epic))!;
const nums = (within: Element): number[] => [...within.querySelectorAll<HTMLElement>(".rd-lb-row")].map((r) => Number(r.dataset.num));
const epics = (list: HTMLElement[]): string[] => list.map((g) => g.dataset.epic!);
const text = (): string => root.querySelector(".rd-active")!.textContent ?? "";
const times = (words: string): number => text().split(words).length - 1;

describe("the carry-over section", () => {
    const EPIC: FakeIssue = issue(5, { iteration: null, issueType: "Epic" });

    it("shows above the current issues and holds every carried issue and no other (473:AC1)", async () => {
        await open(fakeSprintGitHub(world([EPIC, old(11, { parent: 5 }), issue(12, { parent: 5 }), old(13), issue(14), issue(15, { state: "CLOSED" })])));
        expect(section()!.querySelector("h2")!.textContent).toBe("Carried over");
        expect(nums(section()!).sort()).toEqual([11, 13]);
        expect(currentGroups().flatMap(nums).sort()).toEqual([12, 14, 15]);
        const first: Element = root.querySelector(".rd-active__group")!;
        expect(section()!.contains(first)).toBe(true);
        expect(section()!.compareDocumentPosition(current(5)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("lists each issue once under its epic, with its sprint, latest ended sprint first (473:AC2)", async () => {
        const from = (number: number, iteration: number): FakeIssue => issue(number, { iteration, parent: 5 });
        await open(fakeSprintGitHub(world([EPIC, from(11, 3), from(12, 2), from(13, 3), from(14, 2), issue(21, { iteration: 3 }), old(22)])));
        expect(nums(carried(5))).toEqual([12, 14, 11, 13]);
        expect(nums(carried("none"))).toEqual([22, 21]);
        expect(nums(root).sort()).toEqual([11, 12, 13, 14, 21, 22]);
        const mark = (num: number): string => root.querySelector(`.rd-lb-row[data-num="${num}"] .rd-active__carried`)!.textContent!;
        expect(mark(11)).toBe("Carried over from Sprint 3");
        expect(mark(12)).toBe("Carried over from Sprint 2");
    });

    it("heads an epic in both places, with its updates only above its current issues (473:AC3)", async () => {
        const issues: FakeIssue[] = [issue(5, { issueType: "Epic" }), old(11, { parent: 5 }), issue(12, { parent: 5 })];
        await open(fakeSprintGitHub(world(issues, { updates: { 5: said("Epic words") } })));
        expect(epics(currentGroups())).toEqual(["5"]);
        expect(epics(groups(section()!))).toEqual(["5"]);
        expect(current(5).querySelector(".rd-active__own")!.textContent).toContain("Epic words");
        expect(carried(5).querySelector(".rd-active__own")).toBeNull();
        expect(times("Epic words")).toBe(1);
    });

    it("says an update is missing or late only among the current issues (473:AC3)", async () => {
        const issues: FakeIssue[] = [
            issue(5, { iteration: null, issueType: "Epic" }), old(11, { parent: 5 }), issue(12, { parent: 5 }),
            old(6, { issueType: "Epic" }), issue(13, { parent: 6 }),
        ];
        await open(fakeSprintGitHub(world(issues, { updates: { 6: said("Stuck", "2026-11-10") } })));
        expect(current(5).querySelector(".rd-active__own")!.textContent).toContain("No updates yet");
        expect(current(6).querySelector(".rd-active__own")!.textContent).toContain("No updates since");
        expect(section()!.textContent).not.toContain("No updates");
    });

    it("keeps a current epic among the current issues when all its stories are carried (473:AC3)", async () => {
        await open(fakeSprintGitHub(world([issue(5, { issueType: "Epic" }), old(11, { parent: 5 })], { updates: { 5: said("Epic words") } })));
        expect(nums(current(5))).toEqual([]);
        expect(nums(carried(5))).toEqual([11]);
        expect(current(5).textContent).toContain("Epic words");
        expect(times("Epic words")).toBe(1);
    });

    it("shows an epic with carried issues only, and its updates, in the section (473:AC3)", async () => {
        const issues: FakeIssue[] = [issue(5, { iteration: null, issueType: "Epic" }), old(11, { parent: 5 }), old(6, { issueType: "Epic" })];
        await open(fakeSprintGitHub(world(issues, { updates: { 5: said("Five words"), 6: said("Six words") } })));
        expect(currentGroups()).toHaveLength(0);
        expect(epics(groups(section()!))).toEqual(["5", "6"]);
        expect(carried(5).textContent).toContain("Five words");
        expect(carried(6).textContent).toContain("Six words");
    });

    it("shows an initiative's updates once, with its heading among the current issues (473:AC3)", async () => {
        const issues: FakeIssue[] = [
            old(1, { issueType: "Initiative" }), issue(2, { issueType: "Epic", parent: 1 }),
            issue(7, { issueType: "Initiative" }), old(8, { issueType: "Epic", parent: 7 }),
        ];
        await open(fakeSprintGitHub(world(issues, { updates: { 1: said("One words"), 7: said("Seven words") } })));
        expect(current(2).querySelector(".rd-lb-head")!.textContent).toContain("One words");
        expect(current(7).textContent).toContain("Seven words");
        expect(times("One words")).toBe(1);
        expect(times("Seven words")).toBe(1);
        expect(epics(groups(section()!)).sort()).toEqual(["1", "8"]);
    });

    it("is absent, with no empty heading, when no issue is carried over (473:AC4)", async () => {
        await open(fakeSprintGitHub(world([issue(11), issue(12, { state: "CLOSED" })])));
        expect(section()).toBeNull();
        expect(text()).not.toContain("Carried over");
        expect(nums(root)).toEqual([11, 12]);
    });

    it("shows below the message that there is no current sprint (473:AC5)", async () => {
        await open(fakeSprintGitHub(world([old(11)], { sprints: [PAST] })));
        const message: Element = [...root.querySelectorAll(".rd-active p")].find((p) => p.textContent!.startsWith("There is no current sprint."))!;
        expect(message.compareDocumentPosition(section()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(nums(section()!)).toEqual([11]);
    });
});

describe("splitting the listed issues", () => {
    const TODAY: string = "2026-11-20";
    const ENDS: string[] = ["2026-11-29", "2026-11-20", "2026-11-15", "2026-11-01", "2026-10-18"];

    it("puts each issue in one place, the ended sprints latest first, else in list order (473:AC1, 473:AC2)", () => {
        let state: number = 472;
        const random = (below: number): number => {
            state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
            return state % below;
        };
        for (let run = 0; run < 200; run++) {
            const listed: LiveIssue[] = Array.from({ length: random(12) }, (_, at) => ({ id: `I_${at}`, number: at }) as LiveIssue);
            const placed: Map<string, Sprint> = new Map(listed.map((i) => [i.id, { end: ENDS[random(ENDS.length)] } as Sprint]));
            const end = (i: LiveIssue): string => placed.get(i.id)!.end;
            const split = splitCarried(listed, placed, TODAY);
            expect(split.current, `run ${run}`).toEqual(listed.filter((i) => end(i) >= TODAY));
            const expected: LiveIssue[] = ENDS.filter((e) => e < TODAY).flatMap((e) => listed.filter((i) => end(i) === e));
            expect(split.carried, `run ${run}`).toEqual(expected);
        }
    });
});
