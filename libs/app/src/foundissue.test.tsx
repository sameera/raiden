// @vitest-environment jsdom
// Epic #312, story #315: typing an issue number in Grooming's search box shows that issue, also
// when the backlog load did not return it.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { BAND_FILTERS, mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { LOOKUP_PAUSE_MS } from "./foundissue.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F", fieldName: "Sprint" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
// Today is Nov 20, 2026: "old" and "past" ended, "now" is current, "later" is ahead.
const SPRINTS = [
    sprint("old", "2026-10-19", "2026-11-01"),
    sprint("past", "2026-11-02", "2026-11-15"),
    sprint("now", "2026-11-16", "2026-11-29"),
    sprint("later", "2026-12-14", "2026-12-27"),
];
const at = (id: string): [string, string, string] => ["P", "F", id];

// #112 and #120 are loaded, with titles that hold no digits, so only their numbers can match. #100 is a closed parent of #120, so it shows as a crumb. #12, #13,
// #14, #15 and #16 are closed, so the load does not return them.
const ISSUES: FakeIssue[] = [
    { n: 112, title: "Loaded now", sprints: [at("now")] },
    { n: 100, state: "CLOSED" },
    { n: 120, title: "Loaded carried", parent: 100, sprints: [at("past")] },
    { n: 12, state: "CLOSED", title: "Old twelve", sprints: [at("now")] },
    { n: 13, state: "CLOSED", title: "No sprint" },
    { n: 14, state: "CLOSED", title: "Unknown sprint", sprints: [at("gone")] },
    { n: 15, state: "CLOSED", title: "Ended empty", sprints: [at("old")] },
    { n: 16, state: "CLOSED", title: "Ended carried", sprints: [at("past")] },
    { n: 17, title: "Open elsewhere", inQuery: false },
];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let writes: string[];
let prefs: PreferenceStore;
let gateway: FakeGitHub;

const wait = (ms: number): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await wait(0);
    }
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = {};
    writes = [];
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (writes.push(k), (stored[k] = v)) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

