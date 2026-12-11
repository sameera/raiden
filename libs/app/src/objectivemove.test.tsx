// @vitest-environment jsdom
// Story #267 of epic #263: a goal editor changes an objective's rank by drag or by Alt+Up and
// Alt+Down. Test names carry the record's guarantees as (263:G<n>).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { Transfer, fire } from "./testing/drag.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import type { GitHubGateway } from "./gateway.ts";
import { OBJECTIVE_PATH, moveBelow, placeAfter, slotOf } from "./objectives.ts";
import { MOVE_PATH } from "./moves.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import type { SavedCopyStore } from "./savedcopy.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string) => ({ id, text });
const FOUR = [obj("o1", "One"), obj("o2", "Two"), obj("o3", "Three"), obj("o4", "Four")];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    clearGroomingCache();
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

async function open(gateway: GitHubGateway, login = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    clearGroomingCache();
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

interface LiveOptions extends Partial<FakeOptions> {
    objectives?: Record<string, { id: string; text: string }[]>;
    mayEdit?: boolean;
}
function live(o: LiveOptions = {}): FakeGitHub {
    const { objectives, mayEdit, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, objectives: objectives ?? { a: FOUR }, mayEdit: mayEdit ?? true }, ...rest });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const card = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const rowsOf = (id: string): HTMLElement[] => Array.from(card(id).querySelectorAll<HTMLElement>("li.rd-objective"));
const fieldOf = (id: string, rank: number): HTMLInputElement => rowsOf(id)[rank - 1]!.querySelector<HTMLInputElement>("input.rd-objective__field")!;
const handleOf = (id: string, rank: number): HTMLElement => rowsOf(id)[rank - 1]!.querySelector<HTMLElement>(".rd-objective__handle")!;
const shown = (id: string): string[] => rowsOf(id).map((r) => r.querySelector<HTMLInputElement>("input")?.value ?? r.textContent ?? "");
const objWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);
const bodies = (g: FakeGitHub): { change: string; id: string; after?: string }[] => objWrites(g).map((r) => r.body as { change: string; id: string; after?: string });
const tryAgain = (id: string): HTMLButtonElement | undefined => Array.from(card(id).querySelectorAll("button")).find((b) => b.textContent === "Try again");
const saved = (g: FakeGitHub, id = "a"): string[] => (g.objectives[id] ?? []).map((o) => o.text);

async function key(el: HTMLElement, k: string, init: KeyboardEventInit = { altKey: true }): Promise<void> {
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
    });
    await settle();
}
// A drag of a row's handle onto another row of the same card. y is above or below the row's middle;
// jsdom lays nothing out, so every rectangle is empty and the middle is 0.
async function dragRow(g: HTMLElement, onto: HTMLElement, y: number, end: boolean = true): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(g, "dragstart", dt);
        fire(onto, "dragenter", dt, { y });
        fire(onto, "dragover", dt, { y });
    });
    if (end) {
        await act(async () => {
            fire(onto, "drop", dt, { y });
            fire(g, "dragend", dt);
        });
        await settle();
    }
    return dt;
}
const ABOVE = -4;
const BELOW = 4;
const failMove = (): FakeOptions["objective"] => (r) => ((r.body as { change: string }).change === "move" ? { ok: false, kind: "network" } : undefined);

