// @vitest-environment jsdom
// Story #240: the Issue View sheet lists the issue's child issues (D1, D2).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SPRINTS = [{ id: "a", field: "F", iteration: "a", name: "Sprint a", start: "2026-10-05", end: "2026-10-18", origin: "github" }];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Planned", sprints: [["P", "F", "a"]] },
    { n: 4, title: "Loose" },
];

interface Child {
    number: number;
    title: string;
    state: string;
    repo: string;
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let github: FakeGitHub;
let all: GitHubRequest[];
let summary: unknown;
let childAnswer: () => GitHubResult | Promise<GitHubResult>;

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
const issueBody = (): GitHubResult => ({
    ok: true,
    status: 200,
    body: { number: 4, title: "Loose, as GitHub has it", state: "open", state_reason: null, body_html: "<p>The body</p>", html_url: "x", sub_issues_summary: summary },
});
const childList = (children: Child[]): GitHubResult => ({
    ok: true,
    status: 200,
    body: children.map((c: Child) => ({
        number: c.number,
        title: c.title,
        state: c.state,
        html_url: `https://github.com/${c.repo}/issues/${c.number}`,
        repository_url: `https://api.github.com/repos/${c.repo}`,
    })),
});
const childReads = (): GitHubRequest[] => all.filter((r: GitHubRequest) => /\/sub_issues$/.test(r.path));

beforeEach(async () => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    all = [];
    summary = { total: 1, completed: 0, percent_completed: 0 };
    childAnswer = () => childList([]);
    github = fakeGitHub({
        issues: ISSUES,
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true },
    });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            if (request.to !== "backend" && /^\/repos\/[^/]+\/[^/]+\/issues\/\d+$/.test(request.path)) {
                return issueBody();
            }
            if (request.to !== "backend" && /^\/repos\/[^/]+\/[^/]+\/issues\/\d+\/sub_issues$/.test(request.path)) {
                return childAnswer();
            }
            return github.request(request);
        },
    };
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const sheet = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet");
const rows = (): HTMLAnchorElement[] => Array.from(root.querySelectorAll<HTMLAnchorElement>(".rd-issue-sheet__children a"));
async function openSheet(): Promise<void> {
    const link: HTMLAnchorElement = $<HTMLAnchorElement>(`.rd-lb-row[data-num="4"] a.rd-ref`)!;
    await act(async () => void link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
    await settle();
}

const MIXED: Child[] = [
    { number: 31, title: "Third by number, first listed", state: "closed", repo: "acme/widgets" },
    { number: 7, title: "Second listed", state: "open", repo: "acme/planning" },
    { number: 12, title: "Last listed", state: "open", repo: "acme/widgets" },
];

describe("child issues in the Issue View sheet (story #240)", () => {
    it("lists every direct sub-issue with its reference, title and state, in the order GitHub returns them (239:G1, 239:G4)", async () => {
        childAnswer = () => childList(MIXED);
        await openSheet();
        expect(rows().map((a: HTMLAnchorElement) => a.textContent)).toEqual([
            expect.stringContaining("#31"),
            expect.stringContaining("acme/planning#7"),
            expect.stringContaining("#12"),
        ]);
        const list: HTMLElement = $<HTMLElement>(".rd-issue-sheet__children")!;
        expect(list.textContent).toContain("Third by number, first listed");
        expect(list.textContent).toMatch(/closed/i);
        expect(list.textContent).toMatch(/open/i);
        const read: GitHubRequest = childReads()[0]!;
        expect(read.path).toBe("/repos/acme/widgets/issues/4/sub_issues");
        expect(read.query).toEqual({ per_page: "100" });
        expect(childReads()).toHaveLength(1);
    });

    it("gives a child in another repository its repository name, and one in the same repository only its number, for any list of children (239:G1, 239:G4)", async () => {
        let seed: number = 7;
        const next = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
        for (let round = 0; round < 8; round++) {
            const count: number = 1 + next(6);
            const children: Child[] = Array.from({ length: count }, (_: unknown, i: number) => ({
                number: 100 + next(900) + i * 1000,
                title: `Child ${round}-${i}`,
                state: next(2) === 0 ? "open" : "closed",
                repo: next(2) === 0 ? "acme/widgets" : `acme/other${next(3)}`,
            }));
            summary = { total: count, completed: 0, percent_completed: 0 };
            childAnswer = () => childList(children);
            await openSheet();
            const shown: HTMLAnchorElement[] = rows();
            expect(shown).toHaveLength(count);
            children.forEach((c: Child, i: number) => {
                const num: string = c.repo === "acme/widgets" ? `#${c.number}` : `${c.repo}#${c.number}`;
                expect(shown[i]!.querySelector(".rd-ref__num")!.textContent, `${round}:${i}`).toBe(num);
                expect(shown[i]!.textContent).toContain(c.title);
                expect(shown[i]!.getAttribute("href")).toBe(`https://github.com/${c.repo}/issues/${c.number}`);
            });
            await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
            await settle();
            expect(sheet()).toBeNull();
            all.length = 0;
        }
    });

    it("shows no child-issues list and makes no child read when the sub-issue count is zero (239:G2)", async () => {
        summary = { total: 0, completed: 0, percent_completed: 0 };
        await openSheet();
        expect($(".rd-issue-sheet__children")).toBeNull();
        expect(sheet()!.textContent).not.toMatch(/child issues/i);
        expect(sheet()!.textContent).toContain("The body");
        expect(childReads()).toEqual([]);
    });

    it("shows no list for a listing with no children, and still reads when the issue gave no count (239:G2)", async () => {
        summary = undefined;
        childAnswer = () => childList([]);
        await openSheet();
        expect(childReads()).toHaveLength(1);
        expect($(".rd-issue-sheet__children")).toBeNull();
        expect(sheet()!.textContent).not.toMatch(/could not be loaded/i);
    });

    it("keeps the title, state and body and says the child issues could not be loaded when the child read fails, for every failure kind (239:G3)", async () => {
        for (const kind of ["permission", "sign-in-needed", "network", "rate-limit", "other"] as const) {
            childAnswer = () => ({ ok: false, kind });
            await openSheet();
            const text: string = sheet()!.textContent!;
            expect(text, kind).toContain("Loose, as GitHub has it");
            expect(text, kind).toContain("Open");
            expect(text, kind).toContain("The body");
            expect(text, kind).toMatch(/child issues could not be loaded/i);
            expect(sheet()!.querySelector(".rd-issue-sheet__children a"), kind).toBeNull();
            await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
            await settle();
        }
        childAnswer = () => Promise.reject(new Error("offline"));
        await openSheet();
        expect(sheet()!.textContent).toContain("The body");
        expect(sheet()!.textContent).toMatch(/child issues could not be loaded/i);
    });

    it("treats an answer that is not a list as a failed child read (239:G3)", async () => {
        childAnswer = () => ({ ok: true, status: 200, body: { message: "nope" } });
        await openSheet();
        expect(sheet()!.textContent).toContain("The body");
        expect(sheet()!.textContent).toMatch(/child issues could not be loaded/i);
    });

    it("makes only reads, as GET, through the signed-in gateway, and no GitHub write (239:G10)", async () => {
        childAnswer = () => childList(MIXED);
        await openSheet();
        const github: GitHubRequest[] = all.filter((r: GitHubRequest) => r.to !== "backend" && /\/issues\//.test(r.path));
        expect(github.length).toBeGreaterThanOrEqual(2);
        for (const r of github) {
            expect(r.method ?? "GET").toBe("GET");
            expect(r.body).toBeUndefined();
        }
    });
});
