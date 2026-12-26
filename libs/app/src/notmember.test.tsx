// @vitest-environment jsdom
// Active Sprint and the History tab for a person who is not a member of a public repository (epic
// #393, story #403).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";
import { showAllBands } from "./testing/prefs.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
const said = (words: string): FakeUpdates => ({ day: "2026-11-19", entries: [{ login: "ada", words }] });
const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [NOW], issues: [issue(11), issue(12)], updates: { 11: said("secret words") }, ...extra });

let root: HTMLElement;
let unmount: (() => void) | undefined;

beforeEach(() => {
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
const button = (label: string): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>("button, .rd-nav-item")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label);
const click = async (label: string): Promise<void> => {
    await act(() => button(label)!.click());
    await settle();
};

async function open(gateway: FakeSprintGitHub, page: string = "Active Sprint", repo: RepoStore = createRepoStore(WIDGETS)): Promise<void> {
    const stored: Record<string, unknown> = showAllBands();
    const prefs: PreferenceStore = { get: async (key) => stored[key], set: async (key, value) => void (stored[key] = value) };
    const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn, gateway, repo });
    });
    await settle();
    await click(page);
}

const text = (): string => root.querySelector(".rd-active")!.textContent ?? "";
const row = (num: number): string => root.querySelector(`.rd-active .rd-lb-row[data-num="${num}"]`)!.textContent!;
const group = (epic: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-active__group[data-epic="${epic}"]`)!;

describe("Active Sprint for a person who is not a member", () => {
    const failed = (operation: string, reason?: "project-unreadable"): FakeWorld["fail"] => (_, asked) => (asked === operation ? { ok: false, kind: "permission", ...(reason ? { reason } : {}) } : undefined);

    it.each<[string, Partial<FakeWorld>]>([
        ["there is a sprint", {}],
        ["there is no current sprint", { sprints: [{ number: 3, start: "2026-12-01", end: "2026-12-14" }] }],
        ["the sprint is empty", { issues: [] }],
        ["the sync fails on a private project", { fail: failed("sync", "project-unreadable") }],
        ["the sprint's issues cannot be loaded", { fail: failed("ActiveSprintItems") }],
    ])("shows only the explanation when %s (393:G9, 393:G14)", async (_, extra) => {
        await open(fakeSprintGitHub(world({ notMemberOf: ["acme/widgets"], ...extra })));
        expect(root.querySelector(".rd-active h1")!.textContent).toBe("Active Sprint");
        const shown: string[] = [...root.querySelectorAll(".rd-active [role=\"status\"]")].map((e) => e.textContent!);
        expect(shown).toEqual([NOT_A_MEMBER]);
        for (const never of ["Sprint 1", "Sprint 3", "Issue 11", "secret words", "No updates yet", "Try again", "could not"]) {
            expect(text()).not.toContain(never);
        }
    });

    it("shows no issue and no sprint until Raiden has answered (393:G10)", async () => {
        let allow: (r: GitHubResult) => void = () => undefined;
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "access" ? new Promise<GitHubResult>((r) => (allow = r)) : undefined) })));
        expect(text()).toContain("Loading the sprint");
        expect(text()).not.toContain("Sprint 1");
        expect(root.querySelector(".rd-active .rd-lb-row")).toBeNull();
        await act(async () => allow({ ok: true, status: 200, body: { issues: [] } }));
        await settle();
        expect(row(11)).toContain("secret words");
    });

    it("shows a failure message and Try again when the question fails for another reason, and asks again (393:G11)", async () => {
        let broken: boolean = true;
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (broken && operation === "access" ? { ok: false, kind: "network" } : undefined) })));
        expect(text()).toContain("Raiden's backend is not available, so the sprint could not load.");
        expect(text()).not.toContain("members");
        expect(root.querySelector(".rd-active .rd-lb-row")).toBeNull();
        broken = false;
        await click("Try again");
        expect(row(11)).toContain("secret words");
    });

    it("drops the question's answer for an earlier repository (393:G25)", async () => {
        const waiting: ((r: GitHubResult) => void)[] = [];
        let slow: boolean = true;
        const gateway = fakeSprintGitHub(world({ fail: (_, operation) => (slow && operation === "access" ? new Promise<GitHubResult>((r) => waiting.push(r)) : undefined) }));
        const repo: RepoStore = createRepoStore(WIDGETS);
        await open(gateway, "Active Sprint", repo);
        slow = false;
        await act(() => repo.set(GADGETS));
        await settle();
        await act(async () => waiting.forEach((answer) => answer({ ok: false, kind: "permission", reason: "not-a-member" })));
        await settle();
        expect(text()).not.toContain(NOT_A_MEMBER);
        expect(row(11)).toContain("Issue 11");
    });
});

describe("the History tab of a page's issue sheet", () => {
    it.each([
        ["Grooming", ".rd-groom"],
        ["Active Sprint", ".rd-active"],
    ])("shows the same explanation on %s, and the other tabs still work (393:G12)", async (page: string, scope: string) => {
        // The issue is in another repository, so Active Sprint itself still shows.
        await open(fakeSprintGitHub(world({ issues: [issue(11, { repo: "acme/gadgets" })], notMemberOf: ["acme/gadgets"] })), page);
        await act(() => root.querySelector<HTMLAnchorElement>(`${scope} .rd-lb-row[data-num="11"] a.rd-ref`)!.click());
        await settle();
        const tab = (name: string): Promise<void> => act(() => [...root.querySelectorAll<HTMLElement>("[role=\"tab\"]")].find((t) => t.textContent!.startsWith(name))!.click()).then(settle);
        await tab("History");
        const panel: HTMLElement = root.querySelector<HTMLElement>("#rd-issue-panel-history")!;
        expect(panel.textContent).toBe(NOT_A_MEMBER);
        expect(panel.querySelector("button")).toBeNull();
        await tab("Planning");
        expect(root.querySelector("#rd-issue-panel-planning")!.textContent).toContain("Sprint");
    });
});

describe("a sprint with issues of a repository where the person is not a member", () => {
    const EPIC: FakeIssue = { number: 5, iteration: null, issueType: "Epic" };
    const mixed = (extra: Partial<FakeWorld> = {}): FakeWorld =>
        world({
            issues: [
                EPIC,
                issue(11, { parent: 5 }),
                issue(12, { parent: 5, repo: "acme/gadgets" }),
                issue(20, { issueType: "Epic", repo: "acme/gadgets" }),
                issue(21, { parent: 20, repo: "acme/gadgets" }),
                issue(22, { parent: 20 }),
                issue(30),
            ],
            notMemberOf: ["acme/gadgets"],
            ...extra,
        });
    const notes = (): string[] => [...root.querySelectorAll(".rd-active [role=\"note\"]")].map((n) => n.textContent!);

    it("keeps the list and every readable update, with one note that names the repository and says why (393:G15)", async () => {
        await open(fakeSprintGitHub(mixed()));
        expect(root.querySelectorAll(".rd-active .rd-lb-row")).toHaveLength(5);
        expect(row(11)).toContain("secret words");
        expect(notes()).toEqual([`Updates from acme/gadgets are not shown. ${NOT_A_MEMBER}`]);
        expect(button("Try again")).toBeUndefined();
    });

    it("names every refused repository in the one note (393:G15)", async () => {
        const issues: FakeIssue[] = [issue(11), issue(12, { repo: "acme/gadgets" }), issue(13, { repo: "acme/tools" }), issue(14, { repo: "acme/gadgets" })];
        await open(fakeSprintGitHub(mixed({ issues, notMemberOf: ["acme/gadgets", "acme/tools"] })));
        expect(notes()).toEqual([`Updates from acme/gadgets and acme/tools are not shown. ${NOT_A_MEMBER}`]);
    });

    it("says on a refused row, epic heading and group that updates are not shown, never No updates yet (393:G16)", async () => {
        await open(fakeSprintGitHub(mixed()));
        for (const shown of [row(12), row(21), group(20).querySelector(".rd-active__own")!.textContent!]) {
            expect(shown).toContain("Updates are not shown");
            expect(shown).not.toContain("No updates");
        }
        // A readable issue with no update still says so.
        expect(row(30)).toContain("No updates yet");
        await click("Collapse epic #20");
        expect(group(20).querySelector(".rd-active__pick")!.textContent).toBe("Updates are not shown");
        // A group with a readable update shows it.
        await click("Collapse epic #5");
        expect(group(5).querySelector(".rd-active__pick")!.textContent).toContain("secret words");
    });

    it("shows no update and Try again when another request fails too (393:G17)", async () => {
        let broken: boolean = true;
        const fail: FakeWorld["fail"] = (request, operation) => (broken && operation === "/updates/read" && (request.body as { name: string }).name === "widgets" ? { ok: false, kind: "network" } : undefined);
        await open(fakeSprintGitHub(mixed({ fail })));
        expect(text()).toContain("The updates are missing");
        expect(notes()).toEqual([]);
        for (const never of ["secret words", "Updates are not shown", "No updates yet"]) {
            expect(text()).not.toContain(never);
        }
        broken = false;
        await click("Try again");
        expect(row(11)).toContain("secret words");
        expect(notes()).toHaveLength(1);
    });
});
