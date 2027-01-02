// @vitest-environment jsdom
// Epic #263, story #268: the optional sprint goal above the objectives. Test names carry the
// record's guarantees as 263:G<n>.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { OBJECTIVE_PATH } from "./objectives.ts";
import { GOAL_PATH } from "./goals.ts";
import type { Objective } from "./groomingsync.ts";
import { CardQueue } from "./cardqueue.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string): Objective => ({ id, text });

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

function live(o: Partial<FakeOptions> & { objectives?: Record<string, Objective[]>; goals?: Record<string, string>; mayEdit?: boolean } = {}): FakeGitHub {
    const { objectives, goals, mayEdit, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, objectives, goals, mayEdit: mayEdit ?? true }, ...rest });
}

const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const card = (id: string): HTMLElement => root.querySelector<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const goalField = (id: string): HTMLTextAreaElement => card(id).querySelector<HTMLTextAreaElement>("textarea")!;
const addRow = (id: string): HTMLInputElement => card(id).querySelector<HTMLInputElement>('input[placeholder="Add objective"]')!;
const goalWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === GOAL_PATH);
const objectiveWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);

async function type(field: HTMLTextAreaElement | HTMLInputElement, text: string): Promise<void> {
    await act(async () => {
        field.focus();
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function leave(field: HTMLTextAreaElement | HTMLInputElement): Promise<void> {
    await act(async () => field.blur());
    await settle();
}
async function enter(field: HTMLInputElement): Promise<void> {
    await act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    await settle();
}
async function tryAgain(id: string): Promise<void> {
    const retry = Array.from(card(id).querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(async () => retry.click());
    await settle();
}

// A write the test answers by hand.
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
    it("shows a goal editor the sprint goal field above the objectives (263:G19)", async () => {
        await open(live({ goals: { a: "Ship search" }, objectives: { a: [obj("1", "One"), obj("2", "Two")] } }));
        const goal = card("a").querySelector<HTMLElement>(".rd-band__goal-edit")!;
        const list = card("a").querySelector<HTMLElement>(".rd-band__objectives-edit")!;
        expect(goal.querySelector("textarea")!.getAttribute("aria-label")).toBe("Sprint goal for Sprint a");
        expect(goal.querySelector("textarea")!.value).toBe("Ship search");
        expect(goal.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // A sprint with no goal still offers the field, above its objectives.
        const empty = card("b").querySelector<HTMLElement>(".rd-band__goal-edit")!;
        expect(empty.querySelector("textarea")!.value).toBe("");
        expect(empty.compareDocumentPosition(card("b").querySelector(".rd-band__objectives-edit")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows a reader no sprint goal line when the sprint has none, and the objectives alone (263:G20)", async () => {
        await open(live({ mayEdit: false, goals: { b: "Whole-sprint meaning" }, objectives: { a: [obj("1", "One"), obj("2", "Two")], b: [obj("3", "Three")] } }));
        expect(card("a").querySelector(".rd-band__goal")).toBeNull();
        expect(card("a").querySelector("textarea")).toBeNull();
        expect(Array.from(card("a").querySelectorAll("ol.rd-band__objectives > li")).map((li) => li.textContent)).toEqual(["One", "Two"]);
        // With a goal saved, the reader reads it before the list.
        const goal = card("b").querySelector<HTMLElement>(".rd-band__goal")!;
        expect(goal.textContent).toBe("Whole-sprint meaning");
        expect(goal.compareDocumentPosition(card("b").querySelector(".rd-band__objectives")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows a reader neither line for a sprint with no goal and no objectives (263:G20, 263:G2)", async () => {
        await open(live({ mayEdit: false }));
        expect(card("a").querySelector(".rd-band__goal, .rd-band__objectives")).toBeNull();
    });

    it("leaves the objectives and their order alone when the goal is saved or cleared (263:G6)", async () => {
        const objectives = { a: [obj("1", "One"), obj("2", "Two"), obj("3", "Three")] };
        const gateway = live({ objectives });
        await open(gateway);
        const rows = (): string[] => Array.from(card("a").querySelectorAll<HTMLInputElement>(".rd-band__objective-field")).map((f) => f.value);
        await type(goalField("a"), "A new goal");
        await leave(goalField("a"));
        expect(gateway.goals.a).toBe("A new goal");
        expect(rows()).toEqual(["One", "Two", "Three"]);
        await type(goalField("a"), "");
        await leave(goalField("a"));
        expect(gateway.goals.a).toBeUndefined();
        expect(rows()).toEqual(["One", "Two", "Three"]);
        expect(objectiveWrites(gateway)).toHaveLength(0);
        expect(gateway.objectives.a).toEqual(objectives.a);
        await open(gateway);
        expect(rows()).toEqual(["One", "Two", "Three"]);
    });

    it("keeps one save in flight per card, the goal and the objectives together, in the order they were made (263:G24)", async () => {
        const d = deferred();
        const gateway = live({ objective: d.hold, objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await type(addRow("a"), "Two");
        await enter(addRow("a"));
        expect(objectiveWrites(gateway)).toHaveLength(1);
        // The goal waits behind the objective save that is in flight.
        await type(goalField("a"), "Goal text");
        await leave(goalField("a"));
        expect(goalWrites(gateway)).toHaveLength(0);
        await d.answer(undefined);
        expect(goalWrites(gateway).map((r) => (r.body as { text: string }).text)).toEqual(["Goal text"]);
        expect(gateway.goals.a).toBe("Goal text");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two"]);
    });

    it("holds an objective change back while a goal save is in flight (263:G24)", async () => {
        const goalAnswers = deferred();
        const gateway = live({ goal: goalAnswers.hold, objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await type(goalField("a"), "Goal text");
        await leave(goalField("a"));
        expect(goalWrites(gateway)).toHaveLength(1);
        await type(addRow("a"), "Two");
        await enter(addRow("a"));
        expect(objectiveWrites(gateway)).toHaveLength(0);
        await goalAnswers.answer(undefined);
        expect(objectiveWrites(gateway)).toHaveLength(1);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two"]);
    });

    it("holds the card's later changes after a failed goal save until Try again, then sends them in order (263:G24, 263:G23)", async () => {
        let fail = true;
        const gateway = live({ goal: () => (fail ? { ok: false, kind: "network" } : undefined), objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await type(goalField("a"), "Goal text");
        await leave(goalField("a"));
        expect(card("a").querySelector('[role="alert"]')!.textContent).toContain("Not saved");
        expect(goalField("a").value).toBe("Goal text");
        await type(addRow("a"), "Two");
        await enter(addRow("a"));
        expect(objectiveWrites(gateway)).toHaveLength(0);
        fail = false;
        await tryAgain("a");
        expect(goalWrites(gateway)).toHaveLength(2);
        expect(objectiveWrites(gateway)).toHaveLength(1);
        expect(gateway.goals.a).toBe("Goal text");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One", "Two"]);
        expect(card("a").textContent).not.toContain("Not saved");
    });

    it("holds the card's later goal save after a failed objective save until Try again (263:G24, 263:G23)", async () => {
        let fail = true;
        const gateway = live({ objective: () => (fail ? { ok: false, kind: "network" } : undefined) });
        await open(gateway);
        await type(addRow("a"), "One");
        await enter(addRow("a"));
        expect(card("a").querySelector('[role="alert"]')!.textContent).toContain("Not saved");
        await type(goalField("a"), "Goal text");
        await leave(goalField("a"));
        expect(goalWrites(gateway)).toHaveLength(0);
        fail = false;
        await tryAgain("a");
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["One"]);
        expect(gateway.goals.a).toBe("Goal text");
    });

    it("keeps one queue per card, so another sprint's goal still saves while this card waits (263:G24, 263:G31)", async () => {
        const d = deferred();
        const gateway = live({ objective: d.hold });
        await open(gateway);
        await type(addRow("a"), "One");
        await enter(addRow("a"));
        await type(goalField("b"), "Other goal");
        await leave(goalField("b"));
        expect(gateway.goals.b).toBe("Other goal");
        expect(goalWrites(gateway).map((r) => (r.body as { sprint: string }).sprint)).toEqual(["b"]);
        await d.answer(undefined);
    });

    it("keeps the last goal text left in the field when several saves pile up behind another write (263:G28)", async () => {
        const d = deferred();
        const gateway = live({ objective: d.hold });
        await open(gateway);
        await type(addRow("a"), "One");
        await enter(addRow("a"));
        for (const text of ["First", "Second", "Third"]) {
            await type(goalField("a"), text);
            await leave(goalField("a"));
        }
        await d.answer(undefined);
        expect(goalWrites(gateway).map((r) => (r.body as { text: string }).text).at(-1)).toBe("Third");
        expect(gateway.goals.a).toBe("Third");
    });

    it("saves the goal left in the field when it returns to the saved goal while a goal save is in flight (263:G28, 263:G24)", async () => {
        const goalAnswers = deferred();
        const gateway = live({ goal: goalAnswers.hold, goals: { a: "Old" } });
        await open(gateway);
        await type(goalField("a"), "New");
        await leave(goalField("a"));
        expect(goalWrites(gateway)).toHaveLength(1);
        // The lead types the saved goal back while "New" is still in flight.
        await type(goalField("a"), "Old");
        await leave(goalField("a"));
        expect(goalWrites(gateway)).toHaveLength(1);
        await goalAnswers.answer(undefined);
        expect(goalAnswers.pending()).toBe(1);
        await goalAnswers.answer(undefined);
        expect(goalWrites(gateway).map((r) => (r.body as { text: string }).text)).toEqual(["New", "Old"]);
        expect(gateway.goals.a).toBe("Old");
        expect(goalField("a").value).toBe("Old");
    });

    it("shows a card with no goal editor controls to a reader, whatever the objectives hold (263:G2)", async () => {
        await open(live({ mayEdit: false, goals: { a: "Goal" }, objectives: { a: [obj("1", "One")] } }));
        expect($$("textarea, input[type=text], [draggable=true]")).toHaveLength(0);
    });
});

describe("the automatic goal for several objectives", () => {
    const AUTO = "(Multiple objectives)";
    const add = async (text: string): Promise<void> => {
        await type(addRow("a"), text);
        await enter(addRow("a"));
    };

    it("sets the goal when a second objective is added, and not at the first", async () => {
        const gateway = live();
        await open(gateway);
        await add("One");
        expect(goalWrites(gateway)).toHaveLength(0);
        await add("Two");
        expect(gateway.goals.a).toBe(AUTO);
        expect(goalField("a").value).toBe(AUTO);
        await add("Three");
        expect(goalWrites(gateway)).toHaveLength(1);
    });

    it("leaves a saved goal alone", async () => {
        const gateway = live({ goals: { a: "Ship search" }, objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await add("Two");
        expect(goalWrites(gateway)).toHaveLength(0);
        expect(goalField("a").value).toBe("Ship search");
    });

    it("leaves goal text that is typed and not yet saved alone", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await type(goalField("a"), "Draft");
        await add("Two");
        expect(goalField("a").value).toBe("Draft");
        expect(goalWrites(gateway).every((r) => (r.body as { text: string }).text === "Draft")).toBe(true);
    });

    it("shows a teammate's goal saved since the sync instead of replacing it", async () => {
        const gateway = live({ objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        gateway.goals.a = "Teammate goal";
        await add("Two");
        expect(gateway.goals.a).toBe("Teammate goal");
        expect(goalField("a").value).toBe("Teammate goal");
    });

    it("lets a goal typed while the automatic one is being saved win", async () => {
        const d = deferred();
        const gateway = live({ goal: d.hold, objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await add("Two");
        await type(goalField("a"), "Mine");
        await leave(goalField("a"));
        await d.answer(undefined);
        await d.answer(undefined);
        expect(gateway.goals.a).toBe("Mine");
        expect(goalField("a").value).toBe("Mine");
    });

    it("keeps the automatic goal when the lead passes through the empty field, and lets the lead clear it later", async () => {
        const d = deferred();
        const gateway = live({ goal: d.hold, objectives: { a: [obj("1", "One")] } });
        await open(gateway);
        await add("Two");
        await type(goalField("a"), "");
        await leave(goalField("a"));
        await d.answer(undefined);
        expect(d.pending()).toBe(0);
        expect(goalField("a").value).toBe(AUTO);
        await type(goalField("a"), "");
        await leave(goalField("a"));
        await d.answer(undefined);
        expect(gateway.goals.a).toBeUndefined();
    });
});

describe("the card queue", () => {
    // A seeded generator, so a failure repeats.
    const rng = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    // Jobs finish in microtasks, so draining them is exact and does not depend on timing.
    const drain = async (): Promise<void> => {
        for (let i = 0; i < 200; i++) {
            await Promise.resolve();
        }
    };
    it("property: never two saves in flight, sent in the order made, and a failure holds the rest until resume (263:G24)", async () => {
        const next = rng(268);
        for (let round = 0; round < 100; round++) {
            const queue = new CardQueue();
            const sent: number[] = [];
            let running = 0;
            let overlap = false;
            let failNext = false;
            const count = 1 + Math.floor(next() * 8);
            const failAt = next() < 0.5 ? Math.floor(next() * count) : -1;
            for (let i = 0; i < count; i++) {
                queue.push({
                    run: async () => {
                        running++;
                        overlap ||= running > 1;
                        await Promise.resolve();
                        running--;
                        if (i === failAt && !failNext) {
                            failNext = true;
                            return false;
                        }
                        sent.push(i);
                        return true;
                    },
                });
            }
            await drain();
            expect(overlap).toBe(false);
            if (failAt >= 0) {
                // Everything before the failure was sent, and nothing after it.
                expect(sent).toEqual(Array.from({ length: failAt }, (_, i) => i));
                queue.resume();
                await drain();
            }
            expect(sent).toEqual(Array.from({ length: count }, (_, i) => i));
            expect(overlap).toBe(false);
        }
    });
});
