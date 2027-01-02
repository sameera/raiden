// @vitest-environment jsdom
// Story #138: drag an unplanned issue from the side sheet into a band at a chosen point (D6, D7, D8).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { fire, Transfer } from "./testing/drag.ts";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01"), sprint("c", "2099-01-05", "2099-01-18")];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Alpha", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Beta", sprints: [["P", "F", "a"]] },
    { n: 3, title: "Alder" },
    { n: 4, title: "Delta", sprints: [["P", "F", "b"]] },
    { n: 5, title: "Alpine", sprints: [["P", "F", "a"]] },
    { n: 6, title: "Omega" },
];
const id = (n: number): string => idOf("acme/widgets", n);
// Every row is 20 pixels tall, on a 30-pixel pitch in page order, so row k's middle is at 30k + 10.
const ROW_PITCH: number = 30;

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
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

async function open(gateway: FakeGitHub, login = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

function live(o: Partial<FakeOptions> & { mayEdit?: boolean; sprints?: Record<string, unknown>[] } = {}): FakeGitHub {
    const { mayEdit, sprints, ...rest } = o;
    return fakeGitHub({ issues: ISSUES, sync: { source: { project: "P", field: "F" }, sprints: sprints ?? SPRINTS, milestones: [], mayEdit: mayEdit ?? true }, ...rest });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const sheet = (): HTMLElement => $<HTMLElement>(".rd-sheet")!;
const band = (key: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!;
const nums = (el: Element | null): string[] => Array.from(el?.querySelectorAll<HTMLElement>(".rd-lb-row") ?? [], (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const mid = (n: number): number => Array.from(document.querySelectorAll(".rd-lb-row")).indexOf(row(n)) * ROW_PITCH + 10;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
// The band's rows and markers in page order, a marker as "|".
const marked = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row, .rd-drop-marker"), (el) => (el.classList.contains("rd-drop-marker") ? "|" : el.dataset.num!));
async function filterBy(text: string): Promise<void> {
    const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
    await act(async () => {
        input.value = text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}

// A drag the test steps through: start, hover at a height, then drop or end.
async function start(from: Element): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => void fire(from, "dragstart", dt));
    return dt;
}
async function hover(dt: Transfer, over: Element, y: number): Promise<void> {
    await act(async () => {
        fire(over, "dragenter", dt, { y });
        fire(over, "dragover", dt, { y });
    });
}
async function drop(dt: Transfer, from: Element, over: Element, y: number): Promise<void> {
    await act(async () => {
        fire(over, "drop", dt, { y });
        fire(from, "dragend", dt);
    });
    await settle();
}

describe("the insertion marker (story #138, D6)", () => {
    it("marks the gap between two rows nearest the pointer while a side-sheet row is dragged over a band (AC1, G12)", async () => {
        await open(live());
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(2), mid(2) - 4);
        expect(marked("a")).toEqual(["1", "|", "2", "5"]);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await hover(dt, row(2), mid(2) + 4);
        expect(marked("a")).toEqual(["1", "2", "|", "5"]);
        await hover(dt, row(5), mid(5) + 6);
        expect(marked("a")).toEqual(["1", "2", "5", "|"]);
        expect($$(".rd-drop-marker")).toHaveLength(1);
        await act(async () => void fire(from, "dragend", dt));
        expect($$(".rd-drop-marker")).toHaveLength(0);
    });

    it("puts the marker at the top of the band over its card, and in a band with no shown rows (G12)", async () => {
        await open(live());
        const dt: Transfer = await start(row(3));
        await hover(dt, band("a").querySelector(".rd-band__card")!, 9999);
        expect(marked("a")).toEqual(["|", "1", "2", "5"]);
        await hover(dt, band("c").querySelector(".rd-band__card")!, 0);
        expect(marked("c")).toEqual(["|"]);
        expect($$(".rd-drop-marker")).toHaveLength(1);
    });

    it("shows no marker for a drag that starts in a band, and lands that drop at the top of the band (G13)", async () => {
        const gateway = live();
        await open(gateway);
        const from: HTMLElement = row(4);
        const dt: Transfer = await start(from);
        await hover(dt, row(2), mid(2) + 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        await drop(dt, from, row(2), mid(2) + 4);
        expect(nums(band("a"))).toEqual(["4", "1", "2", "5"]);
    });
});

describe("dropping a side-sheet row at the marked point (story #138, D6)", () => {
    it("takes the row out of the side sheet, shows it at the marked point and saves the band's sprint (AC2, G14, G24)", async () => {
        const gateway = live();
        await open(gateway);
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(2), mid(2) - 4);
        await drop(dt, from, row(2), mid(2) - 4);
        // Epic #143, G13: a drop lands at the top of the band, or under an ancestor shown there.
        expect(nums(sheet())).toEqual(["6"]);
        expect(nums(band("a"))).toEqual(["3", "1", "2", "5"]);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        expect(moves(gateway)).toEqual([{ to: "backend", path: MOVE_PATH, method: "POST", body: { owner: "acme", name: "widgets", issue: id(3), sprint: "a" } }]);
    });

    it("drops after the last shown row when the marker is there", async () => {
        await open(live());
        const from: HTMLElement = row(6);
        const dt: Transfer = await start(from);
        await hover(dt, row(5), mid(5) + 6);
        await drop(dt, from, row(5), mid(5) + 6);
        // Epic #143, G13: a drop lands at the top of the band, or under an ancestor shown there.
        expect(nums(band("a"))).toEqual(["6", "1", "2", "5"]);
    });

    it("keeps the sprint after a reload, at the band's saved order (AC2, AC3, G15, 159:G17)", async () => {
        const gateway = live();
        await open(gateway);
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(1), mid(1) - 4);
        await drop(dt, from, row(1), mid(1) - 4);
        expect(nums(band("a"))).toEqual(["3", "1", "2", "5"]);
        await open(gateway);
        expect(nums(band("a"))).toEqual(["3", "1", "2", "5"]);
        expect(nums(sheet())).toEqual(["6"]);
    });

    it("keeps rows the text filter hides in their places in the band's order (G14)", async () => {
        await open(live());
        await filterBy("Al");
        expect(nums(band("a"))).toEqual(["1", "5"]);
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(5), mid(5) - 4);
        await drop(dt, from, row(5), mid(5) - 4);
        // Epic #143, G13: a drop lands at the top of the band, or under an ancestor shown there.
        expect(nums(band("a"))).toEqual(["3", "1", "5"]);
        await filterBy("");
        expect(nums(band("a"))).toEqual(["3", "1", "2", "5"]);
    });

    it("returns the row to the side sheet and says the move was not saved when the save fails (AC4, G25)", async () => {
        let answer: (r: GitHubResult | undefined) => void = () => undefined;
        const gateway = live({ move: () => new Promise<GitHubResult | undefined>((r) => (answer = r)) });
        await open(gateway);
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(2), mid(2) - 4);
        await drop(dt, from, row(2), mid(2) - 4);
        // Epic #143, G13: a drop lands at the top of the band, or under an ancestor shown there.
        expect(nums(band("a"))).toEqual(["3", "1", "2", "5"]);
        answer({ ok: false, kind: "network", status: 0 } as GitHubResult);
        await settle();
        expect(nums(sheet())).toEqual(["3", "6"]);
        expect(nums(band("a"))).toEqual(["1", "2", "5"]);
        expect($<HTMLElement>(".rd-bands__notice")!.textContent).toBe("The move of #3 was not saved. Raiden's backend is unavailable.");
    });
});

describe("who can drag from the side sheet (story #138, D7)", () => {
    it("lets a person without the maintain or admin role drag nothing from the side sheet (AC5, G22)", async () => {
        const gateway = live({ mayEdit: false });
        await open(gateway);
        expect(nums(sheet()).map((n) => row(Number(n)).getAttribute("draggable"))).toEqual([null, null]);
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, row(2), mid(2) - 4);
        expect($$(".rd-drop-marker")).toHaveLength(0);
        await drop(dt, from, row(2), mid(2) - 4);
        expect(nums(sheet())).toEqual(["3", "6"]);
        expect(moves(gateway)).toEqual([]);
    });

    it("moves nothing for a drop that carries more than Raiden's row marker (G23)", async () => {
        const gateway = live();
        await open(gateway);
        const from: HTMLElement = row(3);
        await act(async () => void fire(from, "dragstart", new Transfer()));
        const dt = new Transfer({ [MOVE_MARKER]: id(3), "text/uri-list": "https://example.com" });
        await act(async () => {
            fire(row(2), "dragover", dt, { y: mid(2) - 4 });
            fire(row(2), "drop", dt, { y: mid(2) - 4 });
            fire(from, "dragend", dt);
        });
        await settle();
        expect(nums(sheet())).toEqual(["3", "6"]);
        expect(moves(gateway)).toEqual([]);
    });
});

describe("empty sprints stay drop targets (story #138, D8)", () => {
    it("shows an empty sprint that has not ended with Hide empty iterations on, and takes a drop on it (AC6, G16)", async () => {
        stored = {};
        const gateway = live();
        await open(gateway);
        expect(band("c")).not.toBeNull();
        const from: HTMLElement = row(3);
        const dt: Transfer = await start(from);
        await hover(dt, band("c").querySelector(".rd-band__card")!, 0);
        await drop(dt, from, band("c").querySelector(".rd-band__card")!, 0);
        expect(nums(band("c"))).toEqual(["3"]);
        expect(gateway.assignments[id(3)]).toBe("c");
    });

    it("still hides an empty sprint that has ended", async () => {
        stored = { groomBandFilters: { hideCompleted: false, hideEmpty: true } };
        await open(live({ sprints: [...SPRINTS, sprint("old", "2020-01-06", "2020-01-19")] }));
        expect(band("c")).not.toBeNull();
        expect($('.rd-band[data-sprint="old"]')).toBeNull();
        expect(band("a")).not.toBeNull();
    });
});
