// @vitest-environment jsdom
// The Active Sprint page's epic groups and updates (epic #363, story #385).
import { act } from "preact/test-utils";
import { stale } from "./activelist.tsx";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
// An epic outside the sprint, closed, with one story in it and one that is not.
const EPIC: FakeIssue = { number: 5, iteration: null, state: "CLOSED", issueType: "Epic", title: "Old epic" };
const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({
    linked: true,
    sprints: [NOW],
    issues: [EPIC, issue(11, { parent: 5 }), issue(12, { parent: 5 }), { number: 13, iteration: null, parent: 5 }, issue(20, { labels: ["epic"] }), issue(21, { parent: 20 }), issue(30)],
    ...extra,
});
const said = (words: string, day: string = "2026-11-19", login: string = "ada"): FakeUpdates => ({ day, entries: [{ login, words }] });

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
const prefs: PreferenceStore = { get: async (key) => stored[key], set: async (key, value) => void (stored[key] = value) };

beforeEach(() => {
    stored = {};
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});

const settle = async (): Promise<void> => {
    for (let i = 0; i < 16; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};
const nav = (label: string): Promise<void> => act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === label)!.click());
const click = (label: string): Promise<void> => act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());

function controller(): { signIn: SignInController; end: () => void } {
    let login: string | null = "ada";
    const signIn = createSignInController({ status: async () => login, signIn: async () => ({ login: "ada" }) });
    return { signIn, end: () => ((login = null), signIn.check()) };
}

async function open(gateway: FakeSprintGitHub, repo: RepoStore = createRepoStore(WIDGETS), signIn: SignInController = controller().signIn): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn, gateway, repo });
    });
    await settle();
    await nav("Active Sprint");
    await settle();
}

