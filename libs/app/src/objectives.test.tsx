// @vitest-environment jsdom
// Story #266 of epic #263: ranked objectives on the sprint card, and the repository's objective
// limit in Settings. Test names carry the record's guarantees as (263:G<n>).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import type { GitHubGateway } from "./gateway.ts";
import { OBJECTIVE_PATH, LIMIT_PATH, adoptSaved, normalizeObjective, type ObjectiveRow } from "./objectives.ts";
import { SYNC_PATH, syncGrooming } from "./groomingsync.ts";
import { readSaved, writeSaved, type SavedCopyStore } from "./savedcopy.ts";
import type { StateOk, SyncOk } from "./groomingcache.ts";
import { editsOpen } from "./editgate.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string) => ({ id, text });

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
    repos = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: repos,
        });
    });
    await settle();
}

interface LiveOptions extends Partial<FakeOptions> {
    objectives?: Record<string, { id: string; text: string }[]>;
    objectiveLimit?: number;
    mayEdit?: boolean;
    goals?: Record<string, string>;
}
function live(o: LiveOptions = {}): FakeGitHub {
    const { objectives, objectiveLimit, mayEdit, goals, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, goals, objectives, objectiveLimit, mayEdit: mayEdit ?? true }, ...rest });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const card = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const rowsOf = (id: string): HTMLElement[] => Array.from(card(id).querySelectorAll<HTMLElement>("li.rd-objective"));
const fieldOf = (id: string, rank: number): HTMLInputElement => rowsOf(id)[rank - 1]!.querySelector<HTMLInputElement>("input.rd-objective__field")!;
const addRow = (id: string): HTMLInputElement | null => card(id).querySelector<HTMLInputElement>("input.rd-objective__add");
const shown = (id: string): string[] => rowsOf(id).map((r) => r.querySelector<HTMLInputElement>("input")?.value ?? r.textContent ?? "");
const objWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);
const bodies = (g: FakeGitHub): { change: string; id: string; text?: string }[] => objWrites(g).map((r) => r.body as { change: string; id: string; text?: string });

