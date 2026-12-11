// @vitest-environment jsdom
// Story #268 of epic #263: the sprint goal above the objectives, on the card's one write queue.
// Test names carry the record's guarantees as (263:G<n>).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import type { GitHubGateway } from "./gateway.ts";
import { OBJECTIVE_PATH } from "./objectives.ts";
import { GOAL_PATH } from "./goals.ts";
import { CardQueue } from "./cardqueue.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string) => ({ id, text });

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

async function open(gateway: GitHubGateway): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    clearGroomingCache();
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

interface LiveOptions extends Partial<FakeOptions> {
    objectives?: Record<string, { id: string; text: string }[]>;
    mayEdit?: boolean;
    goals?: Record<string, string>;
}
function live(o: LiveOptions = {}): FakeGitHub {
    const { objectives, mayEdit, goals, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, goals, objectives, mayEdit: mayEdit ?? true }, ...rest });
}

const card = (id: string): HTMLElement => root.querySelector<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const goalField = (id: string): HTMLTextAreaElement | null => card(id).querySelector<HTMLTextAreaElement>("textarea");
const goalLine = (id: string): HTMLElement | null => card(id).querySelector<HTMLElement>("p.rd-band__goal");
const addRow = (id: string): HTMLInputElement => card(id).querySelector<HTMLInputElement>("input.rd-objective__add")!;
const rowField = (id: string, rank: number): HTMLInputElement => card(id).querySelectorAll<HTMLInputElement>("input.rd-objective__field")[rank - 1]!;
const order = (id: string): string[] => Array.from(card(id).querySelectorAll<HTMLInputElement>("input.rd-objective__field")).map((i) => i.value);
const writes = (g: FakeGitHub, path: string): GitHubRequest[] => g.backend.filter((r) => r.path === path);
const tryAgain = (id: string): HTMLButtonElement | undefined => Array.from(card(id).querySelectorAll("button")).find((b) => b.textContent === "Try again");

