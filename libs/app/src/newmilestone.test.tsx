// @vitest-environment jsdom
// Story #216: the lead creates a GitHub milestone from Grooming (D3, D7, D8, D9).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { MILESTONE_PATH } from "./milestones.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, name: string, start: string, end: string) => ({ id, field: "", iteration: "", name, start, end, origin: "raiden" });
const milestone = (id: string, number: number, due: string) => ({ id, number, title: `M${number}`, due, description: "", state: "OPEN", origin: "github" });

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
    vi.setSystemTime(new Date(2026, 9, 1, 12, 0, 0));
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

type LiveOptions = Partial<FakeOptions> & { sprints?: Record<string, unknown>[]; milestones?: Record<string, unknown>[]; mayEdit?: boolean };
async function open(o: LiveOptions = {}): Promise<FakeGitHub> {
    const { sprints, milestones, mayEdit, ...rest } = o;
    const gateway: FakeGitHub = fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints, milestones, source: null, mayEdit: mayEdit ?? true }, ...rest });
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
const newButton = (): HTMLButtonElement | undefined => $$<HTMLButtonElement>("button").find((b) => b.textContent === "New milestone");
const form = (): HTMLFormElement | null => $<HTMLFormElement>('form[aria-label="New milestone"]');
const field = (name: string): HTMLInputElement => form()!.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const saveButton = (): HTMLButtonElement => form()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const alertText = (): string => form()!.querySelector('[role="alert"]')!.textContent ?? "";
const writes = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MILESTONE_PATH);
const layout = (): string[] =>
    $$(".rd-milestone, .rd-band[data-sprint]").map((e) =>
        e.classList.contains("rd-milestone") ? `#${e.getAttribute("data-title")}` : (e.querySelector(".rd-band__name")?.textContent ?? ""),
    );

async function start(): Promise<void> {
    await act(async () => newButton()!.click());
}
async function fill(values: { title?: string; due?: string; description?: string }): Promise<void> {
    await act(async () => {
        for (const [key, value] of Object.entries(values)) {
            const el: HTMLInputElement = field(key);
            el.value = value;
            el.dispatchEvent(new Event("input", { bubbles: true }));
        }
    });
}
async function save(): Promise<void> {
    await act(async () => form()!.requestSubmit());
    await settle();
}

describe("new milestone (story #216)", () => {
    it("offers New milestone to an editor with and without milestones (AC1)", async () => {
        await open();
        expect(newButton()).toBeDefined();
        unmount!();
        root.innerHTML = "";
        await open({ milestones: [milestone("M_1", 1, "2026-10-25T00:00:00Z")] });
        expect(newButton()).toBeDefined();
        expect(form()).toBeNull();
    });

    it("sits at the end of the Goals column head, not in the tool row", async () => {
        await open();
        const button: HTMLButtonElement = newButton()!;
        expect(button.closest(".rd-bands__col--goals")).not.toBeNull();
        expect($(".rd-bands__tools")!.contains(button)).toBe(false);
    });

    it("offers no New milestone without the maintain or admin role (AC5, G4)", async () => {
        await open({ mayEdit: false });
        expect(newButton()).toBeUndefined();
    });

    it("sends one create and shows the header with its sprints without a reload (AC2, AC3, G9)", async () => {
        const gateway = await open({
            sprints: [sprint("a", "First", "2026-10-05", "2026-10-18"), sprint("b", "Second", "2026-10-19", "2026-11-01")],
        });
        expect(layout()).toEqual(["First", "Second"]);
        const syncs: number = gateway.backend.filter((r) => r.path === "/grooming/sync").length;
        const reads: number = gateway.requests.length;
        await start();
        await fill({ title: "Release 2", due: "2026-10-10", description: "Ship it" });
        await save();
        expect(writes(gateway)).toEqual([
            { to: "backend", path: MILESTONE_PATH, method: "POST", body: { owner: "acme", name: "widgets", title: "Release 2", due: "2026-10-10", description: "Ship it" } },
        ]);
        expect(layout()).toEqual(["#Release 2", "First", "Second"]);
        expect($(".rd-milestone")!.getAttribute("data-due")).toBe("2026-10-10");
        expect(form()).toBeNull();
        expect(gateway.backend.filter((r) => r.path === "/grooming/sync").length).toBe(syncs);
        expect(gateway.requests.length).toBe(reads);
    });

    it("sends an empty due date and description when the lead leaves them out (AC2)", async () => {
        const gateway = await open();
        await start();
        await fill({ title: "Someday" });
        await save();
        expect(writes(gateway)[0]!.body).toEqual({ owner: "acme", name: "widgets", title: "Someday", due: "", description: "" });
        expect(layout()).toEqual(["#Someday"]);
    });

    it("names the empty title and sends nothing (D9)", async () => {
        const gateway = await open();
        await start();
        await fill({ title: "   " });
        await save();
        expect(writes(gateway)).toEqual([]);
        expect(alertText()).toMatch(/title/i);
        expect(field("title").getAttribute("aria-invalid")).toBe("true");
    });

    it.each([
        [{ ok: false, kind: "other", reason: "title-taken" }, /already exists/],
        [{ ok: false, kind: "permission", reason: "milestone-write-refused" }, /GitHub refused/],
        [{ ok: false, kind: "permission" }, /not allowed/],
        [{ ok: false, kind: "network" }, /unavailable/],
        [{ ok: false, kind: "other" }, /Something went wrong/],
    ] as [GitHubResult, RegExp][])("keeps the values and names a fixed cause on %j (AC4, G13)", async (result: GitHubResult, text: RegExp) => {
        await open({ milestone: () => result });
        await start();
        await fill({ title: "Release 2", due: "2026-10-10", description: "Ship it" });
        await save();
        expect(alertText()).toMatch(/Not saved/);
        expect(alertText()).toMatch(text);
        expect(field("title").value).toBe("Release 2");
        expect(field("due").value).toBe("2026-10-10");
        expect(field("description").value).toBe("Ship it");
        expect(saveButton().disabled).toBe(false);
        expect(layout()).toEqual([]);
    });

    it("creates at most one milestone however many times the lead clicks (G16)", async () => {
        const waiting: ((r: GitHubResult | undefined) => void)[] = [];
        const gateway = await open({ milestone: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)) });
        await start();
        await fill({ title: "Release 2" });
        await save();
        expect(saveButton().disabled).toBe(true);
        await save();
        await act(async () => saveButton().click());
        await settle();
        expect(writes(gateway).length).toBe(1);
        waiting.shift()!(undefined);
        await settle();
        expect(layout()).toEqual(["#Release 2"]);
    });

    it("closes the form when GitHub accepted but the answer holds no record (G14)", async () => {
        await open({ milestone: () => ({ ok: true, status: 200, body: {} }) });
        await start();
        await fill({ title: "Release 2" });
        await save();
        expect(form()).toBeNull();
    });

    it("closes the form on Cancel and sends nothing", async () => {
        const gateway = await open();
        await start();
        await act(async () => $$<HTMLButtonElement>('form[aria-label="New milestone"] button').find((b) => b.textContent === "Cancel")!.click());
        expect(form()).toBeNull();
        expect(writes(gateway)).toEqual([]);
    });
});