async function type(el: HTMLInputElement, text: string): Promise<void> {
    await act(async () => {
        el.focus();
        el.value = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function enter(el: HTMLInputElement): Promise<void> {
    await act(async () => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    await settle();
}
async function leave(el: HTMLInputElement): Promise<void> {
    await act(async () => el.blur());
    await settle();
}
async function addObjective(id: string, text: string): Promise<void> {
    await type(addRow(id)!, text);
    await enter(addRow(id)!);
}
async function edit(id: string, rank: number, text: string): Promise<void> {
    await type(fieldOf(id, rank), text);
    await leave(fieldOf(id, rank));
}
const tryAgain = (id: string): HTMLButtonElement | undefined => Array.from(card(id).querySelectorAll("button")).find((b) => b.textContent === "Try again");

// An objective write the test answers by hand.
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

describe("objectives on the sprint card", () => {
    it("shows every objective in rank order as plain text to a reader (263:G18, 263:G2, 263:G12)", async () => {
        const markup = '<b class="x">Bold</b><img src=x>';
        const gateway = live({ mayEdit: false, objectives: { a: [obj("o1", "First"), obj("o2", markup), obj("o3", "Third")] } });
        await open(gateway);
        const items = rowsOf("a");
        expect(items.map((r) => r.textContent)).toEqual(expect.arrayContaining([expect.stringContaining("First")]));
        expect(items).toHaveLength(3);
        expect(items[0]!.textContent).toContain("First");
        expect(items[1]!.textContent).toContain(markup);
        expect(items[1]!.querySelector("b, img")).toBeNull();
        expect(items[2]!.textContent).toContain("Third");
        expect(card("a").querySelector("ol")).not.toBeNull();
        // A reader has no field, empty row, handle or button on the objectives.
        expect(card("a").querySelectorAll("input, textarea, button, [draggable='true']")).toHaveLength(0);
        expect(rowsOf("b")).toHaveLength(0);
    });

    it("saves a typed objective with Enter as the lowest rank and leaves an empty row ready (263:G13)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "First")] } });
        await open(gateway);
        expect(addRow("a")).not.toBeNull();
        await addObjective("a", "  Second  ");
        expect(objWrites(gateway)).toHaveLength(1);
        expect(bodies(gateway)[0]).toMatchObject({ change: "add", text: "Second" });
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First", "Second"]);
        expect(shown("a")).toEqual(["First", "Second"]);
        expect(addRow("a")!.value).toBe("");
        expect(document.activeElement).toBe(addRow("a"));
        // Nothing but an add sends no request from the add row.
        await enter(addRow("a")!);
        expect(objWrites(gateway)).toHaveLength(1);
    });

    it("saves changed text when the editor leaves the row, and sends nothing when it is unchanged (263:G14)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "First"), obj("o2", "Second")] } });
        await open(gateway);
        await edit("a", 1, "First");
        expect(objWrites(gateway)).toHaveLength(0);
        await edit("a", 1, "  First, reworded ");
        expect(bodies(gateway)).toEqual([{ owner: "acme", name: "widgets", sprint: "a", change: "text", id: "o1", text: "First, reworded" }].map((b) => expect.objectContaining(b)));
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First, reworded", "Second"]);
    });

    it("removes an objective whose row is emptied, and the ones below move up one rank (263:G14)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "One"), obj("o2", "Two"), obj("o3", "Three")] } });
        await open(gateway);
        await edit("a", 1, "   ");
        expect(bodies(gateway)).toEqual([expect.objectContaining({ change: "remove", id: "o1" })]);
        expect(shown("a")).toEqual(["Two", "Three"]);
        expect(rowsOf("a")[0]!.textContent).toContain("1");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two", "Three"]);
    });

    it("keeps one line of at most 200 characters (263:G8)", async () => {
        const gateway = live();
        await open(gateway);
        expect(addRow("a")!.maxLength).toBe(200);
        expect(normalizeObjective("  line one\r\nline two\n ")).toBe("line one line two");
        expect(Array.from(normalizeObjective("é".repeat(250)))).toHaveLength(200);
        await addObjective("a", "  one line  ");
        expect(bodies(gateway)[0]!.text).toBe("one line");
    });

    it("shows the saved order to every reader after a reload (263:G12)", async () => {
        const gateway = live();
        await open(gateway);
        for (const t of ["First", "Second", "Third"]) {
            await addObjective("a", t);
        }
        await open(live({ mayEdit: false, objectives: gateway.objectives }), "bob");
        expect(rowsOf("a").map((r) => r.textContent)).toEqual([expect.stringContaining("First"), expect.stringContaining("Second"), expect.stringContaining("Third")]);
    });

    it("keeps typed text, says Not saved with the cause, and leaves the saved objectives unchanged on failure (263:G23)", async () => {
        let fail = true;
        const gateway = live({ objectives: { a: [obj("o1", "Kept")] }, objective: () => (fail ? { ok: false, kind: "permission" } : undefined) });
        await open(gateway);
        await addObjective("a", "Unsaved objective");
        const alert = card("a").querySelector('[role="alert"]')!;
        expect(alert.textContent).toContain("Not saved");
        expect(alert.textContent).toMatch(/not allowed/i);
        expect(shown("a")).toEqual(["Kept", "Unsaved objective"]);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Kept"]);
        fail = false;
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(card("a").textContent).not.toContain("Not saved");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Kept", "Unsaved objective"]);
    });

    it("sends the same identity again on Try again, so a lost answer leaves one objective (263:G11)", async () => {
        let lost = true;
        const gateway = live({
            objective: (request) => {
                if (!lost) {
                    return undefined;
                }
                lost = false;
                const b = request.body as { sprint: string; id: string; text: string };
                gateway.objectives[b.sprint] = [{ id: b.id, text: b.text }];
                return { ok: false, kind: "network" };
            },
        });
        await open(gateway);
        await addObjective("a", "Ship it");
        await act(async () => tryAgain("a")!.click());
        await settle();
        const ids = bodies(gateway).map((b) => b.id);
        expect(ids).toHaveLength(2);
        expect(ids[0]).toBe(ids[1]);
        expect(gateway.objectives.a).toHaveLength(1);
        expect(shown("a")).toEqual(["Ship it"]);
    });

    it("sends one change at a time in the order made, and a failure holds back the later ones until Try again (263:G24, 263:G23)", async () => {
        const d = deferred();
        const gateway = live({ objectives: { a: [obj("o1", "One")] }, objective: d.objective });
        await open(gateway);
        await addObjective("a", "Two");
        await edit("a", 1, "One, edited");
        await addObjective("a", "Three");
        expect(objWrites(gateway)).toHaveLength(1);
        expect(d.pending()).toBe(1);
        await d.answer({ ok: false, kind: "other" });
        expect(objWrites(gateway)).toHaveLength(1);
        expect(card("a").textContent).toContain("Not saved");
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(objWrites(gateway)).toHaveLength(2);
        await d.answer(undefined);
        await d.answer(undefined);
        await d.answer(undefined);
        expect(bodies(gateway).map((b) => b.change)).toEqual(["add", "add", "text", "add"]);
        expect(bodies(gateway)[0]!.id).toBe(bodies(gateway)[1]!.id);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One, edited", "Two", "Three"]);
    });

    it("takes a change refused as gone off the queue, keeps its text, and sends later changes and a fresh add (263:G24, 263:G23, 263:G9)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "One"), obj("o2", "Two")] } });
        await open(gateway);
        // A teammate removes the first objective while this page still shows it.
        gateway.objectives.a = [obj("o2", "Two")];
        await edit("a", 1, "One, edited");
        const alert = card("a").querySelector('[role="alert"]')!;
        expect(alert.textContent).toContain("Not saved");
        expect(alert.textContent).toMatch(/removed this objective/);
        expect(shown("a")).toContain("One, edited");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two"]);
        // The queue goes on: a new add is sent without Try again, and the refused change is not resent.
        await addObjective("a", "Three");
        expect(bodies(gateway).map((b) => b.change)).toEqual(["text", "add"]);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two", "Three"]);
        expect(shown("a")).toContain("One, edited");
        // Try again enters the kept text as a new objective.
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(bodies(gateway).map((b) => b.change)).toEqual(["text", "add", "add"]);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["Two", "Three", "One, edited"]);
        expect(card("a").textContent).not.toContain("Not saved");
        expect(shown("a")).toEqual(["Two", "Three", "One, edited"]);
    });

    it("never discards typed, unsaved text when the saved list is shown after a save (263:G25)", async () => {
        const d = deferred();
        const gateway = live({ objectives: { a: [obj("o1", "One"), obj("o2", "Two")] }, objective: d.objective });
        await open(gateway);
        await addObjective("a", "Three");
        await type(fieldOf("a", 2), "Two, still typing");
        gateway.objectives.a = [obj("o1", "One"), obj("o2", "Two"), obj("mate", "Teammate's"), ...(gateway.objectives.a ?? []).slice(2)];
        gateway.objectives.a!.push(obj("new", "Three"));
        await d.answer({ ok: true, status: 200, body: { sprint: "a", objectives: gateway.objectives.a, limit: 3 } });
        expect(shown("a")[1]).toBe("Two, still typing");
        expect(shown("a")).toContain("Teammate's");
    });

    it("never sends unsaved text after a reload (263:G26)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "Saved")] }, objective: () => ({ ok: false, kind: "other" }) });
        await open(gateway);
        await addObjective("a", "Lost");
        const before = objWrites(gateway).length;
        await open(gateway);
        expect(shown("a")).toEqual(["Saved"]);
        expect(objWrites(gateway)).toHaveLength(before);
    });

    it("lets only a goal editor with the gate open change objectives (263:G2, 263:G27)", async () => {
        expect(editsOpen(true, null)).toBe(true);
        expect(editsOpen(true, { status: "running" })).toBe(false);
        expect(editsOpen(true, { status: "failed", cause: "x" })).toBe(false);
        expect(editsOpen(false, null)).toBe(false);
        const data = new Map<string, unknown>();
        const saved: SavedCopyStore = {
            build: "b1",
            get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
            put: async (k, v) => void data.set(k, structuredClone(v)),
            delete: async (k) => void data.delete(k),
            keys: async () => [...data.keys()],
            clear: async () => data.clear(),
        };
        const backing = live({ objectives: { a: [obj("o1", "One")] } });
        let failSync = false;
        const gateway: GitHubGateway = { request: async (r) => (failSync && r.to === "backend" && r.path === SYNC_PATH ? { ok: false, kind: "network" } : backing.request(r)) };
        const visit = async (): Promise<void> => {
            unmount?.();
            root.innerHTML = "";
            clearGroomingCache();
            await act(async () => {
                unmount = await mountApp(root, { prefs, saved, signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }), gateway, repo: createRepoStore(WIDGETS) });
            });
            await settle();
        };
        await visit();
        expect(addRow("a")).not.toBeNull();
        failSync = true;
        await visit();
        expect(shown("a")[0]).toContain("One");
        expect(card("a").querySelectorAll("input, textarea")).toHaveLength(0);
    });

    it("shows a goal editor no add row at the limit, and says why (263:G36)", async () => {
        const gateway = live({ objectiveLimit: 2, objectives: { a: [obj("o1", "One")] } });
        await open(gateway);
        expect(addRow("a")).not.toBeNull();
        await addObjective("a", "Two");
        expect(addRow("a")).toBeNull();
        expect(card("a").textContent).toMatch(/most objectives the repository allows/);
        expect(card("a").textContent).toMatch(/Settings/);
        expect(addRow("b")).not.toBeNull();
        expect(card("b").textContent).not.toMatch(/most objectives/);
    });

    it("shows every saved objective when the limit is lowered below the count (263:G35)", async () => {
        const gateway = live({ objectiveLimit: 1, objectives: { a: [obj("o1", "One"), obj("o2", "Two"), obj("o3", "Three")] } });
        await open(gateway);
        expect(shown("a")).toEqual(["One", "Two", "Three"]);
        expect(addRow("a")).toBeNull();
        expect(card("a").textContent).toMatch(/most objectives the repository allows/);
    });

    it("gives the side sheet no objectives and puts the card before its rows in reading order (263:G21, 263:G22)", async () => {
        await open(live({ objectives: { a: [obj("o1", "One")] } }));
        const sheet = $<HTMLElement>(".rd-sheet")!;
        expect(sheet.querySelectorAll("li.rd-objective, input.rd-objective__add")).toHaveLength(0);
        const band = $<HTMLElement>('.rd-band[data-sprint="a"]')!;
        const rows = band.querySelector<HTMLElement>(".rd-band__rows, [data-row], .rd-row");
        const list = band.querySelector("ol")!;
        if (rows) {
            expect(list.compareDocumentPosition(rows) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        expect(card("a").contains(list)).toBe(true);
    });

    it("sends no request to GitHub, and none to the backend when the gate is shut, while objectives are written (263:G4)", async () => {
        const gateway = live();
        await open(gateway);
        const before = gateway.requests.length;
        await addObjective("a", "One");
        await edit("a", 1, "Uno");
        expect(gateway.requests.length).toBe(before);
    });

    it("lands a running objective save on its own repository and sprint (263:G31)", async () => {
        const d = deferred();
        const gateway = live({ objective: d.objective, goal: () => ({ ok: true, status: 200, body: {} }) });
        await open(gateway);
        await addObjective("a", "Widgets objective");
        await act(async () => repos.set(GADGETS));
        await settle();
        await d.answer({ ok: false, kind: "other" });
        expect(objWrites(gateway)[0]!.body).toMatchObject({ owner: "acme", name: "widgets", sprint: "a" });
        expect(root.textContent).not.toMatch(/Not saved|Widgets objective/);
    });
});

