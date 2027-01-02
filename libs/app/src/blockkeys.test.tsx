// @vitest-environment jsdom
// Story #160 of epic #159: Alt+Up and Alt+Down move a parent row with the rows indented under it.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
// The unplanned list: epic 10 with stories 11 and 12, epic 13 with story 14, and a loose row 15.
const ISSUES: FakeIssue[] = [
    { n: 10, title: "Epic ten" },
    { n: 11, title: "Story eleven", parent: 10 },
    { n: 12, title: "Story twelve", parent: 10 },
    { n: 13, title: "Epic thirteen" },
    { n: 14, title: "Story fourteen", parent: 13 },
    { n: 15, title: "Loose" },
];
const id = (n: number): string => idOf("acme/widgets", n);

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
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(mayEdit: boolean = true, issues: FakeIssue[] = ISSUES, orders: { band: string | null; issues: string[] }[] = []): Promise<FakeGitHub> {
    const gateway = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: [], milestones: [], mayEdit, orders } });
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

const sheet = (): HTMLElement => root.querySelector<HTMLElement>(".rd-sheet")!;
const rows = (): string[] => Array.from(sheet().querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const link = (n: number): HTMLElement => sheet().querySelector<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const savedNums = (g: FakeGitHub): number[] => (g.orders.get("") ?? []).map((x) => [10, 11, 12, 13, 14, 15].find((n) => id(n) === x)!);

async function press(n: number, key: "ArrowUp" | "ArrowDown"): Promise<void> {
    const el = link(n);
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}
const toggle = (n: number): void => {
    const button = sheet().querySelector<HTMLButtonElement>(`.rd-lb-toggle[aria-label$="children of #${n}"]`)!;
    act(() => button.click());
};

describe("moving a parent row with the keyboard (story #160)", () => {
    it("moves the parent row and every row indented under it together, in their order (AC1, 159:G1)", async () => {
        const g = await open();
        expect(rows()).toEqual(["10", "11", "12", "13", "14", "15"]);
        await press(10, "ArrowDown");
        expect(rows()).toEqual(["13", "14", "10", "11", "12", "15"]);
        expect(savedNums(g)).toEqual([13, 14, 10, 11, 12, 15]);
        await press(13, "ArrowDown");
        expect(rows()).toEqual(["10", "11", "12", "13", "14", "15"]);
    });

    it("passes the whole neighbouring block, not only its first row (AC2, 159:G2)", async () => {
        const g = await open();
        await press(13, "ArrowUp");
        expect(rows()).toEqual(["13", "14", "10", "11", "12", "15"]);
        expect(savedNums(g)).toEqual([13, 14, 10, 11, 12, 15]);
    });

    it("moves a row with no rows under it one place, next to its siblings or not (AC3, 159:G3, 159:G22)", async () => {
        const g = await open();
        await press(11, "ArrowDown");
        expect(rows()).toEqual(["10", "12", "11", "13", "14", "15"]);
        // 15 cannot stop between epic 13 and its story 14, so it passes both.
        await press(15, "ArrowUp");
        expect(rows()).toEqual(["10", "12", "11", "15", "13", "14"]);
        expect(savedNums(g)).toEqual([10, 12, 11, 15, 13, 14]);
    });

    it("keeps focus on the moved parent row (AC4, 159:G8)", async () => {
        await open();
        await press(10, "ArrowDown");
        expect(document.activeElement).toBe(link(10));
        await press(10, "ArrowUp");
        expect(document.activeElement).toBe(link(10));
    });

    it("keeps the order of every row outside the block, including rows a collapse hides (159:G5, 159:G6)", async () => {
        const g = await open();
        toggle(10);
        expect(rows()).toEqual(["10", "13", "14", "15"]);
        await press(10, "ArrowDown");
        // The hidden stories 11 and 12 moved with epic 10; the others kept their order.
        expect(rows()).toEqual(["13", "14", "10", "15"]);
        expect(savedNums(g)).toEqual([13, 14, 10, 11, 12, 15]);
    });

    it("never lands between a collapsed parent row and its hidden rows (159:G29)", async () => {
        const g = await open();
        toggle(13);
        expect(rows()).toEqual(["10", "11", "12", "13", "15"]);
        // Story 12 stays under epic 10, so it cannot pass epic 13.
        await press(12, "ArrowDown");
        expect(rows()).toEqual(["10", "11", "12", "13", "15"]);
        expect(savedNums(g)).toEqual([]);
        // A single row passes the collapsed epic and its hidden story as one unit.
        await press(15, "ArrowUp");
        expect(rows()).toEqual(["10", "11", "12", "15", "13"]);
        expect(savedNums(g)).toEqual([10, 11, 12, 15, 13, 14]);
    });

    it("changes no band order and saves nothing when a parent row is collapsed or expanded (159:G31)", async () => {
        const g = await open();
        const before: string[] = rows();
        toggle(10);
        toggle(13);
        toggle(10);
        toggle(13);
        expect(rows()).toEqual(before);
        expect(savedNums(g)).toEqual([]);
    });

    it("leaves a collapsed parent row collapsed after it moves (159:G30)", async () => {
        await open();
        toggle(10);
        await press(10, "ArrowDown");
        const button = sheet().querySelector<HTMLElement>('[aria-label="Expand children of #10"]');
        expect(button?.getAttribute("aria-expanded")).toBe("false");
        expect(rows()).toEqual(["13", "14", "10", "15"]);
    });

    it("shows a row the order puts between a parent's rows after them, and moves the parent past it (159:G7)", async () => {
        const g = await open(true, ISSUES, [{ band: null, issues: [id(10), id(11), id(15), id(12), id(13), id(14)] }]);
        // The order puts 15 between stories 11 and 12 of epic 10, so the page shows 12 under epic 10 again.
        expect(rows()).toEqual(["10", "11", "12", "15", "13", "14"]);
        await press(10, "ArrowDown");
        expect(savedNums(g)).toEqual([15, 10, 11, 12, 13, 14]);
    });

    it("offers the move to editors only (159:G20)", async () => {
        const g = await open(false);
        await press(10, "ArrowDown");
        expect(rows()).toEqual(["10", "11", "12", "13", "14", "15"]);
        expect(g.orders.size).toBe(0);
    });
});