async function open(options: Partial<FakeOptions> = {}): Promise<void> {
    gateway = fakeGitHub({ issues: ISSUES, sync: { source: SOURCE, sprints: SPRINTS, mayEdit: true }, ...options });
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

const box = (): HTMLInputElement => root.querySelector<HTMLInputElement>("input[aria-label='Filter backlog']")!;
async function input(text: string): Promise<void> {
    await act(async () => {
        box().value = text;
        box().dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function type(text: string): Promise<void> {
    await input(text);
    await wait(LOOKUP_PAUSE_MS + 50);
    await settle();
}
const lookups = (): number[] =>
    gateway.requests
        .filter((r: GitHubRequest) => (r.body as { query?: string } | undefined)?.query?.startsWith("query FoundIssue"))
        .map((r: GitHubRequest) => (r.body as { variables: { number: number } }).variables.number);
const found = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-found"));
const rows = (within: string): string[] => Array.from(root.querySelectorAll<HTMLElement>(`${within} .rd-lb-row, ${within} .rd-lb-found`), (el) => el.dataset.num!);
const band = (id: string): string => `.rd-band[data-sprint="F#${id}"]`;
const carry = (id: string): string => `.rd-carry__sprint[data-sprint="F#${id}"]`;
const bandIds = (): string[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-band[data-sprint]"), (el) => el.dataset.sprint!);

// The fake records GitHub reads in `requests`.
describe("looking up an issue by number", () => {
    it("shows a closed issue the load did not return as a row (315:AC1, 312:G1)", async () => {
        await open();
        await type("13");
        expect(lookups()).toEqual([13]);
        expect(found().map((el) => el.textContent)).toEqual([expect.stringContaining("No sprint")]);
    });

    it("shows an open issue the load did not return as a row (315:AC1, 312:G1)", async () => {
        await open();
        await type("17");
        expect(rows(".rd-sheet")).toContain("17");
    });

    it("waits for a pause, so typing several digits sends one read (312:G1)", async () => {
        await open();
        await input("1");
        await input("13");
        expect(lookups()).toEqual([]);
        await wait(LOOKUP_PAUSE_MS + 50);
        await settle();
        expect(lookups()).toEqual([13]);
    });

    it("sends no read for a number a loaded row has, and keeps the row where it is (315:AC2, 312:G2)", async () => {
        await open();
        await type("112");
        expect(lookups()).toEqual([]);
        expect(found()).toHaveLength(0);
        expect(rows(band("now"))).toEqual(["112"]);
    });

    it("sends no read for a number a parent crumb has (312:G2)", async () => {
        await open();
        await type("#100");
        expect(lookups()).toEqual([]);
        expect(root.querySelector('.rd-lb-crumb[data-num="100"]')).not.toBeNull();
    });

    it("shows the found row beside the loaded matches, first in its band (315:AC5, 312:G3, 312:G5)", async () => {
        await open();
        await type("12");
        expect(lookups()).toEqual([12]);
        expect(rows(band("now"))).toEqual(["12", "112"]);
        expect(rows(".rd-carry")).toEqual(["120"]);
    });

    it("looks up #N and spaced text as the bare number, and nothing for other text (312:G4)", async () => {
        await open();
        await type("  #13 ");
        expect(lookups()).toEqual([13]);
        await type("13a");
        await type("sprint");
        await type("##13");
        expect(lookups()).toEqual([13]);
        expect(found()).toHaveLength(0);
    });

    it("puts an issue with no sprint or an unknown one first in the side sheet (315:AC3, 312:G5)", async () => {
        await open();
        await type("13");
        expect(rows(".rd-sheet")[0]).toBe("13");
        await type("14");
        expect(rows(".rd-sheet")[0]).toBe("14");
        expect(root.querySelector(".rd-sheet__empty")).toBeNull();
    });

    it("places by the saved assignment when no project is linked (315:AC3, 312:G5)", async () => {
        await open({ sync: { source: null, sprints: SPRINTS.map((s) => ({ ...s, origin: "raiden" })), assignments: { "I_acme/widgets#13": "F#now" } } });
        await type("13");
        expect(rows(band("now"))).toEqual(["13"]);
    });

    it("never shows a pull request or a missing number as a row, and offers no retry (312:G6, 312:G16)", async () => {
        await open();
        await type("999");
        expect(lookups()).toEqual([999]);
        expect(found()).toHaveLength(0);
        expect(root.querySelector(".rd-lb-retry")).toBeNull();
        expect(rows(band("now"))).toEqual([]);
    });

    it("reads GitHub only, and sends nothing to Raiden's backend (312:G7)", async () => {
        await open();
        const before: number = gateway.backend.length;
        await type("13");
        expect(gateway.backend.length).toBe(before);
    });
});

describe("a loaded issue in a collapsed place", () => {
    // Epics start closed. #203 is closed, so it shows only as the crumb above #204.
    const NESTED: FakeIssue[] = [
        { n: 200, title: "Sprint epic", issueType: "Epic", sprints: [at("now")] },
        { n: 201, title: "Sprint story", parent: 200, sprints: [at("now")] },
        { n: 202, title: "Sprint sibling", parent: 200, sprints: [at("now")] },
        { n: 203, title: "Closed feature", state: "CLOSED", parent: 200 },
        { n: 204, title: "Deep story", parent: 203, sprints: [at("now")] },
        { n: 210, title: "Sheet epic", issueType: "Epic" },
        { n: 211, title: "Sheet story", parent: 210 },
        { n: 100, title: "Carried parent", state: "CLOSED" },
        { n: 120, title: "Carried story", parent: 100, sprints: [at("past")] },
    ];
    const toggle = (within: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`${within} .rd-lb-toggle`)!;

    it("shows the row under a closed epic, in a band or the side sheet, with no read (315:AC2, 312:G1, 312:G2)", async () => {
        await open({ issues: NESTED });
        expect(rows(band("now"))).toEqual(["200"]);
        await type("201");
        expect(rows(band("now"))).toEqual(["200", "201"]);
        await type("211");
        expect(rows(".rd-sheet")).toEqual(["210", "211"]);
        expect(lookups()).toEqual([]);
        expect(found()).toHaveLength(0);
    });

    it("shows the crumb under a closed epic (312:G2)", async () => {
        await open({ issues: NESTED });
        await type("203");
        expect(root.querySelector(`${band("now")} .rd-lb-crumb[data-num="203"]`)).not.toBeNull();
        expect(lookups()).toEqual([]);
    });

    it("keeps the epic as the lead left it, closed or open (312:G2)", async () => {
        await open({ issues: NESTED });
        await type("201");
        expect(toggle(band("now")).getAttribute("aria-expanded")).toBe("false");
        await type("");
        expect(rows(band("now"))).toEqual(["200"]);
        await act(async () => toggle(band("now")).click());
        const opened: string[] = rows(band("now"));
        expect(opened).toContain("202");
        await type("201");
        await type("");
        expect(rows(band("now"))).toEqual(opened);
    });

    it("shows a row or a crumb in the collapsed carry-over band, and saves nothing (315:AC2, 312:G1, 312:G2)", async () => {
        await open({ issues: NESTED });
        await act(async () => root.querySelector<HTMLButtonElement>("[data-carry-toggle]")!.click());
        writes = [];
        await type("120");
        expect(rows(carry("past"))).toEqual(["120"]);
        await type("100");
        expect(root.querySelector(`${carry("past")} .rd-lb-crumb[data-num="100"]`)).not.toBeNull();
        await type("201");
        expect(root.querySelector(carry("past"))).toBeNull();
        await type("");
        expect(root.querySelector(carry("past"))).toBeNull();
        expect(lookups()).toEqual([]);
        expect(writes).toEqual([]);
    });
});

describe("hidden bands", () => {
    it("shows an ended, empty sprint's band while it holds the found row, then hides it (315:AC4, 312:G8, 312:G12)", async () => {
        await open();
        expect(bandIds()).not.toContain("F#old");
        await type("15");
        expect(rows(band("old"))).toEqual(["15"]);
        await type("");
        expect(bandIds()).not.toContain("F#old");
        expect(found()).toHaveLength(0);
    });

    it("shows the found row first in a carried sprint, also while the carry-over band is collapsed (315:AC4, 312:G8)", async () => {
        await open();
        await type("16");
        expect(rows(carry("past"))).toEqual(["16"]);
        await input("");
        await act(async () => root.querySelector<HTMLButtonElement>("[data-carry-toggle]")!.click());
        writes = [];
        await type("16");
        expect(rows(carry("past"))).toEqual(["16"]);
        await type("");
        expect(root.querySelector(carry("past"))).toBeNull();
        expect(writes).toEqual([]);
    });

    it("never changes the saved hide switches (315:AC4, 312:G9)", async () => {
        await open();
        writes = [];
        await type("15");
        await type("");
        expect(writes).not.toContain(BAND_FILTERS);
    });
});

describe("a found row stays out of the backlog", () => {
    it("cannot be dragged or moved by keyboard, has no menu and writes nothing (312:G10)", async () => {
        await open();
        await type("12");
        const row: HTMLElement = found()[0]!;
        const before: number = gateway.backend.length;
        expect(row.getAttribute("draggable")).toBeNull();
        expect(row.querySelector("[draggable=true], [aria-haspopup]")).toBeNull();
        expect(row.querySelector("a")!.getAttribute("draggable")).toBe("false");
        for (const shiftKey of [false, true]) {
            await act(async () => void row.querySelector("a")!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey, bubbles: true })));
        }
        await settle();
        expect(rows(band("now"))).toEqual(["12", "112"]);
        expect(gateway.backend.length).toBe(before);
    });

    it("changes no count, progress or saved backlog (312:G11)", async () => {
        await open();
        const count = (): string => root.querySelector(".rd-panel__sub")!.textContent!;
        const progress = (): string | null | undefined => root.querySelector(".rd-progress__legend")?.textContent;
        const carried = (): string => root.querySelector("[data-carry-count]")!.textContent!;
        const was = [count(), progress()];
        await type("12");
        expect([count(), progress()]).toEqual(was);
        await type("16");
        expect(count()).toBe(was[0]);
        expect(carried()).toBe("0");
        expect(gateway.backend.filter((r: GitHubRequest) => r.path === "/grooming/order")).toHaveLength(0);
    });

    it("goes when the text is changed or cleared, and is read again when typed again (312:G12)", async () => {
        await open();
        await type("13");
        await input("14");
        expect(found()).toHaveLength(0);
        await input("13");
        expect(found()).toHaveLength(0);
        await type("13");
        await input("");
        expect(found()).toHaveLength(0);
        await type("13");
        expect(lookups().filter((n) => n === 13).length).toBeGreaterThan(1);
    });

    it("drops an answer that arrives after the text changed (312:G12)", async () => {
        let release: () => void = () => {};
        const held: Promise<void> = new Promise((r) => (release = r));
        await open({
            override: async (_: number, request: GitHubRequest): Promise<GitHubResult | undefined> => {
                if ((request.body as { variables?: { number?: number } } | undefined)?.variables?.number === 13) {
                    await held;
                }
                return undefined;
            },
        });
        await type("13");
        await type("14");
        await act(async () => release());
        await settle();
        expect(found().map((el) => el.dataset.num)).toEqual(["14"]);
    });
});

describe("existing behaviour", () => {
    it("starts no lookup until the backlog load and sync have succeeded (312:G21)", async () => {
        await open({
            override: async (_: number, request: GitHubRequest): Promise<GitHubResult | undefined> =>
                (request.body as { query?: string } | undefined)?.query?.startsWith("query Backlog") ? { ok: false, kind: "network" } : undefined,
        });
        await type("13");
        expect(lookups()).toEqual([]);
    });

    it("shows every loaded issue exactly once, with a found issue beside them (312:G22)", async () => {
        await open();
        const loaded: string[] = Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-row"), (el) => el.dataset.num!).sort();
        expect(loaded).toEqual(["112", "120"]);
        await type("12");
        await type("");
        expect(Array.from(root.querySelectorAll<HTMLElement>(".rd-lb-row"), (el) => el.dataset.num!).sort()).toEqual(loaded);
        expect(found()).toHaveLength(0);
    });

    it("forgets the filter and the found issue when the lead leaves Grooming (312:G23)", async () => {
        await open();
        await type("13");
        unmount!();
        unmount = undefined;
        writes = [];
        await open();
        expect(box().value).toBe("");
        expect(found()).toHaveLength(0);
        expect(Object.values(stored).map((v) => JSON.stringify(v)).join()).not.toContain("No sprint");
    });
});
