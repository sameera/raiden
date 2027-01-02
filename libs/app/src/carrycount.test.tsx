// @vitest-environment jsdom
// Epic #324, story #328: the carry-over band header shows how many open issues it holds (D7), and the
// rules around it that must not change.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { BAND_FILTERS, mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const raidenOld = { id: "raiden:1", field: "", iteration: "", name: "Raiden old", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };
const SPRINTS = [sprint("old", "2026-10-19", "2026-11-01"), sprint("past", "2026-11-02", "2026-11-15"), sprint("now", "2026-11-16", "2026-11-29"), raidenOld];
const at = (id: string): [string, string, string] => ["P", "F", id];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Alpha parent", sprints: [at("past")] },
    { n: 2, title: "Needle child", parent: 1, sprints: [at("past")] },
    { n: 3, title: "Needle grandchild", parent: 2, sprints: [at("past")] },
    { n: 4, title: "Plain", sprints: [at("old")] },
    { n: 5, title: "Current", sprints: [at("now")] },
    { n: 6, title: "Raiden carried" },
    { n: 7, title: "Needle in the current sprint", sprints: [at("now")] },
    { n: 8, title: "Plain two", sprints: [at("old")] },
];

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
    stored = { [BAND_FILTERS]: { hideCompleted: true, hideEmpty: false } };
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

function live(orders?: { band: string | null; issues: string[] }[]): FakeGitHub {
    return fakeGitHub({
        issues: ISSUES.map((i) => ({ ...i })),
        sync: { source: SOURCE, sprints: SPRINTS, milestones: [], assignments: { [idOf("acme/widgets", 6)]: "raiden:1" }, orders, mayEdit: true },
    });
}
async function open(gateway: FakeGitHub): Promise<void> {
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

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const toggle = (): HTMLButtonElement => $<HTMLButtonElement>(".rd-carry [data-carry-toggle]")!;
const count = (): string => $<HTMLElement>(".rd-carry [data-carry-count]")!.textContent!;
const carryRows = (sprintId: string): string[] =>
    Array.from(root.querySelectorAll<HTMLElement>(`.rd-carry .rd-carry__sprint[data-sprint="${sprintId}"] .rd-lb-row`), (r) => r.dataset.num!);
async function type(text: string): Promise<void> {
    const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
    await act(async () => {
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}
const toolbar = (): string => $<HTMLElement>(".rd-panel__sub")!.textContent!;

class Transfer {
    data: Map<string, string> = new Map();
    effectAllowed: string = "";
    dropEffect: string = "";
    get types(): string[] {
        return [...this.data.keys()];
    }
    setData(type: string, value: string): void {
        this.data.set(type, value);
    }
    getData(type: string): string {
        return this.data.get(type) ?? "";
    }
}
async function dragOnto(from: Element, onto: Element): Promise<void> {
    const dt = new Transfer();
    const fire = (el: Element, type: string): void => {
        const event: Event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "dataTransfer", { value: dt });
        el.dispatchEvent(event);
    };
    await act(async () => {
        fire(from, "dragstart");
        fire(onto, "dragenter");
        fire(onto, "dragover");
        fire(onto, "drop");
        fire(from, "dragend");
    });
    await settle();
}

describe("the carry-over band header shows how many issues it holds (story #328)", () => {
    it("shows the count in the header when the band is collapsed and when it is expanded (324:G13)", async () => {
        await open(live());
        expect(count()).toBe("6");
        await act(async () => toggle().click());
        await settle();
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(count()).toBe("6");
        expect(root.querySelectorAll(".rd-carry .rd-lb-row").length).toBe(0);
    });

    it("drops the count by one when a carried issue is moved out and the move is saved (324:G14)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto($<HTMLElement>('.rd-carry .rd-lb-row[data-num="4"]')!, $<HTMLElement>('.rd-band[data-sprint="F#now"]')!);
        expect(gateway.backend.filter((r: GitHubRequest) => r.path === MOVE_PATH).length).toBe(1);
        expect(count()).toBe("5");
    });

    it("counts matching issues and their children, and leaves out a parent shown only as context (324:G15)", async () => {
        await open(live());
        await type("needle");
        // Issue 1 shows as context only; 2 matches; 3 descends from it. Issue 7 is not carried.
        expect(count()).toBe("2");
        await type("");
        expect(count()).toBe("6");
        await type("zzz");
        expect(count()).toBe("0");
    });

    it("leaves the sprint each issue shows under unchanged, a Raiden sprint's included (324:G18)", async () => {
        await open(live());
        expect(carryRows("raiden:1")).toEqual(["6"]);
        expect(carryRows("F#past")).toEqual(["1", "2", "3"]);
        expect(carryRows("F#old")).toEqual(["4", "8"]);
        expect(root.querySelectorAll('.rd-band[data-sprint="F#now"] .rd-lb-row').length).toBe(2);
    });

    it("keeps the toolbar issue count unchanged by the text filter (324:G20)", async () => {
        await open(live());
        const before: string = toolbar();
        expect(before).toBe("8 issues");
        await type("needle");
        expect(toolbar()).toBe(before);
    });

    it("applies a saved row order of an ended sprint to its rows inside the band (324:G21)", async () => {
        await open(live());
        expect(carryRows("F#old")).toEqual(["4", "8"]);
        unmount?.();
        root.innerHTML = "";
        await open(live([{ band: "F#old", issues: [idOf("acme/widgets", 8), idOf("acme/widgets", 4)] }]));
        expect(carryRows("F#old")).toEqual(["8", "4"]);
    });

    it("writes nothing to GitHub when the count changes or the band toggles (324:G22)", async () => {
        const gateway = live();
        await open(gateway);
        await type("needle");
        await act(async () => toggle().click());
        await settle();
        expect(gateway.backend.filter((r: GitHubRequest) => r.path === MOVE_PATH)).toEqual([]);
    });
});
