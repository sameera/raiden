// @vitest-environment jsdom
// Epic #263, story #267: change an objective's rank by drag and by keyboard.
// Test names carry the record's guarantees as 263:G<n>.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { OBJECTIVE_PATH, applyMove, moveTarget } from "./objectives.ts";
import { OBJECTIVE_MARKER } from "./objectivecard.tsx";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";
import type { Objective } from "./groomingsync.ts";

void render;
const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string): Objective => ({ id, text });
const FOUR = [obj("1", "One"), obj("2", "Two"), obj("3", "Three"), obj("4", "Four")];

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

async function open(gateway: FakeGitHub): Promise<void> {
    unmount?.();
    root.innerHTML = "";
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
function live(o: Partial<FakeOptions> & { objectives?: Record<string, Objective[]>; mayEdit?: boolean } = {}): FakeGitHub {
    const { objectives, mayEdit, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, objectives, objectiveLimit: 5, mayEdit: mayEdit ?? true }, ...rest });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const card = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const rows = (id: string): HTMLElement[] => Array.from(card(id).querySelectorAll<HTMLElement>("li.rd-band__objective:not(.rd-band__objective--add)"));
const order = (id: string): string[] => rows(id).map((r) => r.querySelector<HTMLInputElement>("input")!.value);
const handle = (li: HTMLElement): HTMLElement => li.querySelector<HTMLElement>(".rd-band__handle")!;
const sent = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);

class Transfer {
    data: Map<string, string> = new Map();
    effectAllowed = "";
    dropEffect = "";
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
async function drag(from: Element, onto: Element, dt: Transfer = new Transfer()): Promise<Transfer> {
    const fire = (el: Element, type: string): void => {
        const event: Event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "dataTransfer", { value: dt });
        el.dispatchEvent(event);
    };
    await act(async () => {
        fire(from, "dragstart");
        fire(onto, "dragover");
        fire(onto, "drop");
        fire(from, "dragend");
    });
    await settle();
    return dt;
}
async function altKey(field: Element, key: "ArrowUp" | "ArrowDown", extra: KeyboardEventInit = {}): Promise<void> {
    await act(async () => {
        (field as HTMLElement).focus();
        field.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, bubbles: true, cancelable: true, ...extra }));
    });
    await settle();
}
const field = (id: string, n: number): HTMLInputElement => rows(id)[n]!.querySelector("input")!;

