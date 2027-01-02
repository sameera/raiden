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
// Parents 20 and 30 are closed, so they are outside the query and show as headers. Group 20 holds
// stories 21 and 22 with 23 indented under 21; group 30 holds 31 and 32; 40 is a loose row.
const ISSUES: FakeIssue[] = [
    { n: 20, title: "Parent twenty", state: "CLOSED" },
    { n: 21, title: "Story twenty-one", parent: 20 },
    { n: 23, title: "Task twenty-three", parent: 21 },
    { n: 22, title: "Story twenty-two", parent: 20 },
    { n: 30, title: "Parent thirty", state: "CLOSED" },
    { n: 31, title: "Story thirty-one", parent: 30 },
    { n: 32, title: "Story thirty-two", parent: 30 },
    { n: 40, title: "Loose" },
];
const NUMS: number[] = [21, 23, 22, 31, 32, 40];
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
const header = (n: number): HTMLElement => sheet().querySelector<HTMLElement>(`.rd-lb-head[aria-label*="#${n} "]`)!;
const link = (n: number): HTMLElement => sheet().querySelector<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const savedNums = (g: FakeGitHub): number[] => (g.orders.get("") ?? []).map((x) => NUMS.find((n) => id(n) === x)!);

async function press(el: HTMLElement, key: "ArrowUp" | "ArrowDown", shiftKey: boolean = false): Promise<void> {
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, shiftKey, bubbles: true, cancelable: true }));
    });
    await settle();
}
const toggle = (n: number): void => {
    const button = sheet().querySelector<HTMLButtonElement>(`.rd-lb-toggle[aria-label$="children of #${n}"]`)!;
    act(() => button.click());
};

describe("moving a parent header with the keyboard (story #161)", () => {
    it("moves a collapsed provenance group with all its hidden rows, then reopens it", async () => {
        const g = await open();
        act(() => header(20).querySelector<HTMLButtonElement>('.rd-lb-head__toggle')!.click());
        expect(rows()).toEqual(["31", "32", "40"]);
        expect(header(20).querySelector('.rd-lb-head__toggle')?.getAttribute("aria-expanded")).toBe("false");
        await press(header(20), "ArrowDown");
        expect(savedNums(g)).toEqual([31, 32, 21, 23, 22, 40]);
        expect(rows()).toEqual(["31", "32", "40"]);
        act(() => header(20).querySelector<HTMLButtonElement>('.rd-lb-head__toggle')!.click());
        expect(rows()).toEqual(["31", "32", "21", "23", "22", "40"]);
    });

    it("moves every row of the group with the header, in their order (AC1, 159:G4)", async () => {
        const g = await open();
        expect(rows()).toEqual(["21", "23", "22", "31", "32", "40"]);
        await press(header(30), "ArrowUp");
        expect(rows()).toEqual(["31", "32", "21", "23", "22", "40"]);
        expect(savedNums(g)).toEqual([31, 32, 21, 23, 22, 40]);
    });

    it("moves the indented rows of the group too (AC2, 159:G4)", async () => {
        const g = await open();
        await press(header(20), "ArrowDown");
        expect(rows()).toEqual(["31", "32", "21", "23", "22", "40"]);
        expect(savedNums(g)).toEqual([31, 32, 21, 23, 22, 40]);
    });

    it("passes the whole neighbouring group or block, not only its first row (AC3, 159:G2)", async () => {
        const g = await open();
        await press(header(30), "ArrowDown");
        // The neighbour below is the loose row: one row.
        expect(rows()).toEqual(["21", "23", "22", "40", "31", "32"]);
        await press(header(30), "ArrowUp");
        await press(header(30), "ArrowUp");
        expect(rows()).toEqual(["31", "32", "21", "23", "22", "40"]);
        expect(savedNums(g)).toEqual([31, 32, 21, 23, 22, 40]);
    });

    it("keeps the order of every row outside the group, including rows a collapse hides (159:G5, 159:G6)", async () => {
        const g = await open();
        toggle(21);
        expect(rows()).toEqual(["21", "22", "31", "32", "40"]);
        await press(header(20), "ArrowDown");
        // Hidden row 23 moved with its group; the other rows kept their order.
        expect(rows()).toEqual(["31", "32", "21", "22", "40"]);
        expect(savedNums(g)).toEqual([31, 32, 21, 23, 22, 40]);
    });

    it("never lands between a collapsed parent row and its hidden rows (159:G29)", async () => {
        const g = await open(true, [...ISSUES, { n: 41, title: "Story forty-one", parent: 40 }]);
        toggle(40);
        await press(header(30), "ArrowDown");
        const saved = (g.orders.get("") ?? []);
        expect(saved.indexOf(id(41))).toBe(saved.indexOf(id(40)) + 1);
        expect(saved.indexOf(id(31))).toBeGreaterThan(saved.indexOf(id(41)));
    });

    it("leaves a collapsed parent row collapsed after its group moves (159:G30)", async () => {
        await open();
        toggle(21);
        await press(header(20), "ArrowDown");
        const button = sheet().querySelector<HTMLElement>('[aria-label="Expand children of #21"]');
        expect(button?.getAttribute("aria-expanded")).toBe("false");
    });

    it("keeps focus on the moved header (AC1, 159:G8)", async () => {
        await open();
        await press(header(30), "ArrowUp");
        expect(document.activeElement).toBe(header(30));
        await press(header(30), "ArrowDown");
        expect(document.activeElement).toBe(header(30));
    });

    it("makes each header a focus stop that names its parent (AC4, 159:G9)", async () => {
        await open();
        const heads = Array.from(sheet().querySelectorAll<HTMLElement>(".rd-lb-head"));
        expect(heads).toHaveLength(2);
        for (const head of heads) {
            expect(head.tabIndex).toBe(0);
            head.focus();
            expect(document.activeElement).toBe(head);
        }
        expect(header(20).getAttribute("aria-label")).toMatch(/#20 Parent twenty/);
        expect(header(30).getAttribute("aria-label")).toMatch(/#30 Parent thirty/);
    });

    it("offers header moves to editors only (159:G20)", async () => {
        const g = await open(false);
        expect(header(30).tabIndex).toBe(0);
        await press(header(30), "ArrowUp");
        expect(rows()).toEqual(["21", "23", "22", "31", "32", "40"]);
        expect(g.orders.size).toBe(0);
    });

    it("gives a header no move to another band (159:G16)", async () => {
        const g = await open();
        await press(header(30), "ArrowUp", true);
        await press(header(30), "ArrowDown", true);
        expect(rows()).toEqual(["21", "23", "22", "31", "32", "40"]);
        expect(g.orders.size).toBe(0);
        expect(Object.keys(g.assignments)).toHaveLength(0);
    });
});