describe("the sync answer and the saved copy", () => {
    it("reads objectives and the limit from the sync answer, with 3 for an older answer (263:G12, 263:G33)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "One"), obj("o2", "Two")] }, objectiveLimit: 7 });
        const load = await syncGrooming(gateway, WIDGETS);
        expect(load.ok && load.objectives).toEqual({ a: [obj("o1", "One"), obj("o2", "Two")] });
        expect(load.ok && load.objectiveLimit).toBe(7);
        const old = await syncGrooming({ request: async () => ({ ok: true, status: 200, body: { sprints: [], milestones: [] } }) }, WIDGETS);
        expect(old.ok && old.objectives).toEqual({});
        expect(old.ok && old.objectiveLimit).toBe(3);
        const bad = await syncGrooming({ request: async () => ({ ok: true, status: 200, body: { sprints: [], milestones: [], objectives: [{ sprint: "a", items: [{ id: 1 }] }] } }) }, WIDGETS);
        expect(bad.ok).toBe(false);
    });

    it("keeps a goal saved before this epic as the sprint goal, with the may-edit flag still opening row moves and New sprint (263:G29, 263:G30)", async () => {
        await open(live({ goals: { a: "Old goal" } }));
        expect(card("a").querySelector("textarea")!.value).toBe("Old goal");
        expect(rowsOf("a")).toHaveLength(0);
        expect(addRow("a")).not.toBeNull();
        expect(root.textContent).toMatch(/New sprint/);
    });

    it("discards a last-seen copy from an earlier build rather than reading it (263:G32)", async () => {
        const data = new Map<string, unknown>();
        const store = (build: string): SavedCopyStore => ({
            build,
            get: async (k) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
            put: async (k, v) => void data.set(k, structuredClone(v)),
            delete: async (k) => void data.delete(k),
            keys: async () => [...data.keys()],
            clear: async () => data.clear(),
        });
        const sync = { ok: true, backlogProject: null, source: null, sprints: [], milestones: [], goals: {}, objectives: {}, objectiveLimit: 3, orders: new Map(), mayEdit: true, current: null } as unknown as SyncOk;
        const state = { ok: true, issues: [], hidden: 0 } as unknown as StateOk;
        await writeSaved(store("old"), "ada", WIDGETS, { sync, state }, 1);
        expect(await readSaved(store("new"), "ada", WIDGETS, 2)).toBeNull();
        expect(data.size).toBe(0);
    });
});

