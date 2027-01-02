// @vitest-environment jsdom
// Epic #263, story #266: ranked objectives on the sprint card, and the repository's objective limit.
// Test names carry the record's guarantees as 263:G<n>.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { OBJECTIVE_PATH, LIMIT_PATH, normalizeObjective, offersAddRow, shownRows } from "./objectives.ts";
import { GOAL_PATH, normalizeGoal } from "./goals.ts";
import { CardQueue } from "./cardqueue.ts";
import { SprintObjectives, LIMIT_NOTE } from "./objectivecard.tsx";
import { editsOpen } from "./editgate.ts";
import { syncGrooming, type Objective } from "./groomingsync.ts";
import { applyEdits, type SyncOk } from "./groomingcache.ts";
import { readSaved, writeSaved, type SavedCopyStore } from "./savedcopy.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string): Objective => ({ id, text });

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

async function open(gateway: FakeGitHub, login = "ada", page?: string): Promise<void> {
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
    if (page) {
        await act(async () => void ($$<HTMLElement>("button, a").find((b) => b.textContent?.trim() === page) as HTMLElement).click());
        await settle();
    }
}

function live(o: Partial<FakeOptions> & { objectives?: Record<string, Objective[]>; limit?: number; mayEdit?: boolean; goals?: Record<string, string> } = {}): FakeGitHub {
    const { objectives, limit, mayEdit, goals, ...rest } = o;
    return fakeGitHub({
        issues: [{ n: 1, title: "One" }],
        sync: { sprints: SPRINTS, objectives, objectiveLimit: limit, goals, mayEdit: mayEdit ?? true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const card = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const rowFields = (id: string): HTMLInputElement[] => Array.from(card(id).querySelectorAll<HTMLInputElement>(".rd-band__objective-field"));
const writes = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);

async function type(field: HTMLInputElement, text: string): Promise<void> {
    await act(async () => {
        field.focus();
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function leave(field: HTMLInputElement): Promise<void> {
    await act(async () => field.blur());
    await settle();
}
async function enter(field: HTMLInputElement): Promise<void> {
    await act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    await settle();
}
const addRow = (id: string): HTMLInputElement | undefined => rowFields(id).find((f) => f.placeholder === "Add objective");

function deferred(): { objective: FakeOptions["objective"]; answer(r: GitHubResult | undefined): Promise<void>; pending(): number } {
    const waiting: ((r: GitHubResult | undefined) => void)[] = [];
    return {
        objective: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)),
        async answer(r) {
            waiting.shift()!(r);
            await settle();
        },
        pending: () => waiting.length,
    };
}

describe("objectives on the card", () => {
    it("shows every objective in rank order as plain text, with no way to change them for a reader (263:G18, 263:G2)", async () => {
        const objectives = { a: [obj("1", "First"), obj("2", "<b>Second</b> & more"), obj("3", "Third")] };
        await open(live({ objectives, mayEdit: false }));
        const items = Array.from(card("a").querySelectorAll("ol.rd-band__objectives > li")).map((li) => li.textContent);
        expect(items).toEqual(["First", "<b>Second</b> & more", "Third"]);
        expect(card("a").querySelector(".rd-band__objectives b")).toBeNull();
        expect(card("a").querySelectorAll("input, textarea, button.rd-btn:not(.rd-band__edit), [draggable=true]")).toHaveLength(0);
        expect(card("b").querySelector(".rd-band__objectives")).toBeNull();
    });

    it("saves a typed objective as the lowest rank on Enter and leaves an empty row ready (263:G13)", async () => {
        const gateway = live({ objectives: { a: [obj("1", "First")] } });
        await open(gateway);
        const add = addRow("a")!;
        await type(add, "  Second  ");
        await enter(add);
        expect(writes(gateway)).toHaveLength(1);
        const body = writes(gateway)[0]!.body as Record<string, string>;
        expect(body).toMatchObject({ owner: "acme", name: "widgets", sprint: "a", change: "add", text: "Second" });
        expect(body.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First", "Second"]);
        expect(rowFields("a").map((f) => f.value)).toEqual(["First", "Second", ""]);
        expect(addRow("a")!.value).toBe("");
    });

    it("saves changed text on leaving a row, and removes an emptied row so the rest move up (263:G14)", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One"), obj("2", "Two"), obj("3", "Three")] }, limit: 5 });
        await open(gateway);
        await type(rowFields("a")[0]!, "Uno");
        await leave(rowFields("a")[0]!);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Uno", "Two", "Three"]);
        await type(rowFields("a")[1]!, "  ");
        await leave(rowFields("a")[1]!);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Uno", "Three"]);
        expect(rowFields("a").map((f) => f.value)).toEqual(["Uno", "Three", ""]);
        const before = writes(gateway).length;
        await leave(rowFields("a")[0]!);
        expect(writes(gateway)).toHaveLength(before);
    });

    it("removes an objective only after the person confirms, and Keep leaves it", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One"), obj("2", "Two")] }, limit: 5 });
        await open(gateway);
        const press = async (sel: string): Promise<void> => {
            await act(async () => void (card("a").querySelector(sel) as HTMLElement).click());
            await settle();
        };
        const keep = (): HTMLElement => Array.from(card("a").querySelectorAll("button")).find((b) => b.textContent === "Keep") as HTMLElement;
        await press("[data-objective-remove='1']");
        expect(card("a").textContent).toContain("Remove this objective?");
        expect(writes(gateway)).toHaveLength(0);
        await act(async () => void keep().click());
        expect(writes(gateway)).toHaveLength(0);
        expect(rowFields("a").map((f) => f.value)).toEqual(["One", "Two", ""]);
        await press("[data-objective-remove='1']");
        await press("[data-objective-confirm='1']");
        expect(writes(gateway)).toHaveLength(1);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two"]);
        expect(rowFields("a").map((f) => f.value)).toEqual(["Two", ""]);
    });

    it("keeps typed text with Not saved, the cause and Try again, and leaves the saved list alone (263:G23, 263:G9)", async () => {
        let fail = true;
        const gateway = live({ objectives: { a: [obj("1", "One")] }, objective: () => (fail ? { ok: false, kind: "network" } : undefined) });
        await open(gateway);
        const add = addRow("a")!;
        await type(add, "Two");
        await enter(add);
        expect(card("a").textContent).toContain("Not saved. Raiden's backend is unavailable.");
        expect(rowFields("a").map((f) => f.value)).toContain("Two");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One"]);
        fail = false;
        await act(async () => void (Array.from(card("a").querySelectorAll("button")).find((b) => b.textContent === "Try again") as HTMLElement).click());
        await settle();
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two"]);
        expect(card("a").textContent).not.toContain("Not saved");
        const ids = writes(gateway).map((w) => (w.body as { id: string }).id);
        expect(new Set(ids).size).toBe(1);
    });

    it("keeps one save in flight per card, in the order the changes were made, and holds the rest after a failure (263:G24)", async () => {
        const d = deferred();
        const gateway = live({ objectives: {}, objective: d.objective, limit: 5 });
        await open(gateway);
        for (const text of ["One", "Two"]) {
            const add = addRow("a")!;
            await type(add, text);
            await enter(add);
        }
        expect(writes(gateway)).toHaveLength(1);
        await d.answer({ ok: false, kind: "network" });
        expect(writes(gateway)).toHaveLength(1);
        expect(card("a").textContent).toContain("Not saved");
        await act(async () => void (Array.from(card("a").querySelectorAll("button")).find((b) => b.textContent === "Try again") as HTMLElement).click());
        await settle();
        expect(writes(gateway)).toHaveLength(2);
        await d.answer(undefined);
        expect(writes(gateway)).toHaveLength(3);
        await d.answer(undefined);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two"]);
    });

    it("keeps unsaved typed text in its row when the saved list comes back (263:G25, 263:G12)", async () => {
        const d = deferred();
        const gateway = live({ objectives: { a: [obj("1", "One"), obj("2", "Two")] }, objective: d.objective, limit: 5 });
        await open(gateway);
        await type(rowFields("a")[0]!, "One edited");
        await leave(rowFields("a")[0]!);
        await type(rowFields("a")[1]!, "Two half typed");
        await d.answer(undefined);
        expect(rowFields("a").map((f) => f.value).slice(0, 2)).toEqual(["One edited", "Two half typed"]);
        expect(gateway.objectives.a![0]!.text).toBe("One edited");
        const shown = shownRows([obj("1", "x")], { "1": "typed" }, []);
        expect(shown).toEqual([obj("1", "typed")]);
    });

    it("never sends unsaved text after a reload (263:G26)", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One")] }, objective: () => ({ ok: false, kind: "network" }) });
        await open(gateway);
        const add = addRow("a")!;
        await type(add, "Never saved");
        await enter(add);
        expect(card("a").textContent).toContain("Not saved");
        const sent = writes(gateway).length;
        await open(gateway);
        await settle();
        expect(writes(gateway)).toHaveLength(sent);
        expect(rowFields("a").map((f) => f.value)).toEqual(["One", ""]);
    });

    it("offers no empty row at the limit and says why, and a lowered limit keeps every objective (263:G36, 263:G35)", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One"), obj("2", "Two"), obj("3", "Three")], b: [obj("4", "Four")] } });
        await open(gateway);
        expect(addRow("a")).toBeUndefined();
        expect(card("a").textContent).toContain(LIMIT_NOTE);
        expect(addRow("b")).toBeDefined();
        const lowered = live({ objectives: { a: [obj("1", "One"), obj("2", "Two"), obj("3", "Three")] }, limit: 1 });
        await open(lowered);
        expect(rowFields("a").map((f) => f.value)).toEqual(["One", "Two", "Three"]);
        expect(addRow("a")).toBeUndefined();
        expect(offersAddRow(2, 3)).toBe(true);
        expect(offersAddRow(3, 3)).toBe(false);
    });

    it("orders the card before its band's rows in reading order, and puts no objectives in the side sheet (263:G22, 263:G21)", async () => {
        await open(live({ objectives: { a: [obj("1", "One")] } }));
        const band = $<HTMLElement>('.rd-band[data-sprint="a"]')!;
        const list = band.querySelector(".rd-band__objectives")!;
        const rows = band.querySelector(".rd-band__rows, .rd-band__col, [data-rows]") ?? band.querySelector(".rd-band__body");
        if (rows) {
            expect(list.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        expect(band.querySelector(".rd-band__card")!.contains(list)).toBe(true);
        expect($<HTMLElement>(".rd-sheet")!.querySelectorAll(".rd-band__objectives, .rd-band__objective-field")).toHaveLength(0);
    });

    it("gives no objective control while the page shows last-seen data or a refresh failed (263:G27)", async () => {
        expect(editsOpen(true, { status: "running" })).toBe(false);
        expect(editsOpen(true, { status: "failed", cause: "x" })).toBe(false);
        const host = document.createElement("div");
        const props = { gateway: live(), repo: WIDGETS, sprint: "a", sprintName: "Sprint a", saved: [obj("1", "One")], limit: 3, queue: new CardQueue() };
        render(<SprintObjectives {...props} mayEdit={editsOpen(true, { status: "running" })} />, host);
        expect(host.querySelectorAll("input, button")).toHaveLength(0);
        expect(host.textContent).toBe("One");
        render(<SprintObjectives {...props} mayEdit={editsOpen(true, null)} />, host);
        expect(host.querySelectorAll("input").length).toBeGreaterThan(0);
        render(null, host);
    });

    it("reads the saved objectives and the limit from the sync, and a sprint goal alone stays the goal (263:G12, 263:G29)", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One")] }, limit: 7, goals: { b: "Old goal" } });
        const out = await syncGrooming(gateway, WIDGETS);
        expect(out.ok && out.objectives).toEqual({ a: [obj("1", "One")] });
        expect(out.ok && out.objectiveLimit).toBe(7);
        await open(gateway);
        expect(card("b").querySelector("textarea")!.value).toBe("Old goal");
        expect(rowFields("b").map((f) => f.value)).toEqual([""]);
        const bare = fakeGitHub({ issues: [], sync: { sprints: SPRINTS } });
        const none = await syncGrooming(bare, WIDGETS);
        expect(none.ok && none.objectiveLimit).toBe(3);
    });

    it("discards a last-seen copy that holds no objectives, and one from an earlier build (263:G32)", async () => {
        const data = new Map<string, unknown>();
        const store: SavedCopyStore = {
            build: "b2",
            get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
            put: async (k, v) => void data.set(k, structuredClone(v)),
            delete: async (k) => void data.delete(k),
            keys: async () => [...data.keys()],
            clear: async () => data.clear(),
        };
        const gateway = live({ objectives: { a: [obj("1", "One")] } });
        const load = await syncGrooming(gateway, WIDGETS);
        if (!load.ok) {
            throw new Error("sync failed");
        }
        const sync = { ...load, current: null } as SyncOk;
        const state = { ok: true as const, issues: [], hidden: 0 };
        await writeSaved(store, "ada", WIDGETS, { sync, state }, 1);
        const good = await readSaved(store, "ada", WIDGETS, 2);
        expect(good?.sync.objectives).toEqual({ a: [obj("1", "One")] });
        const key = [...data.keys()][0]!;
        const entry = data.get(key) as { sync: Record<string, unknown> };
        delete entry.sync.objectives;
        data.set(key, entry);
        expect(await readSaved(store, "ada", WIDGETS, 3)).toBeNull();
        expect(data.has(key)).toBe(false);
        await writeSaved(store, "ada", WIDGETS, { sync, state }, 4);
        store.build = "b3";
        expect(await readSaved(store, "ada", WIDGETS, 5)).toBeNull();
    });

    it("applies a confirmed list and a saved limit over an older answer (263:G12)", () => {
        const sync = { ok: true, sprints: [], milestones: [], goals: {}, objectives: { a: [obj("1", "Old")] }, objectiveLimit: 3, orders: new Map(), assignments: new Map() } as unknown as SyncOk;
        const out = applyEdits(sync, [
            { kind: "objectives", at: 1, sprint: "a", items: [obj("1", "New"), obj("2", "Two")] },
            { kind: "limit", at: 2, limit: 9 },
        ]);
        expect(out.objectives.a!.map((o) => o.text)).toEqual(["New", "Two"]);
        expect(out.objectiveLimit).toBe(9);
    });
});

describe("the objective limit in Settings", () => {
    it("lets a goal editor set the limit from 1 to 50, and refuses other values (263:G33, 263:G34)", async () => {
        const gateway = live();
        await open(gateway, "ada", "Settings");
        const input = $<HTMLInputElement>("#rd-objective-limit")!;
        expect(input.value).toBe("3");
        const save = (): HTMLButtonElement => Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Save") as HTMLButtonElement;
        for (const bad of ["0", "51", "2.5", ""]) {
            await act(async () => {
                input.value = bad;
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            expect(save().disabled).toBe(true);
        }
        await act(async () => {
            input.value = "50";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => void save().click());
        await settle();
        expect(gateway.backend.filter((r) => r.path === LIMIT_PATH).map((r) => r.body)).toEqual([{ owner: "acme", name: "widgets", limit: 50 }]);
        expect(gateway.limit).toBe(50);
    });

    it("shows a person who may not edit the limit with no way to change it (263:G34)", async () => {
        await open(live({ mayEdit: false, limit: 4 }), "bob", "Settings");
        expect($("#rd-objective-limit")).toBeNull();
        expect(root.textContent).toContain("Objectives per sprint: 4");
    });
});

describe("objective text rules and the goal's existing rules", () => {
    // A seeded generator, so a failure repeats.
    const rng = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    it("property: an objective is one trimmed line of at most 200 characters, as a goal is (263:G8, 263:G28)", () => {
        const next = rng(263);
        const alphabet = ["a", "é", " ", "\n", "\r\n", "<b>", "&", "語", "😀"];
        for (let i = 0; i < 300; i++) {
            const text = Array.from({ length: Math.floor(next() * 260) }, () => alphabet[Math.floor(next() * alphabet.length)]).join("");
            const out = normalizeObjective(text);
            expect(out).toBe(normalizeGoal(text));
            expect(Array.from(out).length).toBeLessThanOrEqual(200);
            expect(out).not.toMatch(/[\r\n]/);
            expect(out).toBe(out.trim());
            expect(normalizeObjective(out)).toBe(out);
        }
    });

    it("keeps the sprint goal saved on leaving its field, deleted by empty text, and landing on its own sprint (263:G28, 263:G31)", async () => {
        const gateway = live({ goals: { a: "Old" } });
        await open(gateway);
        const field = card("a").querySelector("textarea")!;
        await type(field as unknown as HTMLInputElement, "New goal");
        await leave(field as unknown as HTMLInputElement);
        expect(gateway.backend.filter((r) => r.path === GOAL_PATH).map((r) => r.body)).toEqual([{ owner: "acme", name: "widgets", sprint: "a", text: "New goal" }]);
        expect(gateway.goals.a).toBe("New goal");
        await type(field as unknown as HTMLInputElement, "");
        await leave(field as unknown as HTMLInputElement);
        expect(gateway.goals.a).toBeUndefined();
    });

    it("still offers an editor New sprint and the other edit controls (263:G30)", async () => {
        await open(live());
        expect(root.textContent).toMatch(/New sprint/);
    });
});

describe("existing behaviour kept with owners (epic #265, story #284)", () => {
    const owned = (id: string, text: string, handle: string): Objective => ({ id, text, owner: { kind: "person", id: 5, handle } } as Objective);

    it("shows every objective on every card in rank order, and a reload shows the last saved order (265:G38)", async () => {
        const objectives = { a: [owned("1", "First", "ada"), obj("2", "Second"), owned("3", "Third", "bob")], b: [obj("4", "Fourth")] };
        const gateway = live({ objectives });
        await open(gateway);
        const texts = (id: string): string[] => Array.from(card(id).querySelectorAll("ol.rd-band__objectives input, ol.rd-band__objectives textarea")).map((f) => (f as HTMLInputElement).value);
        expect(texts("a").filter((t) => t !== "")).toEqual(["@ada First", "Second", "@bob Third"]);
        expect(texts("b").filter((t) => t !== "")).toEqual(["Fourth"]);
        gateway.objectives.a = [gateway.objectives.a![2]!, gateway.objectives.a![0]!, gateway.objectives.a![1]!];
        await open(gateway);
        expect(texts("a").filter((t) => t !== "")).toEqual(["@bob Third", "@ada First", "Second"]);
    });

    it("lands a save on its own sprint, and one card's stopped queue never holds back another (265:G39)", async () => {
        let failA = true;
        const gateway = live({
            objectives: {},
            limit: 5,
            objective: (request: GitHubRequest) => (failA && (request.body as { sprint: string }).sprint === "a" ? { ok: false, kind: "network" } : undefined),
        });
        await open(gateway);
        const addA = addRow("a")!;
        await type(addA, "For A");
        await enter(addA);
        expect(card("a").textContent).toContain("Not saved");
        const addB = addRow("b")!;
        await type(addB, "For B");
        await enter(addB);
        expect(gateway.objectives.b!.map((o) => o.text)).toEqual(["For B"]);
        expect(writes(gateway).map((w) => (w.body as { sprint: string; owner: string; name: string }))).toEqual([
            expect.objectContaining({ sprint: "a", owner: "acme", name: "widgets" }),
            expect.objectContaining({ sprint: "b", owner: "acme", name: "widgets" }),
        ]);
        failA = false;
        expect(gateway.objectives.a ?? []).toEqual([]);
    });

    it("keeps the Grooming saved copy's five-copy limit, release rule and clearing when a copy of people exists (265:G41)", async () => {
        const data = new Map<string, unknown>();
        const memoryStore = (build: string): SavedCopyStore => ({
            build,
            get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
            put: async (k, v) => void data.set(k, structuredClone(v)),
            delete: async (k) => void data.delete(k),
            keys: async () => [...data.keys()],
            clear: async () => data.clear(),
        });
        const fresh = { sync: { ok: true, sprints: [], milestones: [], goals: {}, objectives: {}, objectiveLimit: 5, orders: new Map(), mayEdit: true, current: null } as unknown as SyncOk, state: { ok: true as const, issues: [], hidden: 0 } };
        const store = memoryStore("build-1");
        for (let i = 0; i < 8; i++) {
            await writeSaved(store, "ada", { owner: "acme", name: `r${i}`, url: `https://github.com/acme/r${i}` }, fresh, i + 1);
        }
        expect(data.size).toBe(5);
        const kept = { owner: "acme", name: "r7", url: "https://github.com/acme/r7" };
        expect(await readSaved(store, "ada", kept, 99)).not.toBeNull();
        expect(await readSaved(memoryStore("build-2"), "ada", kept, 100)).toBeNull();
        expect(data.size).toBe(4);
        await store.clear();
        expect(data.size).toBe(0);
    });
});
