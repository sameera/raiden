// @vitest-environment jsdom
// A row stays under its own parent: a drag, a keyboard step or a saved order never shows it under another one.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { fire, Transfer } from "./testing/drag.ts";
import { MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18")];
const at = { sprints: [["P", "F", "a"]] as [string, string, string][] };
// Initiative 10 holds epics 11 and 12. Epic 11 holds stories 111 and 112, epic 12 holds story 121.
// Every issue is open and in band a, so each parent is a row of the band.
const issues = (): FakeIssue[] => [
    { n: 10, title: "Initiative", ...at },
    { n: 11, title: "Epic eleven", parent: 10, ...at },
    { n: 111, title: "Story one", parent: 11, ...at },
    { n: 112, title: "Story two", parent: 11, ...at },
    { n: 12, title: "Epic twelve", parent: 10, ...at },
    { n: 121, title: "Story three", parent: 12, ...at },
];
const NUMS: number[] = [10, 11, 111, 112, 12, 121];
const id = (n: number): string => idOf("acme/widgets", n);
const ROW_PITCH: number = 30;

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) await flush();
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        if (!this.classList.contains("rd-lb-row")) {
            return original.call(this);
        }
        const top: number = Array.from(document.querySelectorAll(".rd-lb-row")).indexOf(this) * ROW_PITCH;
        return { top, bottom: top + 20, height: 20, left: 0, right: 100, width: 100, x: 0, y: top, toJSON() {} } as DOMRect;
    });
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

async function open(order?: number[]): Promise<FakeGitHub> {
    const orders = order ? [{ band: "a", issues: order.map(id) }] : [];
    const gateway = fakeGitHub({ issues: issues(), sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true, orders } });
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
    return gateway;
}

const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (): HTMLElement => root.querySelector<HTMLElement>('.rd-band[data-sprint="a"]')!;
const nums = (): number[] => Array.from(band().querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => Number(r.dataset.num));
const row = (n: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const mid = (n: number): number => Array.from(document.querySelectorAll(".rd-lb-row")).indexOf(row(n)) * ROW_PITCH + 10;
const writes = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === "/grooming/order" || r.path === MOVE_PATH);

async function drag(from: Element, over: Element, y: number): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(over, "dragenter", dt, { y });
        fire(over, "dragover", dt, { y });
    });
    return dt;
}
async function drop(from: Element, over: Element, dt: Transfer, y: number): Promise<void> {
    await act(async () => {
        fire(over, "drop", dt, { y });
        fire(from, "dragend", dt);
    });
    await settle();
}
async function key(el: Element, k: string): Promise<void> {
    await act(async () => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, altKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}

describe("a story is never dropped under another epic", () => {
    it("reorders a story among its own siblings, saving the new order", async () => {
        const g = await open();
        expect(nums()).toEqual(NUMS);
        const dt = await drag(row(112), row(111), mid(111) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await drop(row(112), row(111), dt, mid(111) - 4);
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
    });

    it("shows no marker and writes nothing for a gap under another epic", async () => {
        const g = await open();
        // The gap above 121 sits between epic 12 and its story, so 112 would show under epic 12.
        const dt = await drag(row(112), row(121), mid(121) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        expect(dt.dropEffect).toBe("none");
        await drop(row(112), row(121), dt, mid(121) - 4);
        expect(nums()).toEqual(NUMS);
        expect(writes(g)).toHaveLength(0);
    });

    it("refuses the gap after another epic's last story, where the row would still look like its child", async () => {
        const g = await open();
        const dt = await drag(row(112), row(121), mid(121) + 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        await drop(row(112), row(121), dt, mid(121) + 4);
        expect(nums()).toEqual(NUMS);
        expect(writes(g)).toHaveLength(0);
    });

    it("reorders an epic with its stories among its sibling epics, but not into another epic's stories", async () => {
        const g = await open();
        let dt = await drag(row(12), row(111), mid(111) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        await drop(row(12), row(111), dt, mid(111) - 4);
        expect(nums()).toEqual(NUMS);
        expect(writes(g)).toHaveLength(0);
        dt = await drag(row(12), row(11), mid(11) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await drop(row(12), row(11), dt, mid(11) - 4);
        expect(nums()).toEqual([10, 12, 121, 11, 111, 112]);
        expect(writes(g)).toHaveLength(1);
    });

    it("keeps Alt+Arrow steps inside the story's own epic", async () => {
        const g = await open();
        await key(row(112), "ArrowUp");
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
        await key(row(112), "ArrowUp");
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        await key(row(111), "ArrowDown");
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
    });
});

async function filterBy(text: string): Promise<void> {
    const input: HTMLInputElement = root.querySelector<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
    await act(async () => {
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}

describe("a drag that goes from a refused gap to a valid one", () => {
    it("restores the marker, the highlight and the move effect", async () => {
        const g = await open();
        const dt = await drag(row(112), row(121), mid(121) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        expect(dt.dropEffect).toBe("none");
        expect(band().classList.contains("is-over")).toBe(false);
        await act(async () => {
            fire(row(111), "dragover", dt, { y: mid(111) - 4 });
        });
        expect($$(".rd-drop-marker")).toHaveLength(1);
        expect(dt.dropEffect).toBe("move");
        expect(band().classList.contains("is-over")).toBe(true);
        await drop(row(112), row(111), dt, mid(111) - 4);
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
    });
});

describe("a reorder with rows hidden by the filter", () => {
    it("drops a story at the end of its epic's shown rows, before the hidden epic", async () => {
        const g = await open();
        await filterBy("Epic eleven");
        expect(nums()).toEqual([10, 11, 111, 112]);
        const dt = await drag(row(111), row(112), mid(112) + 4);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await drop(row(111), row(112), dt, mid(112) + 4);
        await filterBy("");
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
    });

    it("steps a story down past its sibling with the keyboard, before the hidden epic", async () => {
        const g = await open();
        await filterBy("Epic eleven");
        await key(row(111), "ArrowDown");
        await filterBy("");
        expect(nums()).toEqual([10, 11, 112, 111, 12, 121]);
        expect(writes(g)).toHaveLength(1);
    });

    it("still refuses a gap in another epic's shown rows", async () => {
        const g = await open();
        await filterBy("Story");
        const dt = await drag(row(112), row(121), mid(121) + 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        await drop(row(112), row(121), dt, mid(121) + 4);
        expect(writes(g)).toHaveLength(0);
    });
});

describe("a saved order never shows a row under another parent", () => {
    it("puts a row the order does not name under its own parent", async () => {
        // Story 112 joined the band after this order was saved.
        await open([10, 11, 111, 12, 121]);
        expect(nums()).toEqual(NUMS);
    });

    it("puts a row the order places under another parent back under its own", async () => {
        await open([10, 11, 111, 12, 121, 112]);
        expect(nums()).toEqual(NUMS);
    });
});
