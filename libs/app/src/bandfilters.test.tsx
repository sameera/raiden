// @vitest-environment jsdom
// Grooming's band filters: hide completed iterations and hide empty iterations, both on by default.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAND_FILTERS, mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { filterEntries, placeSprints, readBandFilters, type BandEntry } from "./bands.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const milestone = (n: number, title: string, due: string) => ({ id: `M_${n}`, number: n, title, due, description: "", state: "OPEN", origin: "github" });
// Today is Nov 20, 2026: "past" ended, "now" is current, "next" and "later" are ahead.
const SPRINTS = [
    sprint("past", "2026-11-02", "2026-11-15"),
    sprint("now", "2026-11-16", "2026-11-29"),
    sprint("next", "2026-11-30", "2026-12-13"),
    sprint("later", "2026-12-14", "2026-12-27"),
];
const MILESTONES = [milestone(1, "Alpha", "2026-11-15T00:00:00Z"), milestone(2, "Beta", "2026-12-31T00:00:00Z")];
const at = (id: string): [string, string, string] => ["P", "F", id];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await flush();
    }
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = {};
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

async function open(issues: FakeIssue[]): Promise<void> {
    const gateway = fakeGitHub({ issues, sync: { source: SOURCE, sprints: SPRINTS, milestones: MILESTONES } });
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

// The band view top to bottom: "M:<title>" for a milestone header, "S:<sprint id>" for a band.
const sequence = (): string[] =>
    Array.from(root.querySelectorAll<HTMLElement>(".rd-milestone, .rd-band[data-sprint]"), (el) =>
        el.classList.contains("rd-milestone") ? `M:${el.dataset.title}` : `S:${el.dataset.sprint}`,
    );
const menuButton = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>(".rd-band-filters > button")!;
const toggle = (name: string): HTMLButtonElement =>
    Array.from(root.querySelectorAll<HTMLButtonElement>("[role=menuitemcheckbox]")).find((button) => button.textContent?.includes(name))!;
async function openMenu(): Promise<void> {
    await act(async () => menuButton().click());
}
async function click(name: string): Promise<void> {
    await openMenu();
    await act(async () => toggle(name).click());
    await settle();
}

// Rows in the past sprint and in "later"; "now" and "next" are empty.
const ISSUES: FakeIssue[] = [
    { n: 1, sprints: [at("past")] },
    { n: 2, sprints: [at("later")] },
];

describe("Grooming band filters", () => {
    it("hides completed and ended empty iterations by default, but keeps the current sprint, every later sprint and the side sheet (story #138, D8, G16)", async () => {
        await open(ISSUES);
        expect(root.querySelector("[role=menuitemcheckbox]")).toBeNull();
        await openMenu();
        expect(toggle("Hide completed iterations").getAttribute("aria-checked")).toBe("true");
        expect(toggle("Hide empty iterations").getAttribute("aria-checked")).toBe("true");
        // Alpha held only the past sprint, so its header goes too.
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
        expect(root.querySelector(".rd-sheet")).not.toBeNull();
    });

    it("shows completed iterations when that filter is off", async () => {
        await open(ISSUES);
        await click("Hide completed iterations");
        // "next" is empty but has not ended, so Hide empty iterations keeps it (story #138, D8).
        // "past" ended and holds an issue, so the carry-over band shows it and it has no band of its
        // own; Alpha held only it, so its header goes too (epic #324, D1).
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
        expect(root.querySelectorAll(".rd-carry .rd-lb-row")).toHaveLength(1);
    });

    it("shows empty iterations when that filter is off", async () => {
        await open(ISSUES);
        await click("Hide empty iterations");
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
    });

    it("applies both menu choices together and restores the defaults", async () => {
        await open(ISSUES);
        await openMenu();
        await act(async () => toggle("Hide completed iterations").click());
        await act(async () => toggle("Hide empty iterations").click());
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
        expect(root.querySelectorAll(".rd-carry .rd-lb-row")).toHaveLength(1);
        await act(async () => toggle("Hide completed iterations").click());
        await act(async () => toggle("Hide empty iterations").click());
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
    });

    it("remembers the choice and opens with it", async () => {
        await open(ISSUES);
        await click("Hide empty iterations");
        expect(stored[BAND_FILTERS]).toEqual({ hideCompleted: true, hideEmpty: false });
        unmount?.();
        await open(ISSUES);
        await openMenu();
        expect(toggle("Hide empty iterations").getAttribute("aria-checked")).toBe("false");
        expect(sequence()).toContain("S:F#next");
    });

    it("keeps both options available while toggling and closes on Escape", async () => {
        await open(ISSUES);
        await openMenu();
        expect(document.activeElement).toBe(toggle("Hide completed iterations"));
        await act(async () => toggle("Hide completed iterations").click());
        expect(toggle("Hide completed iterations").getAttribute("aria-checked")).toBe("false");
        expect(toggle("Hide empty iterations")).not.toBeNull();
        await act(async () => { toggle("Hide completed iterations").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
        expect(document.activeElement).toBe(toggle("Hide empty iterations"));
        await act(async () => { toggle("Hide empty iterations").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
        expect(root.querySelector("[role=menuitemcheckbox]")).toBeNull();
        expect(document.activeElement).toBe(menuButton());
    });

    it("counts an iteration as empty by its rows, not by the text filter", async () => {
        await open([{ n: 1, title: "Apple", sprints: [at("next")] }, { n: 2, title: "Pear", sprints: [at("later")] }]);
        const input = root.querySelector<HTMLInputElement>("input[type=search]")!;
        await act(async () => {
            input.value = "Apple";
            input.dispatchEvent(new Event("input"));
        });
        await settle();
        expect(sequence()).toEqual(["M:Beta", "S:F#now", "S:F#next", "S:F#later"]);
    });
});

describe("filterEntries", () => {
    const entries: BandEntry[] = placeSprints(
        SPRINTS.map((s) => ({ ...s, synced: true })),
        MILESTONES.map((m) => ({ ...m, synced: true })),
        new Map(),
    );
    const ids = (out: BandEntry[]): string[] => out.map((e) => (e.kind === "sprint" ? e.sprint.id : `M:${e.milestone.title}`));

    it("keeps everything with both filters off", () => {
        expect(ids(filterEntries(entries, { hideCompleted: false, hideEmpty: false }, "2026-11-20", new Set(), null))).toEqual(ids(entries));
    });

    it("hides an empty sprint only once it has ended (story #138, D8, G16)", () => {
        const out = filterEntries(entries, { hideCompleted: false, hideEmpty: true }, "2026-11-20", new Set(), null);
        expect(ids(out)).not.toContain("F#past");
        expect(ids(out)).toEqual(expect.arrayContaining(["F#now", "F#next", "F#later"]));
        expect(ids(filterEntries(entries, { hideCompleted: false, hideEmpty: true }, "2026-11-20", new Set(["F#past"]), null))).toContain("F#past");
    });

    it("treats a sprint ending today as not completed", () => {
        const out = filterEntries(entries, { hideCompleted: true, hideEmpty: false }, "2026-11-15", new Set(), null);
        expect(ids(out)).toContain("F#past");
    });

    it("reads a malformed stored value as the defaults", () => {
        expect(readBandFilters(undefined)).toEqual({ hideCompleted: true, hideEmpty: true });
        expect(readBandFilters({ hideCompleted: false, hideEmpty: "no" })).toEqual({ hideCompleted: false, hideEmpty: true });
    });
});
