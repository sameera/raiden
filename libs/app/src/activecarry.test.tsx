// @vitest-environment jsdom
// The issues carried over from ended sprints on the Active Sprint page (epic #414, story #415).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
const old = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => issue(number, { iteration: 2, ...extra });
const EPIC: FakeIssue = { number: 5, iteration: null, issueType: "Epic", title: "Split epic" };
const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({
    linked: true,
    sprints: [NOW, PAST],
    issues: [EPIC, old(11, { parent: 5 }), issue(12, { parent: 5 }), old(13, { state: "CLOSED", parent: 5 })],
    ...extra,
});
const said = (words: string, day: string = "2026-11-19"): FakeUpdates => ({ day, entries: [{ login: "ada", words }] });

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

const signedIn = (): SignInController => createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });

async function open(gateway: FakeSprintGitHub, repo: RepoStore = createRepoStore(WIDGETS)): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn: signedIn(), gateway, repo });
    });
    await settle();
    await nav("Active Sprint");
    await settle();
}

const group = (epic: number | "none"): HTMLElement => root.querySelector<HTMLElement>(`.rd-active__group[data-epic="${epic}"]`)!;
const head = (epic: number): HTMLElement => group(epic).querySelector<HTMLElement>(".rd-active__head")!;
const rows = (): number[] => [...root.querySelectorAll<HTMLElement>(".rd-active .rd-lb-row")].map((r) => Number(r.dataset.num));
const row = (num: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-active .rd-lb-row[data-num="${num}"]`)!;
const own = (epic: number): string => group(epic).querySelector(".rd-active__own")?.textContent ?? "";
const text = (): string => root.querySelector(".rd-active")!.textContent ?? "";
const updateRequests = (gateway: FakeSprintGitHub): GitHubRequest[] => gateway.requests.filter((_, at) => gateway.operations[at] === "/updates/read");
const failing = (operationName: string, when: () => boolean): FakeWorld["fail"] => (_, operation) => (when() && operation === operationName ? { ok: false, kind: "rate-limit" } : undefined);

describe("a carried issue on the page", () => {
    it("is listed once under its epic, carried above current (414:G9, 414:G3, 473:AC1, 473:AC3)", async () => {
        await open(fakeSprintGitHub(world()));
        expect([...root.querySelectorAll<HTMLElement>(".rd-active__group")].map((g) => g.dataset.epic)).toEqual(["5", "5"]);
        expect(rows()).toEqual([11, 12]);
    });

    it("gets its badge as a current issue does (414:G10)", async () => {
        const variants: Partial<FakeIssue>[] = [{}, { labels: ["needs-design"] }, { labels: ["in-progress"] }, { pulls: [{ draft: false }] }, { pulls: [{ draft: true }] }];
        const issues: FakeIssue[] = variants.flatMap((extra, at) => [issue(10 + at, extra), old(20 + at, extra)]);
        await open(fakeSprintGitHub(world({ issues })));
        const badge = (num: number): string => row(num).querySelector(".rd-active__badge")!.textContent!;
        variants.forEach((_, at) => expect(badge(20 + at), `variant ${at}`).toBe(badge(10 + at)));
    });

    it("shows its latest updates and last change as a current issue does (414:G11)", async () => {
        const update: FakeUpdates = { day: "2026-11-19", entries: [{ login: "ada", noChange: true }], lastChange: { day: "2026-11-18", entries: [{ login: "ada", words: "Wired it up" }] } };
        await open(fakeSprintGitHub(world({ issues: [issue(11), old(21)], updates: { 11: update, 21: update } })));
        const shown = (num: number): string => row(num).querySelector(".rd-active__update")!.textContent!;
        expect(shown(21)).toContain("Wired it up");
        expect(shown(21)).toBe(shown(11));
    });

    it("is asked for an update when it is an epic, an initiative or has no epic, and not under an epic (414:G12, 414:G29)", async () => {
        const issues: FakeIssue[] = [
            old(1, { issueType: "Initiative" }),
            old(2, { issueType: "Epic", parent: 1 }),
            old(3, { parent: 2 }),
            old(4),
            old(6, { issueType: "Initiative" }),
        ];
        await open(fakeSprintGitHub(world({ issues })));
        expect(group(2).querySelector(".rd-lb-head")!.textContent).toContain("No updates yet");
        expect(own(2)).toContain("No updates yet");
        expect(own(6)).toContain("No updates yet");
        expect(row(4).textContent).toContain("No updates yet");
        expect(row(3).textContent).not.toContain("No updates");
    });

    it("is told it is late by the same rule, unless it is under an epic (414:G12, 414:G29)", async () => {
        const late: FakeUpdates = said("Stuck", "2026-11-10");
        const issues: FakeIssue[] = [old(2, { issueType: "Epic" }), old(3, { parent: 2 }), old(4)];
        await open(fakeSprintGitHub(world({ issues, updates: { 2: late, 3: late, 4: late } })));
        expect(own(2)).toContain("No updates since");
        expect(row(4).textContent).toContain("No updates since");
        expect(row(3).textContent).toContain("Stuck");
        expect(row(3).textContent).not.toContain("No updates since");
    });

    it("heads its own group once when it is an epic, even with no rows (414:G13)", async () => {
        await open(fakeSprintGitHub(world({ issues: [old(2, { issueType: "Epic", title: "Lone" })] })));
        expect(root.querySelectorAll(".rd-active__group")).toHaveLength(1);
        expect(head(2).textContent).toContain("Lone");
        expect(rows()).toEqual([]);
        expect(text()).not.toContain("No issues to show");
    });

    it("is listed with a current sprint that has no issues (414:G1)", async () => {
        await open(fakeSprintGitHub(world({ issues: [old(21)] })));
        expect(rows()).toEqual([21]);
        expect(text()).not.toContain("No issues to show");
    });

    it("is named with its own sprint in the issue sheet, not the current one", async () => {
        await open(fakeSprintGitHub(world()));
        await act(() => void row(11).querySelector<HTMLAnchorElement>("a.rd-ref")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
        await settle();
        await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-issue-sheet [role=\"tab\"]")].find((t) => t.textContent!.startsWith("Planning"))!.click());
        const sheet: string = root.querySelector(".rd-issue-sheet")!.textContent!;
        expect(sheet).toContain("Sprint 2");
        expect(sheet).not.toContain("Sprint 1");
    });
});

describe("the notes and failures with carried issues", () => {
    it("shows the cause and Try again with no issue when the carried read fails, then reads everything (414:G6, 414:G24)", async () => {
        let broken: boolean = true;
        const gateway = fakeSprintGitHub(world({
            fail: (request, operation) => (broken && operation === "ActiveSprintItems" && (request.body as { variables?: { filter?: string } }).variables?.filter === "is:open is:issue" ? { ok: false, kind: "rate-limit" } : undefined),
        }));
        await open(gateway);
        expect(text()).toContain("GitHub's rate limit was reached.");
        expect(rows()).toEqual([]);
        expect(root.querySelectorAll(".rd-active button")).toHaveLength(1);
        broken = false;
        await click("Try again");
        await settle();
        expect(rows()).toEqual([11, 12]);
    });

    it("shows no issue and no sprint to a person who is not a member (414:G23)", async () => {
        await open(fakeSprintGitHub(world({ notMemberOf: ["acme/widgets"] })));
        expect(rows()).toEqual([]);
        expect(text()).not.toContain("Sprint 1");
        expect(root.querySelector(".rd-lb-unreadable")).toBeNull();
    });

    it("counts hidden issues of ended sprints in their own note, which says they may be closed (414:G7, 414:G8)", async () => {
        await open(fakeSprintGitHub(world({ issues: [issue(11), issue(12, { hidden: true }), old(21, { hidden: true }), old(22, { hidden: true })] })));
        const notes: string[] = [...root.querySelectorAll(".rd-lb-unreadable")].map((n) => n.textContent!);
        expect(notes).toEqual([
            "1 issue in this sprint is not shown, because GitHub did not show it to you.",
            "2 issues from ended sprints are not shown, because GitHub did not show them to you. They may be closed.",
        ]);
    });

    it("says one hidden issue of an ended sprint in the singular, with no current-sprint note (414:G7, 414:G8)", async () => {
        await open(fakeSprintGitHub(world({ issues: [old(21, { hidden: true })] })));
        expect([...root.querySelectorAll(".rd-lb-unreadable")].map((n) => n.textContent)).toEqual([
            "1 issue from ended sprints is not shown, because GitHub did not show it to you. It may be closed.",
        ]);
    });

    it("keeps the issues and badges when updates cannot be read, and Try again reads only them (414:G31)", async () => {
        let broken: boolean = true;
        const fail = failing("/updates/read", () => broken);
        const gateway = fakeSprintGitHub(world({ fail: (request, operation) => ((request.body as { issues?: string[] }).issues?.length ? fail!(request, operation) : undefined) }));
        await open(gateway);
        expect(rows()).toEqual([11, 12]);
        expect(row(11).querySelector(".rd-active__badge")).not.toBeNull();
        const before: number = gateway.requests.length;
        const asked: number = updateRequests(gateway).length;
        broken = false;
        await click("Try again");
        await settle();
        expect(updateRequests(gateway).length).toBe(asked + 1);
        expect(gateway.requests.length).toBe(before + 1);
    });

    it("never shows an answer for an earlier repository (414:G27)", async () => {
        let release: (answer: GitHubResult | undefined) => void = () => undefined;
        let held: boolean = true;
        const gateway = fakeSprintGitHub(world({
            fail: (request, operation) => {
                if (held && operation === "ActiveSprintItems" && (request.body as { variables?: { filter?: string } }).variables?.filter === "is:open is:issue") {
                    held = false;
                    return new Promise<GitHubResult | undefined>((r) => (release = r)) as Promise<GitHubResult>;
                }
                return undefined;
            },
        }));
        const repo: RepoStore = createRepoStore(WIDGETS);
        await open(gateway, repo);
        expect(rows()).toEqual([]);
        await act(() => repo.set(GADGETS));
        await settle();
        const after: string = text();
        await act(async () => release({ ok: false, kind: "rate-limit" }));
        await settle();
        expect(text()).toBe(after);
        expect(text()).not.toContain("rate limit");
    });
});