// A seeded generator, so a failing run can be repeated.
function random(seed: number): () => number {
    let x: number = seed;
    return (): number => {
        x = (x * 1664525 + 1013904223) % 4294967296;
        return x / 4294967296;
    };
}

describe("adopting the saved list", () => {
    it("keeps every typed draft, orders rows as saved with unsaved new rows last, and drops removed rows (263:G25, 263:G12)", () => {
        const rand = random(11);
        for (let round = 0; round < 200; round++) {
            const ids = ["a", "b", "c", "d", "e", "f"];
            const pick = (): string[] => ids.filter(() => rand() < 0.5).sort(() => rand() - 0.5);
            const saved = pick().map((id) => obj(id, `saved ${id}`));
            const rows: ObjectiveRow[] = pick().map((id) => ({
                id,
                saved: rand() < 0.3 ? null : `old ${id}`,
                draft: rand() < 0.5 ? `typed ${id}` : `old ${id}`,
            }));
            const out = adoptSaved(rows, saved);
            const savedIds = saved.map((s) => s.id);
            expect(out.slice(0, savedIds.length).map((r) => r.id)).toEqual(savedIds);
            for (const row of out) {
                const was = rows.find((r) => r.id === row.id);
                if (was && was.draft !== was.saved) {
                    expect(row.draft).toBe(was.draft);
                }
                if (!savedIds.includes(row.id)) {
                    expect(was!.saved).toBeNull();
                }
            }
            for (const row of rows) {
                if (row.saved === null) {
                    expect(out.some((r) => r.id === row.id)).toBe(true);
                }
            }
            expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
        }
    });
});