describe("moving an objective", () => {
    it("saves the new order when an objective is dragged below another, and a reload shows it (263:G15, 263:G12)", async () => {
        const gateway = live({ objectives: { a: FOUR } });
        await open(gateway);
        const dt = await drag(handle(rows("a")[0]!), rows("a")[2]!);
        expect(dt.types).toEqual([OBJECTIVE_MARKER]);
        expect(order("a")).toEqual(["Two", "Three", "One", "Four"]);
        expect(sent(gateway)).toHaveLength(1);
        expect(sent(gateway)[0]!.body).toMatchObject({ sprint: "a", change: "move", id: "1", after: "3" });
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two", "Three", "One", "Four"]);
        await open(gateway);
        expect(order("a")).toEqual(["Two", "Three", "One", "Four"]);
    });

    it("saves the new order when an objective is dragged above another, to the top as 'top' (263:G15)", async () => {
        const gateway = live({ objectives: { a: FOUR } });
        await open(gateway);
        await drag(handle(rows("a")[3]!), rows("a")[1]!);
        expect(sent(gateway)[0]!.body).toMatchObject({ change: "move", id: "4", after: "1" });
        expect(order("a")).toEqual(["One", "Four", "Two", "Three"]);
        await drag(handle(rows("a")[2]!), rows("a")[0]!);
        expect(sent(gateway)[1]!.body).toMatchObject({ change: "move", id: "2", after: "top" });
        expect(order("a")).toEqual(["Two", "One", "Four", "Three"]);
    });

    it("moves a focused objective with Alt+Up and Alt+Down exactly as a drag does, and says its rank (263:G15)", async () => {
        const viaKeys = live({ objectives: { a: FOUR } });
        await open(viaKeys);
        await altKey(field("a", 0), "ArrowDown");
        await altKey(field("a", 1), "ArrowDown");
        await altKey(field("a", 3), "ArrowUp");
        const viaDrag = live({ objectives: { a: FOUR } });
        await open(viaDrag);
        await drag(handle(rows("a")[0]!), rows("a")[1]!);
        await drag(handle(rows("a")[1]!), rows("a")[2]!);
        await drag(handle(rows("a")[3]!), rows("a")[2]!);
        expect(sent(viaKeys).map((r) => r.body)).toEqual(sent(viaDrag).map((r) => r.body));
        expect(viaKeys.objectives.a).toEqual(viaDrag.objectives.a);
        await open(viaKeys);
        await altKey(field("a", 1), "ArrowUp");
        expect(card("a").querySelector("[role=status]")?.textContent).toBe("Rank 1 of 4");
        expect(card("a").textContent).toContain("Alt+Up");
    });

    it("sends nothing for a move off either end or with Alt+Shift, and keeps focus on the moved row (263:G15)", async () => {
        const gateway = live({ objectives: { a: FOUR } });
        await open(gateway);
        await altKey(field("a", 0), "ArrowUp");
        await altKey(field("a", 3), "ArrowDown");
        await altKey(field("a", 1), "ArrowDown", { shiftKey: true });
        expect(sent(gateway)).toHaveLength(0);
        await altKey(field("a", 1), "ArrowDown");
        expect(document.activeElement).toBe(field("a", 2));
        expect(field("a", 2).value).toBe("Two");
    });

    it("returns to the saved order and shows Not saved with Try again when a move fails (263:G17)", async () => {
        let fail = true;
        const gateway = live({ objectives: { a: FOUR }, objective: () => (fail ? { ok: false, kind: "network" } : undefined) });
        await open(gateway);
        await drag(handle(rows("a")[0]!), rows("a")[2]!);
        expect(order("a")).toEqual(["One", "Two", "Three", "Four"]);
        expect(card("a").textContent).toContain("Not saved");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two", "Three", "Four"]);
        fail = false;
        await act(async () => void (Array.from(card("a").querySelectorAll("button")).find((b) => b.textContent === "Try again") as HTMLElement).click());
        await settle();
        expect(order("a")).toEqual(["Two", "Three", "One", "Four"]);
        expect(card("a").textContent).not.toContain("Not saved");
    });

    it("shows no handle, hint, draggable or key path to a person who is not a goal editor (263:G2)", async () => {
        const gateway = live({ objectives: { a: FOUR }, mayEdit: false });
        await open(gateway);
        expect(card("a").querySelectorAll("[draggable=true], .rd-band__handle, input, [role=status]")).toHaveLength(0);
        expect(card("a").textContent).not.toContain("Alt+");
        await act(async () => void card("a").querySelector("li")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true })));
        expect(sent(gateway)).toHaveLength(0);
    });

    it("never moves an issue by an objective drag, and never changes objectives by an issue drag or a foreign drag (263:G16)", async () => {
        const gateway = live({ objectives: { a: FOUR, b: [obj("x", "Other")] } });
        await open(gateway);
        const issueRow = $<HTMLElement>(".rd-lb-row, .rd-bl-row")!;
        // An objective dragged onto another card, onto an issue row and onto its own card's other rows.
        await drag(handle(rows("a")[0]!), rows("b")[0]!);
        await drag(handle(rows("a")[0]!), issueRow);
        expect(gateway.backend.filter((r) => r.path === MOVE_PATH)).toHaveLength(0);
        expect(sent(gateway)).toHaveLength(0);
        // An issue row dragged over the objectives, and a foreign payload.
        const issueDt = new Transfer();
        issueDt.setData(MOVE_MARKER, "issue-1");
        await drag(issueRow, rows("a")[2]!, issueDt);
        const foreign = new Transfer();
        foreign.setData("text/plain", "1");
        await drag(rows("b")[0]!, rows("a")[2]!, foreign);
        const mixed = new Transfer();
        mixed.setData(OBJECTIVE_MARKER, "1");
        mixed.setData("text/plain", "1");
        await drag(rows("b")[0]!, rows("a")[2]!, mixed);
        expect(sent(gateway)).toHaveLength(0);
        expect(order("a")).toEqual(["One", "Two", "Three", "Four"]);
        expect(gateway.objectives.b!.map((o) => o.text)).toEqual(["Other"]);
    });
});

// A small seeded generator, as blockstep.test.ts uses: the repository has no property-testing library.
function rng(seed: number): () => number {
    let a: number = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe("the rank a move names", () => {
    it("lands the objective at the chosen place, keeps the others in order, and is the same for drag and keys (263:G15)", () => {
        for (let seed = 1; seed <= 300; seed++) {
            const r = rng(seed);
            const size = 2 + Math.floor(r() * 7);
            const list = Array.from({ length: size }, (_, i) => obj(`i${i}`, `t${i}`));
            const from = Math.floor(r() * size);
            const to = Math.floor(r() * size);
            const after = moveTarget(list, list[from]!.id, to);
            const out = applyMove(list, list[from]!.id, after);
            expect(out.map((o) => o.id).sort()).toEqual(list.map((o) => o.id).sort());
            expect(out.findIndex((o) => o.id === list[from]!.id)).toBe(to);
            expect(out.filter((o) => o.id !== list[from]!.id)).toEqual(list.filter((o) => o.id !== list[from]!.id));
            if (to === from) {
                expect(out).toEqual(list);
            }
            // One step by keys is a move to the neighbouring place.
            if (from > 0) {
                expect(applyMove(list, list[from]!.id, moveTarget(list, list[from]!.id, from - 1)).findIndex((o) => o.id === list[from]!.id)).toBe(from - 1);
            }
        }
    });
});

void (null as unknown as GitHubResult);