describe("moving an objective's rank", () => {
    it("moves a focused objective up or down with Alt+Up and Alt+Down and saves the order (263:G15, 263:G12)", async () => {
        const gateway = live();
        await open(gateway);
        await key(fieldOf("a", 3), "ArrowUp");
        expect(bodies(gateway)).toEqual([expect.objectContaining({ change: "move", id: "o3", after: "o1" })]);
        expect(shown("a")).toEqual(["One", "Three", "Two", "Four"]);
        expect(saved(gateway)).toEqual(["One", "Three", "Two", "Four"]);
        await key(fieldOf("a", 1), "ArrowDown");
        expect(bodies(gateway)[1]).toMatchObject({ change: "move", id: "o1", after: "o3" });
        await key(fieldOf("a", 2), "ArrowUp");
        expect(bodies(gateway)[2]).toMatchObject({ change: "move", id: "o1", after: "top" });
        // After a reload every reader sees the order the editor saved.
        await open(live({ mayEdit: false, objectives: gateway.objectives }), "bob");
        expect(rowsOf("a").map((r) => r.textContent)).toEqual([expect.stringContaining("One"), expect.stringContaining("Three"), expect.stringContaining("Two"), expect.stringContaining("Four")]);
    });

    it("keeps the moved objective focused and says its new rank (263:G15)", async () => {
        const gateway = live();
        await open(gateway);
        await key(fieldOf("a", 2), "ArrowDown");
        expect(document.activeElement).toBe(fieldOf("a", 3));
        expect(fieldOf("a", 3).value).toBe("Two");
        expect(card("a").querySelector('[role="status"][data-rank]')?.textContent).toBe("Rank 3 of 4");
        expect(card("a").textContent).toMatch(/Alt\+Up/);
        expect(card("a").textContent).toMatch(/Alt\+Down/);
    });

    it("sends nothing for a move past the first or last rank, or for Alt+Shift, which moves between sprints (263:G15)", async () => {
        const gateway = live();
        await open(gateway);
        await key(fieldOf("a", 1), "ArrowUp");
        await key(fieldOf("a", 4), "ArrowDown");
        await key(fieldOf("a", 2), "ArrowDown", { altKey: true, shiftKey: true });
        await key(fieldOf("a", 2), "ArrowDown", { altKey: false });
        expect(objWrites(gateway)).toHaveLength(0);
        expect(shown("a")).toEqual(["One", "Two", "Three", "Four"]);
    });

    it("saves the same order for a drag as for the keys, above or below the target (263:G15)", async () => {
        const byKeys = live();
        await open(byKeys);
        await key(fieldOf("a", 4), "ArrowUp");
        await key(fieldOf("a", 3), "ArrowUp");
        const byDrag = live();
        await open(byDrag);
        await dragRow(handleOf("a", 4), rowsOf("a")[1]!, BELOW);
        await dragRow(handleOf("a", 3), rowsOf("a")[1]!, ABOVE);
        expect(saved(byDrag)).toEqual(saved(byKeys));
        expect(saved(byDrag)).toEqual(["One", "Four", "Two", "Three"]);
        expect(bodies(byDrag).map((b) => b.change)).toEqual(["move", "move"]);
    });

    it("drops above the first row to the top and below the last row to the bottom (263:G15)", async () => {
        const gateway = live();
        await open(gateway);
        await dragRow(handleOf("a", 3), rowsOf("a")[0]!, ABOVE);
        expect(bodies(gateway)[0]).toMatchObject({ id: "o3", after: "top" });
        await dragRow(handleOf("a", 1), rowsOf("a")[3]!, BELOW);
        expect(bodies(gateway)[1]).toMatchObject({ id: "o3", after: "o4" });
        expect(saved(gateway)).toEqual(["One", "Two", "Four", "Three"]);
        expect(shown("a")).toEqual(saved(gateway));
    });

    it("sends nothing when a drop leaves the order as it was (263:G15)", async () => {
        const gateway = live();
        await open(gateway);
        await dragRow(handleOf("a", 2), rowsOf("a")[1]!, BELOW);
        await dragRow(handleOf("a", 2), rowsOf("a")[0]!, BELOW);
        await dragRow(handleOf("a", 2), rowsOf("a")[2]!, ABOVE);
        expect(objWrites(gateway)).toHaveLength(0);
    });

    it("property: a keyboard step and a drag to the same place produce the same order (263:G15)", () => {
        let seed = 12345;
        const next = (n: number): number => {
            seed = (seed * 1103515245 + 12345) & 0x7fffffff;
            return seed % n;
        };
        for (let run = 0; run < 300; run++) {
            const ids = Array.from({ length: next(7) + 2 }, (_, i) => `o${i}`);
            const from = next(ids.length);
            const id = ids[from]!;
            const to = next(ids.length);
            // The order the keys reach by stepping, and the order a drop reaches at the same place.
            let stepped = [...ids];
            for (let at = from; at !== to; at += to > from ? 1 : -1) {
                const swap = to > from ? at + 1 : at - 1;
                [stepped[at], stepped[swap]] = [stepped[swap]!, stepped[at]!];
            }
            const target = ids[to]!;
            const dropped = to === from ? ids : slotOf(ids, id, target, to > from ? "after" : "before");
            expect(dropped).toEqual(stepped);
            // Sending the place and applying it on the other side gives the same order again.
            expect(moveBelow(ids.map((x) => ({ id: x })), id, placeAfter(dropped, id)).map((r) => r.id)).toEqual(stepped);
        }
    });

    it("returns to the saved order on a failed move, says Not saved, and Try again sends it again (263:G17)", async () => {
        let fail = true;
        const gateway = live({ objective: (r) => (fail && (r.body as { change: string }).change === "move" ? ({ ok: false, kind: "network" } as GitHubResult) : undefined) });
        await open(gateway);
        await key(fieldOf("a", 3), "ArrowUp");
        expect(shown("a")).toEqual(["One", "Two", "Three", "Four"]);
        expect(card("a").textContent).toContain("Not saved");
        expect(saved(gateway)).toEqual(["One", "Two", "Three", "Four"]);
        expect(tryAgain("a")).toBeDefined();
        fail = false;
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(saved(gateway)).toEqual(["One", "Three", "Two", "Four"]);
        expect(shown("a")).toEqual(["One", "Three", "Two", "Four"]);
        expect(card("a").textContent).not.toContain("Not saved");
        // A failed drag returns the same way.
        fail = true;
        await dragRow(handleOf("a", 4), rowsOf("a")[0]!, ABOVE);
        expect(shown("a")).toEqual(["One", "Three", "Two", "Four"]);
        expect(card("a").textContent).toContain("Not saved");
    });

    it("holds later changes behind a failed move until Try again, then sends the move and the rest in order (263:G17, 263:G24)", async () => {
        let fail = true;
        const gateway = live({ objective: (r) => (fail && (r.body as { change: string }).change === "move" ? ({ ok: false, kind: "network" } as GitHubResult) : undefined) });
        await open(gateway);
        await key(fieldOf("a", 3), "ArrowUp");
        await key(fieldOf("a", 1), "ArrowDown");
        // The second move waits behind the failed one; nothing more is sent.
        expect(shown("a")).toEqual(["Two", "One", "Three", "Four"]);
        expect(objWrites(gateway)).toHaveLength(1);
        fail = false;
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(bodies(gateway).map((b) => `${b.change}:${b.id}:${b.after}`)).toEqual(["move:o3:o1", "move:o3:o1", "move:o1:o2"]);
        expect(saved(gateway)).toEqual(["Three", "Two", "One", "Four"]);
        expect(shown("a")).toEqual(saved(gateway));
        expect(card("a").textContent).not.toContain("Not saved");
    });

    it("shows the saved list after a move and keeps text typed but not saved (263:G25)", async () => {
        const gateway = live();
        await open(gateway);
        await act(async () => {
            const f = fieldOf("a", 1);
            f.focus();
            f.value = "One, half typed";
            f.dispatchEvent(new Event("input", { bubbles: true }));
        });
        // The key goes to another row without moving focus, so the typed text stays unsaved.
        await act(async () => {
            fieldOf("a", 3).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        expect(shown("a")).toEqual(["One, half typed", "Three", "Two", "Four"]);
        expect(saved(gateway)).toEqual(["One", "Three", "Two", "Four"]);
        expect(objWrites(gateway)).toHaveLength(1);
    });

    it("gives a person who is not a goal editor no handle, no draggable row and no key that moves (263:G2)", async () => {
        const gateway = live({ mayEdit: false });
        await open(gateway, "bob");
        expect(card("a").querySelectorAll(".rd-objective__handle, [draggable='true'], input, button")).toHaveLength(0);
        await key(rowsOf("a")[2]!, "ArrowUp");
        expect(objWrites(gateway)).toHaveLength(0);
        expect(card("a").textContent).not.toMatch(/Alt\+/);
    });

    it("gives a goal editor on last-seen data no way to move (263:G2, 263:G27)", async () => {
        const data = new Map<string, unknown>();
        const copies: SavedCopyStore = {
            build: "b1",
            get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
            put: async (k, v) => void data.set(k, structuredClone(v)),
            delete: async (k) => void data.delete(k),
            keys: async () => [...data.keys()],
            clear: async () => data.clear(),
        };
        const backing = live();
        let failSync = false;
        const gateway: GitHubGateway = { request: async (r) => (failSync && r.to === "backend" && r.path === SYNC_PATH ? { ok: false, kind: "network" } : backing.request(r)) };
        const visit = async (): Promise<void> => {
            unmount?.();
            root.innerHTML = "";
            clearGroomingCache();
            await act(async () => {
                unmount = await mountApp(root, { prefs, saved: copies, signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }), gateway, repo: createRepoStore(WIDGETS) });
            });
            await settle();
        };
        await visit();
        expect(handleOf("a", 1)).toBeDefined();
        failSync = true;
        await visit();
        expect(shown("a")[0]).toContain("One");
        expect(card("a").querySelectorAll(".rd-objective__handle, [draggable='true'], input")).toHaveLength(0);
    });

    it("never moves an issue by dragging an objective, and never changes objectives by dragging an issue or anything from outside the card (263:G16)", async () => {
        const gateway = live({ objectives: { a: FOUR, b: [obj("p1", "Other one"), obj("p2", "Other two")] } });
        await open(gateway);
        const before = gateway.requests.length;
        // An objective dragged within its card carries only the objective marker, never an issue's.
        const dt = await dragRow(handleOf("a", 4), rowsOf("a")[0]!, ABOVE);
        expect(dt.types).not.toContain("application/x-raiden-row");
        expect(gateway.backend.filter((r) => r.path === MOVE_PATH)).toHaveLength(0);
        expect(gateway.requests.slice(before).every((r) => r.to === "backend" && r.path === OBJECTIVE_PATH)).toBe(true);
        const afterOwn = saved(gateway);
        // An objective dropped on another card changes neither card.
        await dragRow(handleOf("a", 1), rowsOf("b")[1]!, BELOW);
        expect(saved(gateway)).toEqual(afterOwn);
        expect(saved(gateway, "b")).toEqual(["Other one", "Other two"]);
        // An issue row dragged over and dropped on an objective row changes no objective.
        const issueRow = $<HTMLElement>(".rd-sheet .rd-lb-row")!;
        const count = objWrites(gateway).length;
        const idt = new Transfer();
        await act(async () => {
            fire(issueRow, "dragstart", idt);
            fire(rowsOf("a")[1]!, "dragover", idt, { y: BELOW });
            fire(rowsOf("a")[1]!, "drop", idt, { y: BELOW });
            fire(issueRow, "dragend", idt);
        });
        await settle();
        // Text or a link from outside the page does the same.
        const outside = new Transfer({ "text/plain": "o1", "text/uri-list": "https://example.com" });
        await act(async () => {
            fire(rowsOf("a")[1]!, "dragover", outside, { y: BELOW });
            fire(rowsOf("a")[1]!, "drop", outside, { y: BELOW });
        });
        await settle();
        expect(objWrites(gateway)).toHaveLength(count);
        expect(saved(gateway)).toEqual(afterOwn);
    });
});
