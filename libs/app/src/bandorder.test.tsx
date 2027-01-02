// @vitest-environment jsdom
// Epic #149, story #152 and epic #159, story #163: Raiden keeps the order of every band, a project sprint's too (D8, D9, 159:D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { MOVE_PATH } from "./moves.ts";
import { ORDER_PATH } from "./bandorder.ts";
import { orderItems, type ListItem } from "./backloglist.ts";
import type { LiveIssue } from "./backlogload.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const raidenSprint = { id: "raiden:1", field: "", iteration: "", name: "Old", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01"), raidenSprint];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "One", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Two", sprints: [["P", "F", "a"]] },
    { n: 3, title: "Three" },
    { n: 4, title: "Four" },
    { n: 5, title: "Five" },
];
const id = (n: number): string => idOf("acme/widgets", n);

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let repos: RepoStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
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

async function open(gateway: FakeGitHub, login = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    repos = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: repos,
        });
    });
    await settle();
}

function live(o: { linked?: boolean; mayEdit?: boolean; assignments?: Record<string, string | null>; orders?: { band: string | null; issues: string[] }[] } & Partial<FakeOptions> = {}): FakeGitHub {
    const { linked, mayEdit, assignments, orders, ...rest } = o;
    return fakeGitHub({
        issues: ISSUES.map((i) => ({ ...i })),
        sync: {
            source: linked === false ? null : { project: "P", field: "F" },
            sprints: linked === false ? [raidenSprint] : SPRINTS,
            milestones: [],
            assignments: assignments ?? { [id(4)]: "raiden:1", [id(5)]: "raiden:1" },
            orders,
            mayEdit: mayEdit ?? true,
        },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const link = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const saves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === ORDER_PATH);
const notice = (): string => $<HTMLElement>(".rd-bands__notice")?.textContent ?? "";
async function up(n: number): Promise<void> {
    await act(async () => {
        link(n).focus();
        link(n).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}

describe("band order is kept by Raiden (story #152)", () => {
    it("keeps a reordered Raiden sprint band and no-sprint band after a reload, with no linked project (149:G16)", async () => {
        const gateway = live({ linked: false, assignments: { [id(4)]: "raiden:1", [id(5)]: "raiden:1" } });
        await open(gateway);
        expect(rowsIn("raiden:1")).toEqual(["4", "5"]);
        await up(5);
        expect(rowsIn("raiden:1")).toEqual(["5", "4"]);
        const sheet: string[] = rowsIn("none");
        await up(Number(sheet[sheet.length - 1]));
        const reordered: string[] = rowsIn("none");
        expect(saves(gateway).map((r) => r.body)).toEqual([
            { owner: "acme", name: "widgets", band: "raiden:1", issues: [id(5), id(4)] },
            { owner: "acme", name: "widgets", band: null, issues: reordered.map((n) => id(Number(n))) },
        ]);
        await open(gateway);
        expect(rowsIn("raiden:1")).toEqual(["5", "4"]);
        expect(rowsIn("none")).toEqual(reordered);
    });

    it("keeps the no-sprint band's order with a linked project, for another person too (149:G16)", async () => {
        const gateway = live({ assignments: {} });
        await open(gateway);
        const before: string[] = rowsIn("none");
        await up(Number(before[before.length - 1]));
        const after: string[] = rowsIn("none");
        expect(after).not.toEqual(before);
        await open(gateway, "grace");
        expect(rowsIn("none")).toEqual(after);
    });

    it("saves the order of the band a row was dropped into, when it is not a project sprint (149:G16)", async () => {
        const gateway = live();
        await open(gateway);
        const dt = { data: new Map<string, string>(), types: [] as string[], setData(t: string, v: string) { this.data.set(t, v); this.types = [...this.data.keys()]; }, getData(t: string) { return this.data.get(t) ?? ""; }, effectAllowed: "", dropEffect: "" };
        const fire = (el: Element, type: string): void => {
            const e: Event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperty(e, "dataTransfer", { value: dt });
            el.dispatchEvent(e);
        };
        const from: HTMLElement = $<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        await act(async () => {
            fire(from, "dragstart");
            fire(band("raiden:1"), "dragenter");
            fire(band("raiden:1"), "dragover");
            fire(band("raiden:1"), "drop");
            fire(from, "dragend");
        });
        await settle();
        expect(gateway.backend.filter((r) => r.path === MOVE_PATH).length).toBe(1);
        expect(saves(gateway).at(-1)?.body).toEqual({ owner: "acme", name: "widgets", band: "raiden:1", issues: [id(3), id(4), id(5)] });
    });

    it("shows rows that joined a band after its order was saved after the named rows (149:G17, 159:G26)", async () => {
        const gateway = live({ orders: [{ band: "raiden:1", issues: [id(5), "I_unknown"] }] });
        await open(gateway);
        expect(rowsIn("raiden:1")).toEqual(["5", "4"]);
    });

    it("saves a project sprint's order and shows it after a reload, for a second editor too (159:G17)", async () => {
        const gateway = live();
        await open(gateway);
        await up(2);
        expect(rowsIn("a")).toEqual(["2", "1"]);
        expect(saves(gateway).map((r) => r.body)).toEqual([{ owner: "acme", name: "widgets", band: "a", issues: [id(2), id(1)] }]);
        await open(gateway, "grace");
        expect(rowsIn("a")).toEqual(["2", "1"]);
    });

    it("keeps a project sprint's order on screen and shows a notice when the save fails (159:G18)", async () => {
        const gateway = live({ order: () => ({ ok: false, kind: "network" }) as GitHubResult });
        await open(gateway);
        await up(2);
        expect(rowsIn("a")).toEqual(["2", "1"]);
        expect(notice()).toBe("The order of this band was not saved. Raiden's backend is unavailable.");
    });

    it("saves the order of a row dropped into a project sprint's band (159:G17, 159:G21)", async () => {
        const gateway = live();
        await open(gateway);
        const dt = { data: new Map<string, string>(), types: [] as string[], setData(t: string, v: string) { this.data.set(t, v); this.types = [...this.data.keys()]; }, getData(t: string) { return this.data.get(t) ?? ""; }, effectAllowed: "", dropEffect: "" };
        const fire = (el: Element, type: string): void => {
            const e: Event = new Event(type, { bubbles: true, cancelable: true });
            Object.defineProperty(e, "dataTransfer", { value: dt });
            el.dispatchEvent(e);
        };
        const from: HTMLElement = $<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        await act(async () => {
            fire(from, "dragstart");
            fire(band("b"), "dragenter");
            fire(band("b"), "dragover");
            fire(band("b"), "drop");
            fire(from, "dragend");
        });
        await settle();
        expect(saves(gateway).at(-1)?.body).toEqual({ owner: "acme", name: "widgets", band: "b", issues: [id(3)] });
    });

    it("shows a saved project-sprint order to someone who may not edit (159:G28)", async () => {
        const gateway = live({ mayEdit: false, orders: [{ band: "a", issues: [id(2), id(1)] }] });
        await open(gateway);
        expect(rowsIn("a")).toEqual(["2", "1"]);
        await up(1);
        expect(rowsIn("a")).toEqual(["2", "1"]);
        expect(saves(gateway)).toEqual([]);
    });

    it("moves a row to the neighbouring band with Alt+Shift+Down (159:G24)", async () => {
        const gateway = live();
        await open(gateway);
        await act(async () => {
            link(2).focus();
            link(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        expect(gateway.backend.filter((r) => r.path === MOVE_PATH).length).toBe(1);
        expect(rowsIn("b")).toContain("2");
        expect(rowsIn("a")).toEqual(["1"]);
    });

    it("offers reordering only to an editor (149:G19, 159:G20)", async () => {
        const gateway = live({ mayEdit: false });
        await open(gateway);
        await up(5);
        expect(rowsIn("raiden:1")).toEqual(["4", "5"]);
        expect(saves(gateway)).toEqual([]);
    });

    it("keeps a failed save's order on screen and shows a notice (149:G21, 159:G18)", async () => {
        const gateway = live({ order: () => ({ ok: false, kind: "network" }) as GitHubResult });
        await open(gateway);
        await up(5);
        expect(rowsIn("raiden:1")).toEqual(["5", "4"]);
        expect(notice()).toBe("The order of this band was not saved. Raiden's backend is unavailable.");
    });

    it("keeps one order save in flight per band, the newest order waiting behind it (149:G16, 159:G25)", async () => {
        const waiting: ((r: GitHubResult | undefined) => void)[] = [];
        const gateway = live({ order: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)) });
        await open(gateway);
        await up(5);
        await up(5);
        await up(4);
        expect(saves(gateway).length).toBe(1);
        waiting.shift()!(undefined);
        await settle();
        expect(saves(gateway).length).toBe(2);
        expect(saves(gateway)[1]!.body).toMatchObject({ issues: [id(4), id(5)] });
        waiting.shift()!(undefined);
        await settle();
    });
});

function rng(seed: number): () => number {
    let s: number = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

describe("a saved order applied to a band (149:G17)", () => {
    it("puts the named rows first in saved order, then every other row in its default order (149:G17, 159:G26)", () => {
        const next = rng(152);
        for (let run = 0; run < 300; run++) {
            const n: number = Math.floor(next() * 8);
            const items: ListItem[] = Array.from({ length: n }, (_, i) => ({ issue: { id: `I${i}` } as LiveIssue, chain: [], parents: [] }) as ListItem);
            const pool: string[] = [...items.map((x) => x.issue.id), "X1", "X2"];
            const saved: string[] = pool.filter(() => next() < 0.5).sort(() => next() - 0.5);
            const out: string[] = orderItems(items, saved).map((x) => x.issue.id);
            const named: string[] = saved.filter((s) => items.some((x) => x.issue.id === s));
            const rest: string[] = items.map((x) => x.issue.id).filter((x) => !saved.includes(x));
            expect(out).toEqual([...named, ...rest]);
        }
    });
});
