// @vitest-environment jsdom
// Story #122: the lead creates a sprint in Grooming when the repository has no linked project that
// supplies sprints (D1, D3, D4, D6, D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { checkSprint, normalizeSprintName, SPRINT_NAME_CAP, SPRINT_PATH } from "./sprints.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const raiden = (id: string, name: string, start: string, end: string) => ({ id, field: "", iteration: "", name, start, end, origin: "raiden" });
const milestone = (id: string, number: number, due: string) => ({ id, number, title: `M${number}`, due, description: "", state: "OPEN", origin: "github" });
const SOURCE = { project: "P", field: "F" };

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

type LiveOptions = Partial<FakeOptions> & { sprints?: Record<string, unknown>[]; milestones?: Record<string, unknown>[]; source?: typeof SOURCE | null; mayEdit?: boolean };
function live(o: LiveOptions = {}): FakeGitHub {
    const { sprints, milestones, source, mayEdit, ...rest } = o;
    return fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints, milestones, source: source ?? null, mayEdit: mayEdit ?? true }, ...rest });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const newButton = (): HTMLButtonElement | undefined => $<HTMLButtonElement>("button.rd-bands__new-sprint") ?? undefined;
const form = (): HTMLFormElement | null => $<HTMLFormElement>("form.rd-sprint-form");
const input = (name: string): HTMLInputElement => form()!.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const saveButton = (): HTMLButtonElement => form()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const sprintWrites = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === SPRINT_PATH);
const bandNames = (): string[] => $$(".rd-band[data-sprint] .rd-band__name").map((e) => e.textContent ?? "");
// Milestone headers and sprint bands, top to bottom.
const layout = (): string[] =>
    $$(".rd-milestone, .rd-band[data-sprint]").map((e) =>
        e.classList.contains("rd-milestone") ? `#${e.getAttribute("data-title")}` : (e.querySelector(".rd-band__name")?.textContent ?? ""),
    );

