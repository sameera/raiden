// @vitest-environment jsdom
// Story #123: the lead edits the name and dates of a sprint made in Raiden (D2, D5, D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { SPRINT_PATH } from "./sprints.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const raiden = (id: string, name: string, start: string, end: string) => ({ id, field: "", iteration: "", name, start, end, origin: "raiden" });
const synced = (id: string, name: string, start: string, end: string) => ({ id, field: "F", iteration: id, name, start, end, origin: "github" });
const SPRINTS = [raiden("raiden:a", "Alpha", "2026-10-05", "2026-10-18"), raiden("raiden:b", "Beta", "2026-10-19", "2026-11-01")];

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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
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

type LiveOptions = Partial<FakeOptions> & {
    sprints?: Record<string, unknown>[];
    source?: { project: string; field: string } | null;
    mayEdit?: boolean;
    goals?: Record<string, string>;
    assignments?: Record<string, string | null>;
};
function live(o: LiveOptions = {}): FakeGitHub {
    const { sprints, source, mayEdit, goals, assignments, ...rest } = o;
    return fakeGitHub({
        issues: [{ n: 1, title: "One" }],
        sync: { sprints: sprints ?? SPRINTS, source: source ?? null, mayEdit: mayEdit ?? true, goals, assignments },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"]`)!;
const editButton = (id: string): HTMLButtonElement | null => band(id).querySelector<HTMLButtonElement>("button.rd-band__edit");
const form = (): HTMLFormElement | null => $<HTMLFormElement>("form.rd-sprint-form");
const input = (name: string): HTMLInputElement => form()!.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const sprintWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === SPRINT_PATH);
const bandNames = (): string[] => $$(".rd-band[data-sprint] .rd-band__name").map((e) => e.textContent ?? "");
const dates = (id: string): string => band(id).querySelector(".rd-band__dates")!.textContent ?? "";

async function startEdit(id: string): Promise<void> {
    await act(async () => editButton(id)!.click());
}
async function fill(values: { name?: string; start?: string; end?: string }): Promise<void> {
    await act(async () => {
        for (const [key, value] of Object.entries(values)) {
            const el: HTMLInputElement = input(key);
            el.value = value;
            el.dispatchEvent(new Event("input", { bubbles: true }));
        }
    });
}
async function save(): Promise<void> {
    await act(async () => form()!.requestSubmit());
    await settle();
}

describe("edit a sprint made in Raiden (story #123)", () => {
    it("offers the edit action only on a Raiden sprint's card, and only to an editor (D5, G2)", async () => {
        await open(live({ sprints: [...SPRINTS, synced("s", "Synced", "2026-11-02", "2026-11-15")], source: { project: "P", field: "F" } }));
        expect(editButton("raiden:a")).not.toBeNull();
        expect(editButton("raiden:a")!.getAttribute("aria-label")).toBe("Edit sprint Alpha");
        expect(editButton("s")).toBeNull();
        await open(live({ mayEdit: false }));
        expect(editButton("raiden:a")).toBeNull();
    });

    it("keeps a Raiden sprint editable after a project is linked (G6)", async () => {
        await open(live({ source: { project: "P", field: "F" } }));
        expect(editButton("raiden:b")).not.toBeNull();
    });

    it("opens the form with the sprint's values", async () => {
        await open(live());
        await startEdit("raiden:b");
        expect(input("name").value).toBe("Beta");
        expect(input("start").value).toBe("2026-10-19");
        expect(input("end").value).toBe("2026-11-01");
    });

    it("saves the new name and dates under the same identity and moves the band (AC1, G11, D2, D7)", async () => {
        const gateway = live();
        await open(gateway);
        const syncs: number = gateway.backend.filter((r) => r.path === "/grooming/sync").length;
        const reads: number = gateway.requests.length;
        await startEdit("raiden:b");
        await fill({ name: "Beta first", start: "2026-09-21", end: "2026-10-04" });
        await save();
        expect(sprintWrites(gateway)).toEqual([
            {
                to: "backend",
                path: SPRINT_PATH,
                method: "POST",
                body: { owner: "acme", name: "widgets", id: "raiden:b", title: "Beta first", start: "2026-09-21", end: "2026-10-04" },
            },
        ]);
        expect(form()).toBeNull();
        expect(bandNames()).toEqual(["Beta first", "Alpha"]);
        expect(dates("raiden:b")).toBe("Sep 21, 2026 – Oct 4, 2026");
        expect(gateway.backend.filter((r) => r.path === "/grooming/sync").length).toBe(syncs);
        expect(gateway.requests.length).toBe(reads);
    });

    it("shows the edited values after a reload (AC2)", async () => {
        const gateway = live({ sprints: [] });
        gateway.sprints = [...SPRINTS];
        await open(gateway);
        await startEdit("raiden:a");
        await fill({ name: "Alpha 2" });
        await save();
        await open(gateway);
        expect(bandNames()).toEqual(["Alpha 2", "Beta"]);
    });

    it("keeps the goal and the issues with the sprint (AC3, G12)", async () => {
        const gateway = live({ goals: { "raiden:a": "Ship the pilot" }, assignments: { [idOf("acme/widgets", 1)]: "raiden:a" } });
        await open(gateway);
        expect(band("raiden:a").querySelectorAll(".rd-lb-row").length).toBe(1);
        await startEdit("raiden:a");
        await fill({ name: "Alpha renamed", start: "2026-11-02", end: "2026-11-15" });
        await save();
        expect(bandNames()).toEqual(["Beta", "Alpha renamed"]);
        expect(band("raiden:a").querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Ship the pilot");
        expect(band("raiden:a").querySelectorAll(".rd-lb-row").length).toBe(1);
        expect(gateway.backend.filter((r) => r.path === "/grooming/goal" || r.path === "/grooming/move")).toEqual([]);
    });

    it("keeps the previous values and names the field when the name is empty (AC4, G14, G16)", async () => {
        const gateway = live();
        await open(gateway);
        await startEdit("raiden:a");
        await fill({ name: "  " });
        await save();
        expect(sprintWrites(gateway)).toEqual([]);
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/name/i);
        expect(input("name").getAttribute("aria-invalid")).toBe("true");
        await act(async () => $$<HTMLButtonElement>("form.rd-sprint-form button").find((b) => b.textContent === "Cancel")!.click());
        expect(bandNames()).toEqual(["Alpha", "Beta"]);
        expect(dates("raiden:a")).toBe("Oct 5, 2026 – Oct 18, 2026");
    });

    it("keeps the previous values and names the end date when it is before the start (AC4, G14)", async () => {
        const gateway = live();
        await open(gateway);
        await startEdit("raiden:a");
        await fill({ end: "2026-10-01" });
        await save();
        expect(sprintWrites(gateway)).toEqual([]);
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/end date/i);
        expect(input("end").getAttribute("aria-invalid")).toBe("true");
    });

    it("keeps showing the previous values when the save fails (G16, G18)", async () => {
        const gateway = live({ sprint: () => ({ ok: false, kind: "other", reason: "unknown-sprint" }) });
        await open(gateway);
        await startEdit("raiden:a");
        await fill({ name: "Changed", start: "2026-11-20", end: "2026-11-30" });
        await save();
        expect(form()).not.toBeNull();
        expect(input("name").value).toBe("Changed");
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/Not saved/);
        await act(async () => $$<HTMLButtonElement>("form.rd-sprint-form button").find((b) => b.textContent === "Cancel")!.click());
        expect(bandNames()).toEqual(["Alpha", "Beta"]);
        expect(dates("raiden:a")).toBe("Oct 5, 2026 – Oct 18, 2026");
    });
});