const groups = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".rd-active__group")];
const group = (epic: number | "none"): HTMLElement => root.querySelector<HTMLElement>(`.rd-active__group[data-epic="${epic}"]`)!;
const head = (epic: number | "none"): HTMLElement => group(epic).querySelector<HTMLElement>(".rd-active__head")!;
const row = (num: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-active .rd-lb-row[data-num="${num}"]`)!;
const rowsOf = (epic: number | "none"): number[] => [...group(epic).querySelectorAll<HTMLElement>(".rd-lb-row")].map((r) => Number(r.dataset.num));
const text = (): string => root.querySelector(".rd-active")!.textContent ?? "";
const updateRequests = (gateway: FakeSprintGitHub): GitHubRequest[] => gateway.requests.filter((_, at) => gateway.operations[at] === "/updates/read");
const failing = (operationName: string, when: () => boolean): FakeWorld["fail"] => (_, operation) => (when() && operation === operationName ? { ok: false, kind: "rate-limit" } : undefined);

describe("epic groups", () => {
    it("shares initiative headers across adjacent epics and sorts standalone initiatives by status", async () => {
        const issues = [
            issue(361, { issueType: "Initiative" }),
            issue(362, { issueType: "Epic", parent: 361 }),
            issue(363, { issueType: "Epic", parent: 361 }),
            issue(364, { issueType: "Epic", parent: 361, state: "CLOSED" }),
            issue(360, { labels: ["initiative", "in-progress"] }),
        ];
        await open(fakeSprintGitHub(world({ issues, updates: { 361: said("initiative update") } })));
        expect(groups().map((g) => g.dataset.epic)).toEqual(["362", "363", "360", "364"]);
        expect(groups().map((g) => g.querySelector(".rd-lb-head")?.textContent?.includes("Issue 361"))).toEqual([true, undefined, undefined, true]);
        expect(text().split("initiative update")).toHaveLength(2);
    });

    it("heads each group with the nearest epic, in status order, and ends with the issues that have none (363:G11, 363:G12, 363:G15)", async () => {
        await open(fakeSprintGitHub(world()));
        expect(groups().map((g) => g.dataset.epic)).toEqual(["20", "5", "none"]);
        expect(head(5).textContent).toContain("Old epic");
        expect(rowsOf(5)).toEqual([11, 12]);
        expect(rowsOf(20)).toEqual([21]);
        expect(head("none").textContent).toContain("Issues with no epic");
        expect(rowsOf("none")).toEqual([30]);
        expect(row(13)).toBeNull();
    });

    it("walks past an issue that is not an epic, to an epic in another repository (363:G11)", async () => {
        const issues: FakeIssue[] = [{ number: 4, iteration: null, labels: ["Epic"], repo: "acme/gadgets" }, { number: 6, iteration: null, parent: 4 }, issue(11, { parent: 6 })];
        await open(fakeSprintGitHub(world({ issues })));
        expect(rowsOf(4)).toEqual([11]);
    });

    it("shows an epic in the sprint once, as a heading with its own update and never as a row (363:G13)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 20: said("epic words") } })));
        expect(row(20)).toBeNull();
        expect([...root.querySelectorAll(".rd-active a.rd-ref")].filter((a) => a.textContent!.includes("Issue 20")).length).toBe(1);
        expect(group(20).querySelector(".rd-active__own")!.textContent).toContain("epic words");
    });

    it("shows the update of an epic outside the sprint on its heading, and asks for no other issue outside it (408:G1, 363:G32)", async () => {
        const gateway = fakeSprintGitHub(world({ updates: { 5: said("outside words") } }));
        await open(gateway);
        expect(group(5).querySelector(".rd-active__own")!.textContent).toContain("outside words");
        const body = updateRequests(gateway).map((r) => r.body as { issues: string[] });
        expect(body.flatMap((b) => b.issues).sort()).toEqual(["I_11", "I_12", "I_20", "I_21", "I_30", "I_5"]);
    });

    it("leaves out an epic GitHub will not show and keeps the list (363:G7)", async () => {
        const gateway = fakeSprintGitHub(world({ issues: [{ ...EPIC, hidden: true }, issue(11, { parent: 5 })] }));
        await open(gateway);
        expect(rowsOf("none")).toEqual([11]);
        expect(text()).not.toContain("not shown");
    });

    it("shows the cause and no issue when the epics cannot be read (363:G6)", async () => {
        await open(fakeSprintGitHub(world({ fail: failing("Ancestors", () => true) })));
        expect(text()).toContain("GitHub's rate limit was reached.");
        expect(root.querySelectorAll(".rd-active .rd-lb-row").length).toBe(0);
    });

    it("lists an epic of a list longer than GitHub's search limit (363:G3)", async () => {
        const many: FakeIssue[] = Array.from({ length: 1100 }, (_, n) => issue(100 + n, { parent: 5 }));
        await open(fakeSprintGitHub(world({ issues: [EPIC, ...many] })));
        expect(rowsOf(5).length).toBe(1100);
        // Drawing 1,100 rows takes over 15 seconds on a busy machine.
    }, 60000);
});

describe("updates on a row", () => {
    const WORDS: string = "  Two  spaces\n\n<b>bold</b> [link](http://e.example) https://e.example <img src=x onerror=alert(1)>  ";

    it("shows the latest words exactly as saved, the day, each engineer and the Blocked mark (363:G16)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 11: { day: "2026-11-19", entries: [{ login: "ada", words: WORDS, blocked: true }, { login: "bob", words: "Bob's" }] } } })));
        const entries = [...row(11).querySelectorAll(".rd-active__entry")];
        expect(row(11).textContent).toContain("Nov 19");
        expect(entries.map((e) => e.querySelector(".rd-active__who")!.textContent)).toEqual(["ada", "bob"]);
        expect(entries.map((e) => e.querySelector(".rd-active__words")!.textContent)).toEqual([WORDS, "Bob's"]);
        expect(entries[0]!.textContent).toContain("Blocked");
        expect(entries[1]!.textContent).not.toContain("Blocked");
    });

    it("shows the words as plain text, with no element or link made from them (363:G17)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 11: said(WORDS) } })));
        const words = row(11).querySelector(".rd-active__words")!;
        expect(words.children.length).toBe(0);
        expect(row(11).querySelectorAll("img, b").length).toBe(0);
        expect(row(11).querySelectorAll("a").length).toBe(1);
    });

    it("says No change and shows the last change with its day (363:G19)", async () => {
        const update: FakeUpdates = { day: "2026-11-19", entries: [{ login: "ada", noChange: true }], lastChange: { day: "2026-11-17", entries: [{ login: "bob", words: "Built it" }] } };
        await open(fakeSprintGitHub(world({ updates: { 11: update } })));
        const shown: string = row(11).textContent!;
        for (const want of ["No change", "Nov 19", "Nov 17", "bob", "Built it"]) {
            expect(shown).toContain(want);
        }
        expect(shown).not.toContain("No change has been reported");
    });

    it("says that no change has been reported when there is none (363:G20)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 11: { day: "2026-11-19", entries: [{ login: "ada", noChange: true }] } } })));
        expect(row(11).textContent).toContain("No change has been reported");
    });

    it("says No updates yet only for an issue a successful read returned nothing for (363:G21)", async () => {
        let release: () => void = () => undefined;
        const gateway = fakeSprintGitHub(world({ updates: { 11: said("words") } }));
        gateway.world.fail = (_, operation) => (operation === "/updates/read" ? new Promise<GitHubResult>((r) => (release = () => r({ ok: true, status: 200, body: { issues: [] } }))) : undefined);
        await open(gateway);
        expect(row(11)).not.toBeNull();
        expect(text()).not.toContain("No updates yet");
        await act(async () => release());
        await settle();
        expect(row(30).textContent).toContain("No updates yet");
    });

    it("keeps the issues when updates cannot be read, says they are missing and reads only them again (363:G22)", async () => {
        let broken: boolean = true;
        const gateway = fakeSprintGitHub(world({ updates: { 11: said("words") }, fail: failing("/updates/read", () => broken) }));
        await open(gateway);
        expect(rowsOf(5)).toEqual([11, 12]);
        expect(text()).toContain("The updates are missing");
        expect(text()).not.toContain("No updates since");
        expect(text()).not.toContain("No updates yet");
        const before: number = gateway.requests.length;
        broken = false;
        await click("Try again");
        await settle();
        expect(gateway.requests.slice(before).map((r) => r.path)).toEqual(["/updates/read"]);
        expect(row(11).textContent).toContain("words");
        expect(text()).not.toContain("The updates are missing");
    });

    it("counts an answer it cannot read as missing updates (363:G21, 363:G22)", async () => {
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "/updates/read" ? { ok: true, status: 200, body: { issues: [{ issue: "I_11" }] } } : undefined) })));
        expect(text()).toContain("The updates are missing");
        expect(text()).not.toContain("No updates since");
        expect(text()).not.toContain("No updates yet");
    });

    it("sends the lead's date and no title, in batches of 50 for each repository (363:G18, 363:G42)", async () => {
        const issues: FakeIssue[] = [...Array.from({ length: 120 }, (_, n) => issue(100 + n, { title: "A secret title" })), issue(500, { repo: "acme/gadgets", title: "A secret title" })];
        const gateway = fakeSprintGitHub(world({ issues }));
        await open(gateway);
        const bodies = updateRequests(gateway).map((r) => r.body as { owner: string; name: string; issues: string[]; today: string });
        expect(bodies.map((b) => [b.name, b.issues.length])).toEqual([["widgets", 50], ["widgets", 50], ["widgets", 20], ["gadgets", 1]]);
        expect(bodies.every((b) => b.owner === "acme" && b.today === "2026-11-20" && Object.keys(b).length === 4)).toBe(true);
        expect(JSON.stringify(gateway.requests.filter((r) => r.to === "backend"))).not.toContain("secret title");
    });

    it("shows no updates at all when one request of several fails (363:G22)", async () => {
        const issues: FakeIssue[] = Array.from({ length: 60 }, (_, n) => issue(100 + n));
        const gateway = fakeSprintGitHub(world({ issues, updates: { 100: said("first batch") }, fail: (r, operation) => (operation === "/updates/read" && (r.body as { issues: string[] }).issues.length === 10 ? { ok: false, kind: "other" } : undefined) }));
        await open(gateway);
        expect(text()).toContain("The updates are missing");
        expect(text()).not.toContain("No updates since");
        expect(text()).not.toContain("first batch");
    });

    it("sends GitHub no write", async () => {
        const gateway = fakeSprintGitHub(world({ updates: { 11: said("words") } }));
        await open(gateway);
        await click("Collapse epic #5");
        expect(gateway.requests.filter((r) => r.to !== "backend").every((r) => JSON.stringify(r.body).includes("\"query\":\"query "))).toBe(true);
    });
});

describe("a collapsed group", () => {
    const updates: Record<number, FakeUpdates> = { 11: said("older", "2026-11-18", "bob"), 12: said("newest words", "2026-11-19", "cy"), 30: said("elsewhere", "2026-11-20") };

    it("hides its rows and shows their most recent update with number, engineer and day (363:G23)", async () => {
        await open(fakeSprintGitHub(world({ updates })));
        await click("Collapse epic #5");
        expect(rowsOf(5)).toEqual([]);
        const pick: string = group(5).querySelector(".rd-active__pick")!.textContent!;
        for (const want of ["#12", "cy", "Nov 19", "newest words"]) {
            expect(pick).toContain(want);
        }
        await click("Expand epic #5");
        expect(rowsOf(5)).toEqual([11, 12]);
        expect(group(5).querySelector(".rd-active__pick")).toBeNull();
    });

    it("says nothing about its rows when they have no update (408:G9)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 20: said("the epic's own") } })));
        await click("Collapse epic #20");
        expect(group(20).querySelector(".rd-active__pick")).toBeNull();
        expect(group(20).querySelector(".rd-active__own")!.textContent).toContain("the epic's own");
    });

    it("has no control on an epic with no rows (363:G23)", async () => {
        await open(fakeSprintGitHub(world({ issues: [issue(20, { labels: ["epic"] })] })));
        expect(head(20).querySelector("button")).toBeNull();
    });
});

describe("updates are fresh and private", () => {
    it("drops an updates answer for an earlier repository (363:G37)", async () => {
        let release: (r: GitHubResult) => void = () => undefined;
        let slow: boolean = true;
        const gateway = fakeSprintGitHub(world({ fail: (_, operation) => (slow && operation === "/updates/read" ? new Promise<GitHubResult>((r) => (release = r)) : undefined) }));
        const repo = createRepoStore(WIDGETS);
        await open(gateway, repo);
        const late = release;
        slow = false;
        gateway.world.updates = { 11: said("fresh words") };
        await act(() => repo.set(GADGETS));
        await settle();
        await act(async () => late({ ok: true, status: 200, body: { issues: [{ issue: "I_11", day: "2026-11-19", entries: [{ login: "old", words: "stale words", blocked: false, noChange: false }] }] } }));
        await settle();
        expect(text()).not.toContain("stale words");
    });

    it("leaves no words or name on the screen or in browser storage after sign-out (363:G33, 363:G39)", async () => {
        const auth = controller();
        await open(fakeSprintGitHub(world({ updates: { 11: said("private words", "2026-11-19", "private-engineer") } })), undefined, auth.signIn);
        expect(root.textContent).toContain("private words");
        const kept = (): string => JSON.stringify(stored) + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
        expect(kept()).not.toContain("private words");
        await act(async () => auth.end());
        await settle();
        expect(root.textContent).not.toContain("private words");
        expect(root.textContent).not.toContain("private-engineer");
        expect(kept()).not.toContain("private");
    });
});

describe("save times (#392)", () => {
    it("excludes the weekend across a clock change and allows exactly 26 weekday hours", () => {
        const friday = new Date(2026, 9, 30, 10).getTime();
        const monday = new Date(2026, 10, 2, 12).getTime();
        expect(stale(friday, monday)).toBe(false);
        expect(stale(friday, monday + 1)).toBe(true);
    });

    it("uses the latest engineer's save, including no change, and keeps the last change", async () => {
        const old = { login: "ada", noChange: true, savedAt: new Date(2026, 10, 19, 9, 15).toISOString() };
        const fresh = { login: "bob", noChange: true, savedAt: new Date(2026, 10, 19, 10).toISOString() };
        const update = { day: "2026-11-19", entries: [old], lastChange: said("Built it", "2026-11-17") };
        // None of these has an epic above it, so each is still asked for updates (epic #408, D4).
        await open(fakeSprintGitHub(world({
            issues: [issue(11), issue(12, { state: "CLOSED" }), issue(13), issue(14), issue(15)],
            updates: { 11: update, 12: update, 13: { ...update, entries: [fresh, old] }, 14: said("legacy", "2026-11-18"), 15: said("recent") },
        })));
        for (const want of ["No updates since Nov 19, 9:15 AM", "Last update", "No change", "Last change", "Built it"]) {
            expect(row(11).textContent).toContain(want);
        }
        expect(row(12).textContent).not.toContain("No updates since");
        expect(row(13).textContent).not.toContain("No updates since");
        expect(row(13).textContent).toContain("Nov 19, 10:00 AM");
        expect(row(14).querySelector(".rd-active__blocked")?.textContent).toBe("No updates since Nov 18");
        expect(row(15).textContent).not.toContain("No updates since");
    });
});