async function startNew(): Promise<void> {
    await act(async () => newButton()!.click());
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

describe("new sprint (story #122)", () => {
    it("offers New sprint to an editor when no linked project supplies sprints (AC1, G4)", async () => {
        await open(live());
        expect(newButton()).toBeDefined();
        expect(form()).toBeNull();
    });

    it("offers New sprint to an editor when a linked project supplies sprints too (story #217 AC1)", async () => {
        await open(live({ source: SOURCE, sprints: [{ ...raiden("s", "Synced", "2026-10-05", "2026-10-18"), field: "F", iteration: "s", origin: "github" }] }));
        expect($$(".rd-band[data-sprint]").length).toBe(1);
        expect(newButton()).toBeDefined();
    });

    it("offers no New sprint to a lead without the maintain or admin role (G2)", async () => {
        await open(live({ mayEdit: false }));
        expect(newButton()).toBeUndefined();
    });

    it("closes the goal column below the last band, naming the dates the next sprint starts with", async () => {
        await open(live({ sprints: [raiden("rc", "Last", "2026-11-02", "2026-11-15"), raiden("ra", "First", "2026-10-05", "2026-10-18")] }));
        const button: HTMLButtonElement = newButton()!;
        expect($(".rd-bands__tools")!.contains(button)).toBe(false);
        expect(button.closest(".rd-bands__add")?.previousElementSibling?.getAttribute("data-sprint")).not.toBeNull();
        expect(button.querySelector(".rd-bands__new-dates")?.textContent).toBe("Nov 16, 2026 – Nov 29, 2026");
        await startNew();
        expect(input("name").value).toBe("");
        expect(input("start").value).toBe("2026-11-16");
        expect(input("end").value).toBe("2026-11-29");
    });

    it("names no dates and opens an empty form when there is no sprint yet", async () => {
        await open(live());
        expect(newButton()!.querySelector(".rd-bands__new-dates")).toBeNull();
        await startNew();
        expect(input("start").value).toBe("");
        expect(input("end").value).toBe("");
    });

    it("sends one sprint write and shows the new band in date order under its milestone (AC2, G11, D7)", async () => {
        const gateway = live({
            sprints: [raiden("ra", "First", "2026-10-05", "2026-10-18"), raiden("rc", "Last", "2026-11-02", "2026-11-15")],
            milestones: [milestone("M_2", 2, "2026-11-30T00:00:00Z"), milestone("M_1", 1, "2026-10-25T00:00:00Z")],
        });
        await open(gateway);
        expect(layout()).toEqual(["#M1", "First", "#M2", "Last"]);
        const syncs: number = gateway.backend.filter((r) => r.path === "/grooming/sync").length;
        const reads: number = gateway.requests.length;
        await startNew();
        await fill({ name: "  Middle  ", start: "2026-10-19", end: "2026-11-01" });
        await save();
        expect(sprintWrites(gateway)).toEqual([
            { to: "backend", path: SPRINT_PATH, method: "POST", body: { owner: "acme", name: "widgets", title: "Middle", start: "2026-10-19", end: "2026-11-01" } },
        ]);
        expect(layout()).toEqual(["#M1", "First", "Middle", "#M2", "Last"]);
        expect($('.rd-band[data-sprint="raiden:1"] .rd-band__dates')!.textContent).toBe("Oct 19, 2026 – Nov 1, 2026");
        expect(form()).toBeNull();
        // The page places the saved sprint itself: no new sync and no backlog reload (D7).
        expect(gateway.backend.filter((r) => r.path === "/grooming/sync").length).toBe(syncs);
        expect(gateway.requests.length).toBe(reads);
    });

    it("starts the new sprint with no issues (G22)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "2026-10-05", end: "2026-10-18" });
        await save();
        expect($$('.rd-band[data-sprint="raiden:1"] .rd-lb-row').length).toBe(0);
        expect($$('.rd-sheet .rd-lb-row').length).toBe(1);
    });

    it("shows the created sprint after a reload and to another lead (AC3, G7)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "2026-10-05", end: "2026-10-18" });
        await save();
        await open(gateway);
        expect(bandNames()).toEqual(["Sprint 1"]);
        await open(gateway, "grace");
        expect(bandNames()).toEqual(["Sprint 1"]);
    });

    it("names the empty name and sends nothing (AC4, G14)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "   ", start: "2026-10-05", end: "2026-10-18" });
        await save();
        expect(sprintWrites(gateway)).toEqual([]);
        expect(bandNames()).toEqual([]);
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/name/i);
        expect(input("name").getAttribute("aria-invalid")).toBe("true");
        expect(input("end").getAttribute("aria-invalid")).not.toBe("true");
    });

    it("names the end date when it is before the start and sends nothing (AC4, G14)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "2026-10-18", end: "2026-10-17" });
        await save();
        expect(sprintWrites(gateway)).toEqual([]);
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/end date/i);
        expect(input("end").getAttribute("aria-invalid")).toBe("true");
    });

    it("names a missing date and sends nothing (G14)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "", end: "2026-10-17" });
        await save();
        expect(sprintWrites(gateway)).toEqual([]);
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/start date/i);
        expect(input("start").getAttribute("aria-invalid")).toBe("true");
    });

    it("accepts a one-day sprint and caps the name (D6)", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        expect(input("name").maxLength).toBe(SPRINT_NAME_CAP);
        await fill({ name: "One day", start: "2026-10-05", end: "2026-10-05" });
        await save();
        expect((sprintWrites(gateway)[0]!.body as { title: string }).title).toBe("One day");
        expect(bandNames()).toEqual(["One day"]);
    });

    // A text input drops line breaks itself, so the rule is pinned on the function the write uses.
    it("turns line breaks in a name into spaces and checks the length in characters (D6)", () => {
        expect(normalizeSprintName(" One\r\nday\n ")).toBe("One day");
        expect(checkSprint({ name: "é".repeat(SPRINT_NAME_CAP), start: "2026-10-05", end: "2026-10-05" })).toBeNull();
        expect(checkSprint({ name: "é".repeat(SPRINT_NAME_CAP + 1), start: "2026-10-05", end: "2026-10-05" })?.field).toBe("name");
        expect(checkSprint({ name: "S", start: "2026-02-30", end: "2026-03-05" })?.field).toBe("start");
    });

    it("creates one sprint however many times the lead clicks Save (G17)", async () => {
        const waiting: ((r: GitHubResult | undefined) => void)[] = [];
        const gateway = live({ sprint: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)) });
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "2026-10-05", end: "2026-10-18" });
        await save();
        expect(saveButton().disabled).toBe(true);
        await save();
        await act(async () => saveButton().click());
        await settle();
        expect(sprintWrites(gateway).length).toBe(1);
        waiting.shift()!(undefined);
        await settle();
        expect(bandNames()).toEqual(["Sprint 1"]);
        expect(gateway.sprints.length).toBe(1);
    });

    it("keeps the entered values and creates nothing when the save fails (G18)", async () => {
        const gateway = live({ sprint: () => ({ ok: false, kind: "permission" }) });
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1", start: "2026-10-05", end: "2026-10-18" });
        await save();
        expect(form()).not.toBeNull();
        expect(input("name").value).toBe("Sprint 1");
        expect(input("start").value).toBe("2026-10-05");
        expect(input("end").value).toBe("2026-10-18");
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(/Not saved/);
        expect(saveButton().disabled).toBe(false);
        expect(bandNames()).toEqual([]);
    });

    it("gives a created sprint that contains today the current-sprint glow (G24, D6)", async () => {
        const gateway = live({ sprints: [raiden("late", "Later start", "2026-09-28", "2026-10-10")] });
        await open(gateway);
        expect($$(".rd-band.is-current").length).toBe(1);
        await startNew();
        await fill({ name: "Earlier start", start: "2026-09-21", end: "2026-10-04" });
        await save();
        const current: HTMLElement[] = $$(".rd-band.is-current");
        expect(current.length).toBe(1);
        expect(current[0]!.querySelector(".rd-band__name")!.textContent).toBe("Earlier start");
    });

    it("closes the form on Cancel and sends nothing", async () => {
        const gateway = live();
        await open(gateway);
        await startNew();
        await fill({ name: "Sprint 1" });
        await act(async () => $$<HTMLButtonElement>("form.rd-sprint-form button").find((b) => b.textContent === "Cancel")!.click());
        expect(form()).toBeNull();
        expect(sprintWrites(gateway)).toEqual([]);
    });
});

