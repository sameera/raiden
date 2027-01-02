// @vitest-environment jsdom
// Story #162 of epic #159: drag a row, parent row or header to a new place in its band.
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
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
// Parents 20 and 30 are closed, so they show as headers. Group 20 holds stories 21 and 22 with 23
// indented under 21; group 30 holds 31 and 32; 40 is a loose row. `in` puts every row in a sprint.
const issues = (to: string | null): FakeIssue[] => {
    const at = to === null ? {} : { sprints: [["P", "F", to]] as [string, string, string][] };
    return [
        { n: 20, title: "Parent twenty", state: "CLOSED" },
        { n: 21, title: "Story twenty-one", parent: 20, ...at },
        { n: 23, title: "Task twenty-three", parent: 21, ...at },
        { n: 22, title: "Story twenty-two", parent: 20, ...at },
        { n: 30, title: "Parent thirty", state: "CLOSED" },
        { n: 31, title: "Story thirty-one", parent: 30, ...at },
        { n: 32, title: "Story thirty-two", parent: 30, ...at },
        { n: 40, title: "Loose", ...at },
    ];
};
const NUMS: number[] = [21, 23, 22, 31, 32, 40];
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

async function open(to: string | null, mayEdit: boolean = true, extra: Partial<Parameters<typeof fakeGitHub>[0]> = {}): Promise<FakeGitHub> {
    const gateway = fakeGitHub({ issues: issues(to), sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit }, ...extra });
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

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const sheet = (): HTMLElement => $<HTMLElement>(".rd-sheet")!;
const band = (key: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!;
const nums = (el: Element | null): number[] => Array.from(el?.querySelectorAll<HTMLElement>(".rd-lb-row") ?? [], (r) => Number(r.dataset.num));
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const header = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-head[aria-label*="#${n} "]`)!;
const mid = (n: number): number => Array.from(document.querySelectorAll(".rd-lb-row")).indexOf(row(n)) * ROW_PITCH + 10;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
const orderWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === "/grooming/order");
const savedNums = (g: FakeGitHub, band: string): number[] => (g.orders.get(band) ?? []).map((x) => NUMS.find((n) => id(n) === x)!);
// The rows and markers of a container in page order, a marker as 0.
const marked = (el: Element): number[] => Array.from(el.querySelectorAll<HTMLElement>(".rd-lb-row, .rd-drop-marker"), (e) => (e.classList.contains("rd-drop-marker") ? 0 : Number(e.dataset.num)));

async function drag(from: Element, over: Element, y: number, end: boolean = true): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(over, "dragenter", dt, { y });
        fire(over, "dragover", dt, { y });
    });
    if (end) {
        await act(async () => {
            fire(over, "drop", dt, { y });
            fire(from, "dragend", dt);
        });
        await settle();
    }
    return dt;
}
const above = (n: number): number => mid(n) - 4;
const below = (n: number): number => mid(n) + 4;

describe("drag inside the list of unplanned items (159:G11)", () => {
    it("uses a collapsed provenance header as a drop target", async () => {
        const g = await open(null);
        await act(async () => void header(20).querySelector<HTMLButtonElement>(".rd-lb-head__toggle")!.click());
        expect(nums(sheet())).toEqual([31, 32, 40]);
        await drag(row(40), header(20), -1);
        expect(savedNums(g, "")).toEqual([40, 21, 23, 22, 31, 32]);
        expect(nums(sheet())).toEqual([40, 31, 32]);
    });

    it("drops a single row between two rows of the list (159:G11)", async () => {
        const g = await open(null);
        await drag(row(40), row(31), above(31));
        expect(nums(sheet())).toEqual([21, 23, 22, 40, 31, 32]);
        expect(savedNums(g, "")).toEqual([21, 23, 22, 40, 31, 32].filter((n) => n !== 20));
    });

    it("drops a parent row with its indented rows, in their order (159:G11, 159:G10)", async () => {
        const g = await open(null);
        await drag(row(21), row(40), above(40));
        expect(nums(sheet())).toEqual([22, 31, 32, 21, 23, 40]);
        expect(savedNums(g, "")).toEqual([22, 31, 32, 21, 23, 40]);
    });

    it("drops a header with every row of its group, at the end of the list (159:G11, 159:G10)", async () => {
        const g = await open(null);
        await drag(header(20), row(40), below(40));
        expect(nums(sheet())).toEqual([31, 32, 40, 21, 23, 22]);
        expect(savedNums(g, "")).toEqual([31, 32, 40, 21, 23, 22]);
        expect(moves(g)).toHaveLength(0);
    });
});

describe("drag inside a sprint band (159:G10)", () => {
    it("drops a row between two items of its band (159:G10)", async () => {
        const g = await open("a");
        await drag(row(40), row(31), above(31));
        expect(nums(band("a"))).toEqual([21, 23, 22, 40, 31, 32]);
        expect(moves(g)).toHaveLength(0);
    });

    it("drops a parent row and a header with their rows, keeping their inner order (159:G10)", async () => {
        await open("a");
        await drag(row(21), row(40), above(40));
        expect(nums(band("a"))).toEqual([22, 31, 32, 21, 23, 40]);
        await drag(header(30), row(22), above(22));
        expect(nums(band("a"))).toEqual([31, 32, 22, 21, 23, 40]);
    });

    it("refuses a gap inside another group: no marker and no write (159:G10)", async () => {
        const g = await open("a");
        await drag(row(40), row(32), above(32));
        expect($$(".rd-drop-marker")).toHaveLength(0);
        expect(nums(band("a"))).toEqual(NUMS);
        expect(orderWrites(g)).toHaveLength(0);
        expect($$(".rd-lb-head")).toHaveLength(2);
    });
});

describe("the insertion marker (159:G12)", () => {
    it("shows one marker at the gap nearest the pointer while a row is dragged inside its band (159:G12)", async () => {
        await open("a");
        const dt = await drag(row(40), row(31), above(31), false);
        expect(marked(band("a"))).toEqual([21, 23, 22, 0, 31, 32, 40]);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await act(async () => {
            fire(row(32), "dragover", dt, { y: below(32) });
        });
        expect(marked(band("a"))).toEqual([21, 23, 22, 31, 32, 0, 40]);
        await act(async () => void fire(row(40), "dragend", dt));
        expect($$(".rd-drop-marker")).toHaveLength(0);
    });

    it("shows the marker in the list of unplanned items for a header drag (159:G12)", async () => {
        await open(null);
        await drag(header(20), row(32), below(32), false);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        expect(marked(sheet())).toEqual([21, 23, 22, 31, 32, 0, 40]);
    });

    it("shows the marker above a group's header when the gap opens that group (159:G12)", async () => {
        await open(null);
        await drag(row(40), row(31), above(31), false);
        const list = Array.from(sheet().querySelectorAll<HTMLElement>(".rd-lb-head, .rd-drop-marker, .rd-lb-row"), (e) => e.className.split(" ")[0]);
        expect(list.slice(list.indexOf("rd-drop-marker"), list.indexOf("rd-drop-marker") + 2)).toEqual(["rd-drop-marker", "rd-lb-head"]);
    });
});

describe("a drop that changes nothing (159:G13)", () => {
    it("saves nothing for a gap inside the dragged block or right next to it (159:G13)", async () => {
        const g = await open(null);
        await drag(row(21), row(23), above(23));
        await drag(row(21), row(23), below(23));
        await drag(header(20), row(22), above(22));
        await drag(header(20), row(31), above(31));
        expect(nums(sheet())).toEqual(NUMS);
        expect(orderWrites(g)).toHaveLength(0);
        expect(moves(g)).toHaveLength(0);
    });
});

async function filterBy(text: string): Promise<void> {
    const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
    await act(async () => {
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}

describe("a drag with a filter on (159:G10, 159:G13)", () => {
    it("moves a filtered row above the first visible group without splitting its hidden siblings", async () => {
        const g = await open(null);
        await filterBy("two");
        expect(nums(sheet())).toEqual([22, 32]);
        await drag(row(32), row(22), above(22));
        expect(nums(sheet())).toEqual([32, 22]);
        await filterBy("");
        expect(savedNums(g, "")).toEqual([32, 21, 23, 22, 31, 40]);
    });

    it("moves a matching row into a sprint with no visible matches", async () => {
        await open(null);
        await filterBy("twenty-two");
        await drag(row(22), band("b"), 0);
        expect(nums(band("b"))).toEqual([22]);
        await filterBy("");
        expect(nums(sheet())).toEqual([21, 23, 31, 32, 40]);
    });

    it("drops a header with every row of its group at the end, past rows the filter hides (159:G10, 159:G6)", async () => {
        const g = await open(null);
        // The filter hides 40, which sits after 32.
        await filterBy("Story t");
        expect(nums(sheet())).toEqual([21, 23, 22, 31, 32]);
        await drag(header(20), row(32), below(32));
        expect(savedNums(g, "")).toEqual([31, 32, 40, 21, 23, 22]);
    });

    it("saves nothing for the gap right below the block when a filter-hidden row sits under it (159:G13)", async () => {
        const g = await open(null);
        await drag(row(40), row(31), above(31));
        const writes: number = orderWrites(g).length;
        await filterBy("Story t");
        await drag(row(22), row(31), above(31));
        expect(orderWrites(g)).toHaveLength(writes);
        expect(savedNums(g, "")).toEqual([21, 23, 22, 40, 31, 32]);
    });
});

describe("a header dropped on another band keeps the group's order (159:G14)", () => {
    it("lands a group's rows in the order the band shows them (159:G14)", async () => {
        await open("a");
        // 23 sits under 21 in the hierarchy, so the lead cannot put it after 22.
        await drag(row(23), row(31), above(31));
        expect(nums(band("a"))).toEqual(NUMS);
        await drag(row(22), row(21), above(21));
        expect(nums(band("a"))).toEqual([22, 21, 23, 31, 32, 40]);
        await drag(header(20), band("b"), 0);
        expect(nums(band("b"))).toEqual([22, 21, 23]);
    });
});

describe("a drop never splits a collapsed parent row (159:G29)", () => {
    it("keeps a collapsed parent row's hidden rows in place when a drop lands after them (159:G29)", async () => {
        const g = await open(null);
        const toggle = $<HTMLButtonElement>('.rd-lb-toggle[aria-label$="children of #21"]')!;
        await act(async () => void toggle.click());
        expect(nums(sheet())).toEqual([21, 22, 31, 32, 40]);
        await drag(row(40), row(31), above(31));
        expect(savedNums(g, "")).toEqual([21, 23, 22, 40, 31, 32]);
        expect(nums(sheet())).toEqual([21, 22, 40, 31, 32]);
        expect($<HTMLButtonElement>('.rd-lb-toggle[aria-label$="children of #21"]')!.getAttribute("aria-expanded")).toBe("false");
    });
});

describe("only an editor can drag (159:G20)", () => {
    it("offers no drag on rows or headers, and a drop changes nothing (159:G20)", async () => {
        const g = await open(null, false);
        expect(row(40).getAttribute("draggable")).toBeNull();
        expect(header(20).getAttribute("draggable")).toBeNull();
        await drag(row(40), row(31), above(31));
        expect(nums(sheet())).toEqual(NUMS);
        expect(orderWrites(g)).toHaveLength(0);
    });

    it("makes rows and headers of an editor draggable (159:G20)", async () => {
        await open(null);
        expect(row(40).getAttribute("draggable")).toBe("true");
        expect(header(20).getAttribute("draggable")).toBe("true");
    });
});

describe("drop of a parent row whose child row sits in another band (159:G10, 159:G23)", () => {
    // Task 23 sits in sprint b; its parent row 21 and every other row sit in sprint a.
    const split = (): FakeIssue[] => issues("a").map((i) => (i.n === 23 ? { ...i, sprints: [["P", "F", "b"]] as [string, string, string][] } : i));

    it("pulls the child row in and lands the block at the marker gap, not at the top of the band (159:G10, 159:G23)", async () => {
        const g = await open("a", true, { issues: split() });
        expect(nums(band("a"))).toEqual([21, 22, 31, 32, 40]);
        await drag(row(21), band("a"), below(40));
        expect(moves(g).map((r) => (r.body as { issue: string }).issue)).toEqual([id(23)]);
        expect(nums(band("a"))).toEqual([22, 31, 32, 40, 21, 23]);
        expect(savedNums(g, "a")).toEqual([22, 31, 32, 40, 21, 23]);
    });

    it("pulls the child row in under its parent row when the drop lands in place (159:G13, 159:G23)", async () => {
        const g = await open("a", true, { issues: split() });
        await drag(row(21), band("a"), above(21));
        expect(moves(g).map((r) => (r.body as { issue: string }).issue)).toEqual([id(23)]);
        expect(nums(band("a"))).toEqual([21, 23, 22, 31, 32, 40]);
    });
});

describe("drop on another band (159:G14, 159:G21, 159:G23)", () => {
    it("moves a row dropped on another sprint's band to that sprint, as it does today (159:G23)", async () => {
        const g = await open("a");
        await drag(row(40), band("b"), 0);
        expect(moves(g).map((r) => (r.body as { issue: string }).issue)).toEqual([id(40)]);
        expect(nums(band("b"))).toEqual([40]);
    });

    it("moves every issue of a dropped header's group, child rows included, in their order (159:G14, 159:G21)", async () => {
        const g = await open("a");
        await drag(header(20), band("b"), 0);
        expect(moves(g).map((r) => (r.body as { issue: string; sprint: string }).issue).sort()).toEqual([id(21), id(22), id(23)].sort());
        expect(moves(g).every((r) => (r.body as { sprint: string }).sprint === "b")).toBe(true);
        expect(nums(band("b"))).toEqual([21, 23, 22]);
        expect(nums(band("a"))).toEqual([31, 32, 40]);
        // Nothing but a sprint write per issue and the band orders: no other GitHub write (G21).
        expect(g.backend.every((r) => r.path === MOVE_PATH || r.path === "/grooming/order" || r.path === "/grooming/sync")).toBe(true);
    });

    it("moves a header's group to the list of unplanned items too (159:G14)", async () => {
        await open("a");
        await drag(header(30), sheet(), 0);
        expect(nums(sheet())).toEqual([31, 32]);
        expect(nums(band("a"))).toEqual([21, 23, 22, 40]);
    });

    it("sends each failed issue back to its band, keeps the others moved and names the failures in one notice (159:G15)", async () => {
        const g = await open("a", true, { move: (r) => ((r.body as { issue: string }).issue === id(22) ? { ok: false, kind: "network" } : undefined) });
        await drag(header(20), band("b"), 0);
        expect(nums(band("b"))).toEqual([21, 23]);
        expect(nums(band("a"))).toContain(22);
        const alerts = $$(".rd-bands__notice");
        expect(alerts).toHaveLength(1);
        expect(alerts[0]!.textContent).toContain("#22");
        expect(alerts[0]!.textContent).not.toContain("#21");
        expect(moves(g)).toHaveLength(3);
    });
});

describe("a header has no keyboard move to another band (159:G16)", () => {
    it("changes nothing on Alt+Shift+Up and Alt+Shift+Down (159:G16)", async () => {
        const g = await open("b");
        for (const key of ["ArrowUp", "ArrowDown"]) {
            await act(async () => {
                header(20).focus();
                header(20).dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
            });
            await settle();
        }
        expect(moves(g)).toHaveLength(0);
        expect(nums(band("b"))).toEqual(NUMS);
    });
});