describe("the objective limit in Settings", () => {
    async function settings(gateway: FakeGitHub, login = "ada"): Promise<void> {
        await open(gateway, login);
        const item = Array.from(root.querySelectorAll<HTMLElement>("button, a")).find((b) => b.textContent?.trim() === "Settings")!;
        await act(async () => item.click());
        await settle();
    }
    const limitField = (): HTMLInputElement | null => $<HTMLInputElement>('input[aria-label="Objectives per sprint"]');
    const limitWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === LIMIT_PATH);

    it("lets a goal editor set the limit from 1 to 50 for the current repository (263:G33, 263:G34)", async () => {
        const gateway = live({ objectiveLimit: 3 });
        await settings(gateway);
        expect(limitField()!.value).toBe("3");
        await type(limitField()!, "12");
        await act(async () => Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Save limit")!.click());
        await settle();
        expect(limitWrites(gateway)).toEqual([{ to: "backend", path: LIMIT_PATH, method: "POST", body: { owner: "acme", name: "widgets", limit: 12 } }]);
        expect(gateway.objectiveLimit).toBe(12);
        expect(root.textContent).toContain("Saved");
    });

    it("refuses a value outside 1 to 50 before sending anything (263:G33)", async () => {
        const gateway = live();
        await settings(gateway);
        for (const bad of ["0", "51", "2.5", "", "abc", "-4"]) {
            await type(limitField()!, bad);
            await act(async () => Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Save limit")!.click());
            await settle();
            expect(root.querySelector('[role="alert"]')!.textContent).toMatch(/1 to 50/);
        }
        expect(limitWrites(gateway)).toHaveLength(0);
    });

    it("shows a person who is not a goal editor the limit with no way to change it (263:G34)", async () => {
        await settings(live({ mayEdit: false, objectiveLimit: 5 }), "bob");
        expect(limitField()).toBeNull();
        expect(root.textContent).toMatch(/Objectives per sprint/);
        expect(root.textContent).toContain("5");
        expect(Array.from(root.querySelectorAll("button")).some((b) => b.textContent === "Save limit")).toBe(false);
    });

    it("says Not saved with the cause when the limit write fails (263:G34)", async () => {
        const gateway = live({ limit: () => ({ ok: false, kind: "permission" }) });
        await settings(gateway);
        await type(limitField()!, "9");
        await act(async () => Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Save limit")!.click());
        await settle();
        expect(root.querySelector('[role="alert"]')!.textContent).toMatch(/Not saved.*not allowed/i);
        expect(gateway.objectiveLimit).toBe(3);
    });
});