// Story #217: with a linked project the backend answers a create with the new iteration.
describe("new sprint in the linked project (story #217)", () => {
    const iteration = (id: string, name: string, start: string, end: string) => ({
        id: `F#${id}`, field: "F", iteration: id, name, start, end, origin: "github",
    });
    const added = iteration("n1", "Middle", "2026-10-19", "2026-11-01");
    const linked = (sprint: FakeOptions["sprint"]): FakeGitHub =>
        live({
            source: SOURCE,
            sprints: [iteration("a", "First", "2026-10-05", "2026-10-18"), iteration("c", "Last", "2026-11-02", "2026-11-15")],
            sprint,
        });

    async function create(): Promise<void> {
        await startNew();
        await fill({ name: "Middle", start: "2026-10-19", end: "2026-11-01" });
        await save();
    }

    it("offers no New sprint to a lead without the maintain or admin role (AC1, G4)", async () => {
        await open(live({ source: SOURCE, mayEdit: false }));
        expect(newButton()).toBeUndefined();
    });

    it("sends the same fields and shows the band in date order without a reload (AC2, G6, G10)", async () => {
        const gateway = linked(() => ({ ok: true, status: 200, body: added }));
        await open(gateway);
        const syncs: number = gateway.backend.filter((r) => r.path === "/grooming/sync").length;
        await create();
        expect(sprintWrites(gateway).map((r) => r.body)).toEqual([
            { owner: "acme", name: "widgets", title: "Middle", start: "2026-10-19", end: "2026-11-01" },
        ]);
        expect(bandNames()).toEqual(["First", "Middle", "Last"]);
        expect(form()).toBeNull();
        expect(gateway.backend.filter((r) => r.path === "/grooming/sync").length).toBe(syncs);
        // A synced sprint is edited in GitHub.
        expect($('.rd-band[data-sprint="F#n1"] .rd-band__edit')).toBeNull();
    });

    it.each([
        [{ ok: false, kind: "permission", reason: "project-write-refused" }, /GitHub refused/],
        [{ ok: false, kind: "other", reason: "iterations-changed" }, /Check the project's iterations in GitHub/],
        [{ ok: false, kind: "other" }, /Something went wrong/],
    ] as [GitHubResult, RegExp][])("keeps the values and names a fixed cause on %j (AC4, G13, G15)", async (result: GitHubResult, text: RegExp) => {
        await open(linked(() => result));
        await create();
        expect(form()!.querySelector('[role="alert"]')!.textContent).toMatch(text);
        expect(input("name").value).toBe("Middle");
        expect(input("start").value).toBe("2026-10-19");
        expect(input("end").value).toBe("2026-11-01");
        expect(bandNames()).toEqual(["First", "Last"]);
    });
});
