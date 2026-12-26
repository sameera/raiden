// @vitest-environment jsdom
// The Active Sprint page with no current sprint, or with an empty one (epic #414, story #417).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const NEXT = { number: 3, start: "2026-12-01", end: "2026-12-14" };
const old = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 2, ...extra });
const between = (extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [PAST, NEXT], issues: [old(11)], ...extra });
const MESSAGE: string = "There is no current sprint. The next sprint, Sprint 3, starts Dec 1.";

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
const click = (label: string): Promise<void> => act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label)!.click());
const signedIn = (): SignInController => createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });

async function open(gateway: FakeSprintGitHub): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn: signedIn(), gateway, repo: createRepoStore(WIDGETS) });
    });
    await settle();
    await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === "Active Sprint")!.click());
    await settle();
}

const page = (): HTMLElement => root.querySelector<HTMLElement>(".rd-active")!;
const text = (): string => page().textContent ?? "";
const title = (): string => page().querySelector("h1")!.textContent!;
const rows = (): number[] => [...page().querySelectorAll<HTMLElement>(".rd-lb-row")].map((r) => Number(r.dataset.num));
const row = (num: number): HTMLElement => page().querySelector<HTMLElement>(`.rd-lb-row[data-num="${num}"]`)!;
const notes = (): string[] => [...page().querySelectorAll(".rd-lb-unreadable")].map((n) => n.textContent!);

describe("no current sprint with carried issues", () => {
    it.each<[string, Partial<FakeWorld>]>([
        ["project sprints", {}],
        ["Raiden sprints", { linked: false, sprints: [{ ...PAST, origin: "raiden" }, { ...NEXT, origin: "raiden" }], assignments: [[11, 2]] }],
    ])("says so, names the next sprint and lists them with their updates, from %s (414:G19)", async (_, extra) => {
        await open(fakeSprintGitHub(between({ updates: { 11: { day: "2026-11-19", entries: [{ login: "ada", words: "Still on it" }] } }, ...extra })));
        expect(title()).toBe("Active Sprint");
        expect(text()).toContain(MESSAGE);
        expect(rows()).toEqual([11]);
        expect(row(11).textContent).toContain("Carried over from Sprint 2");
        expect(row(11).textContent).toContain("Still on it");
        expect(row(11).querySelector(".rd-active__badge")).not.toBeNull();
    });

    it("says that no next sprint is planned (414:G19)", async () => {
        await open(fakeSprintGitHub(between({ sprints: [PAST] })));
        expect(text()).toContain("There is no current sprint. No next sprint is planned.");
        expect(rows()).toEqual([11]);
    });

    it("names the ended sprint in the issue sheet (414:G18)", async () => {
        await open(fakeSprintGitHub(between()));
        await act(() => void row(11).querySelector<HTMLAnchorElement>("a.rd-ref")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
        await settle();
        await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-issue-sheet [role=\"tab\"]")].find((t) => t.textContent!.startsWith("Planning"))!.click());
        const sheet: string = root.querySelector(".rd-issue-sheet")!.textContent!;
        expect(sheet).toContain("Sprint 2");
        expect(sheet).not.toContain("Sprint 3");
    });

    it.each<[string, string, (operation: string, issues: string[] | undefined) => boolean, string]>([
        ["updates", "/updates/read", (operation, issues) => operation === "/updates/read" && !!issues?.length, "The updates are missing, because Raiden could not read them."],
        ["pull requests", "ActiveSprintPulls", (operation) => operation === "ActiveSprintPulls", "In review may be missing, because Raiden could not read the pull requests."],
    ])("keeps the list when %s cannot be read, and Try again reads only them (414:G22)", async (_, again, breaks, note) => {
        let broken: boolean = true;
        const gateway = fakeSprintGitHub(between({
            fail: (request, operation) => (broken && breaks(operation, (request.body as { issues?: string[] }).issues) ? { ok: false, kind: "rate-limit" } : undefined),
        }));
        await open(gateway);
        expect(text()).toContain(MESSAGE);
        expect(text()).toContain(note);
        expect(rows()).toEqual([11]);
        const before: number = gateway.operations.length;
        broken = false;
        await click("Try again");
        await settle();
        expect(gateway.operations.slice(before)).toEqual([again]);
        expect(text()).not.toContain(note);
    });

    it("counts hidden issues of ended sprints in their note (414:G22, 414:G7)", async () => {
        await open(fakeSprintGitHub(between({ issues: [old(11), old(12, { hidden: true })] })));
        expect(notes()).toEqual(["1 issue from ended sprints is not shown, because GitHub did not show it to you. It may be closed."]);
        expect(rows()).toEqual([11]);
    });

    it("names the repositories whose updates are not shown (414:G22)", async () => {
        await open(fakeSprintGitHub(between({ issues: [old(11), old(12, { repo: "acme/other" })], notMemberOf: ["acme/other"] })));
        expect(notes()).toEqual([`Updates from acme/other are not shown. ${NOT_A_MEMBER}`]);
        expect(rows()).toEqual([11, 12]);
    });

    it.each<[string, GitHubResult, string]>([
        ["GitHub's limit is reached", { ok: false, kind: "rate-limit" }, "GitHub's rate limit was reached."],
        ["the project cannot be read", { ok: true, status: 200, body: { data: { node: null } } }, "project"],
    ])("shows one cause and Try again with no issue when %s (414:G6)", async (_, answer, cause) => {
        let broken: boolean = true;
        await open(fakeSprintGitHub(between({ fail: (_request, operation) => (broken && operation === "ActiveSprintItems" ? answer : undefined) })));
        expect(text()).toContain(cause);
        expect(text()).not.toContain("no current sprint");
        expect(rows()).toEqual([]);
        expect(page().querySelectorAll("button")).toHaveLength(1);
        broken = false;
        await click("Try again");
        await settle();
        expect(rows()).toEqual([11]);
    });
});

describe("no current sprint with no carried issue", () => {
    it.each<[string, Partial<FakeWorld>]>([
        ["no sprint has ended", { sprints: [NEXT], issues: [] }],
        ["the ended sprint holds only closed issues", { issues: [old(11, { state: "CLOSED" })] }],
    ])("shows the message and no list when %s (414:G20)", async (_, extra) => {
        await open(fakeSprintGitHub(between(extra)));
        expect([...page().querySelectorAll(".rd-page__placeholder")].map((e) => e.textContent)).toEqual([MESSAGE]);
        expect(page().querySelector(".rd-lb-list")).toBeNull();
        expect(page().querySelector("button")).toBeNull();
        expect(notes()).toEqual([]);
    });
});

describe("a current sprint with no issues", () => {
    it("lists the carried issues and does not say there are none to show (414:G21)", async () => {
        await open(fakeSprintGitHub(between({ sprints: [NOW, PAST] })));
        expect(title()).toBe("Sprint 1 · Nov 16 – Nov 29");
        expect(rows()).toEqual([11]);
        expect(text()).not.toContain("No issues to show");
        expect(text()).not.toContain("no current sprint");
    });
});