async function type(el: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
    await act(async () => {
        el.focus();
        el.value = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function leave(el: HTMLElement): Promise<void> {
    await act(async () => el.blur());
    await settle();
}
async function writeGoal(id: string, text: string): Promise<void> {
    await type(goalField(id)!, text);
    await leave(goalField(id)!);
}

// A backend write the test answers by hand.
function deferred(): { hold: () => Promise<GitHubResult | undefined>; answer(r: GitHubResult | undefined): Promise<void>; pending(): number } {
    const waiting: ((r: GitHubResult | undefined) => void)[] = [];
    return {
        hold: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)),
        async answer(r) {
            waiting.shift()!(r);
            await settle();
        },
        pending: () => waiting.length,
    };
}

describe("the sprint goal above the objectives", () => {
    it("shows the sprint goal field above the objectives to a goal editor (263:G19)", async () => {
        await open(live({ objectives: { a: [obj("o1", "First")] } }));
        const field = goalField("a")!;
        const list = card("a").querySelector("ol.rd-objectives")!;
        expect(field).not.toBeNull();
        expect(field.getAttribute("aria-label")).toContain("Sprint goal");
        expect(field.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // A sprint with no objectives still has the field first, then an empty add row.
        expect(goalField("b")!.compareDocumentPosition(addRow("b")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows a reader no sprint goal line for a sprint with no goal, and the objectives alone (263:G20)", async () => {
        await open(live({ mayEdit: false, goals: { b: "Whole-sprint meaning" }, objectives: { a: [obj("o1", "First"), obj("o2", "Second")] } }));
        expect(goalLine("a")).toBeNull();
        expect(card("a").querySelector("textarea")).toBeNull();
        expect(Array.from(card("a").querySelectorAll("li.rd-objective")).map((li) => li.textContent)).toEqual([expect.stringContaining("First"), expect.stringContaining("Second")]);
        // A reader does see a saved goal, above the objectives.
        expect(goalLine("b")!.textContent).toBe("Whole-sprint meaning");
    });

    it("shows a reader neither a goal line nor a list when both are empty (263:G20, 263:G2)", async () => {
        await open(live({ mayEdit: false }));
        expect(goalLine("a")).toBeNull();
        expect(card("a").querySelector("ol, textarea, input, button")).toBeNull();
    });

    it("leaves the objectives and their order unchanged when the goal is saved or cleared (263:G6)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "First"), obj("o2", "Second"), obj("o3", "Third")] } });
        await open(gateway);
        await writeGoal("a", "Ship the thing");
        expect(gateway.goals.a).toBe("Ship the thing");
        expect(order("a")).toEqual(["First", "Second", "Third"]);
        await writeGoal("a", "   ");
        expect(gateway.goals.a).toBeUndefined();
        expect(order("a")).toEqual(["First", "Second", "Third"]);
        expect(writes(gateway, GOAL_PATH)).toHaveLength(2);
        expect(writes(gateway, OBJECTIVE_PATH)).toHaveLength(0);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First", "Second", "Third"]);
        await open(gateway);
        expect(order("a")).toEqual(["First", "Second", "Third"]);
    });

    it("sends a goal save after the objective changes made before it, one write at a time (263:G24, 263:G6)", async () => {
        const d = deferred();
        const gateway = live({ objective: d.hold });
        await open(gateway);
        await type(addRow("a"), "First");
        await act(async () => void addRow("a").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
        await settle();
        await writeGoal("a", "Goal");
        // The goal waits behind the objective change still in flight.
        expect(writes(gateway, OBJECTIVE_PATH)).toHaveLength(1);
        expect(writes(gateway, GOAL_PATH)).toHaveLength(0);
        await d.answer(undefined);
        expect(writes(gateway, GOAL_PATH)).toHaveLength(1);
        expect(gateway.goals.a).toBe("Goal");
        expect(order("a")).toEqual(["First"]);
    });

    it("holds the goal save back after a failed objective save until Try again (263:G24, 263:G23)", async () => {
        let fail = true;
        const gateway = live({ objective: () => (fail ? { ok: false, kind: "network" } : undefined) });
        await open(gateway);
        await type(addRow("a"), "First");
        await act(async () => void addRow("a").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
        await settle();
        await writeGoal("a", "Goal");
        expect(card("a").textContent).toContain("Not saved");
        expect(writes(gateway, GOAL_PATH)).toHaveLength(0);
        fail = false;
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First"]);
        expect(gateway.goals.a).toBe("Goal");
        expect(rowField("a", 1).value).toBe("First");
    });

    it("sends the goal after an add refused at the limit, keeping the refused text in its row (263:G24, 263:G23, 263:G8)", async () => {
        const gateway = live({ objectives: { a: [obj("o1", "First"), obj("o2", "Second")] } });
        await open(gateway);
        // A teammate fills the sprint to the limit of 3 while this page shows room for one more.
        gateway.objectives.a = [obj("o1", "First"), obj("o2", "Second"), obj("mate", "Teammate's")];
        await type(addRow("a"), "Mine");
        await act(async () => void addRow("a").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
        await settle();
        expect(card("a").querySelector('[role="alert"]')!.textContent).toMatch(/Not saved.*most objectives/);
        expect(order("a")).toContain("Mine");
        await writeGoal("a", "Goal");
        expect(gateway.goals.a).toBe("Goal");
        expect(writes(gateway, OBJECTIVE_PATH)).toHaveLength(1);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First", "Second", "Teammate's"]);
        expect(order("a")).toContain("Mine");
    });

    it("keeps the goal text with Not saved and Try again when the goal save fails (263:G28, 263:G6)", async () => {
        let fail = true;
        const gateway = live({ goal: () => (fail ? { ok: false, kind: "network" } : undefined), objectives: { a: [obj("o1", "First")] } });
        await open(gateway);
        await writeGoal("a", "Goal");
        expect(goalField("a")!.value).toBe("Goal");
        expect(card("a").textContent).toContain("Not saved");
        expect(order("a")).toEqual(["First"]);
        fail = false;
        await act(async () => tryAgain("a")!.click());
        await settle();
        expect(gateway.goals.a).toBe("Goal");
        expect(card("a").textContent).not.toContain("Not saved");
        expect(order("a")).toEqual(["First"]);
    });
});

describe("the card write queue", () => {
    it("runs tasks one at a time in the order made, whatever the push and failure pattern (263:G24)", async () => {
        // A seeded property check: for many random plans, tasks start in push order, never overlap,
        // and a failed task runs again after retry before any later one.
        let seed = 263;
        const rand = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
        for (let round = 0; round < 200; round++) {
            const q = new CardQueue();
            const started: number[] = [];
            let running = 0;
            let overlap = false;
            const count = 1 + Math.floor(rand() * 8);
            const failsLeft: number[] = Array.from({ length: count }, () => (rand() < 0.3 ? 1 : 0));
            const done: Promise<void>[] = [];
            for (let i = 0; i < count; i++) {
                done.push(
                    new Promise<void>((resolve) => {
                        q.push(async () => {
                            running += 1;
                            overlap ||= running > 1;
                            started.push(i);
                            await Promise.resolve();
                            running -= 1;
                            if (failsLeft[i]! > 0) {
                                failsLeft[i]! -= 1;
                                return false;
                            }
                            resolve();
                            return true;
                        });
                    }),
                );
            }
            // Retry until every task is saved; each failure needs one retry.
            for (let guard = 0; guard < count + 2; guard++) {
                await new Promise((r) => setTimeout(r, 0));
                q.retry();
            }
            await Promise.all(done);
            expect(overlap).toBe(false);
            const firstRuns: number[] = [];
            for (const i of started) {
                if (!firstRuns.includes(i)) {
                    firstRuns.push(i);
                }
            }
            expect(firstRuns).toEqual(Array.from({ length: count }, (_, i) => i));
            // After a failed task starts again, no later task started in between.
            for (let k = 1; k < started.length; k++) {
                expect(started[k]! >= started[k - 1]!).toBe(true);
            }
        }
    });
});
