// @vitest-environment jsdom
// The Active Sprint page's status badges and its pull request read (epic #363, story #386).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
const ready = { draft: false };
const draft = { draft: true };
// An epic outside the sprint with an open pull request, an epic in the sprint, and one row for each rule.
const ISSUES: FakeIssue[] = [
    { number: 5, iteration: null, issueType: "Epic", pulls: [ready] },
    issue(11, { parent: 5, state: "CLOSED", labels: ["in-progress"], pulls: [ready] }),
    issue(12, { parent: 5, labels: ["in-progress"], pulls: [draft, ready] }),
    issue(13, { parent: 5, pulls: [draft] }),
    issue(14, { parent: 5, labels: ["In-Progress", "needs-design"] }),
    issue(15, { parent: 5, labels: ["needs-design"] }),
    issue(16, { parent: 5, pulls: [{ draft: false, state: "MERGED" }, { draft: true, state: "CLOSED" }] }),
    issue(20, { labels: ["epic", "needs-design"] }),
    issue(21, { parent: 20, state: "CLOSED" }),
    issue(30),
];
const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [NOW], issues: ISSUES, ...extra });

let root: HTMLElement;
let unmount: (() => void) | undefined;
const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };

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
const click = (label: string): Promise<void> => act(() => void [...root.querySelectorAll<HTMLElement>("button, .rd-nav-item")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());

async function open(gateway: FakeSprintGitHub): Promise<void> {
    const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn, gateway, repo: createRepoStore(WIDGETS) });
    });
    await settle();
    await click("Active Sprint");
    await settle();
}

const text = (): string => root.querySelector(".rd-active")!.textContent ?? "";
const badgesIn = (element: Element): string[] => [...element.querySelectorAll(".rd-active__badge")].map((b) => b.textContent!);
const row = (num: number): string[] => badgesIn(root.querySelector(`.rd-active .rd-lb-row[data-num="${num}"]`)!);
const head = (epic: number): string[] => badgesIn(root.querySelector(`.rd-active__group[data-epic="${epic}"] .rd-active__head`)!);
const all = (): Record<number, string[]> => ({
    ...Object.fromEntries([11, 12, 13, 14, 15, 16, 21, 30].map((n) => [n, row(n)])),
    5: head(5),
    20: head(20),
});
const pullReads = (gateway: FakeSprintGitHub): number => gateway.operations.filter((o) => o === "ActiveSprintPulls").length;
const refused = (when: () => boolean): FakeWorld["fail"] => (_, operation) =>
    when() && operation === "ActiveSprintPulls"
        ? { ok: true, status: 200, body: { data: { nodes: [null] }, errors: [{ type: "FORBIDDEN", path: ["nodes", 0, "closedByPullRequestsReferences"] }] } }
        : undefined;

describe("badges on the page", () => {
    it("puts exactly one badge on every row and every epic heading (363:G25, 363:G26, 363:G27, 363:G28, 363:G29)", async () => {
        await open(fakeSprintGitHub(world()));
        expect(all()).toEqual({
            5: ["In review"],
            11: ["Done"],
            12: ["In review"],
            13: ["In progress"],
            14: ["In progress"],
            15: ["Needs design"],
            16: ["To do"],
            20: ["Needs design"],
            21: ["Done"],
            30: ["To do"],
        });
        expect(text()).not.toContain("In review may be missing");
    });

    it("says an open issue's status is loading until the pull requests are read (363:G25)", async () => {
        let release: (r: GitHubResult) => void = () => undefined;
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "ActiveSprintPulls" ? new Promise<GitHubResult>((r) => (release = r)) : undefined) })));
        expect(row(11)).toEqual(["Done"]);
        expect(row(30)).toEqual([]);
        expect(root.querySelector('.rd-active .rd-lb-row[data-num="30"]')!.textContent).toContain("Loading status…");
        await act(async () => release({ ok: false, kind: "other" }));
        await settle();
        expect(row(30)).toEqual(["To do"]);
    });

    it("uses labels alone when pull requests cannot be read, says so and reads only them again (363:G30)", async () => {
        let broken: boolean = true;
        const gateway = fakeSprintGitHub(world({ fail: refused(() => broken) }));
        await open(gateway);
        expect(all()).toEqual({
            5: ["To do"],
            11: ["Done"],
            12: ["In progress"],
            13: ["To do"],
            14: ["In progress"],
            15: ["Needs design"],
            16: ["To do"],
            20: ["Needs design"],
            21: ["Done"],
            30: ["To do"],
        });
        expect(text()).toContain("In review may be missing");
        const before: number = gateway.requests.length;
        broken = false;
        await click("Try again");
        await settle();
        expect(gateway.operations.slice(before)).toEqual(["ActiveSprintPulls"]);
        expect(row(12)).toEqual(["In review"]);
        expect(text()).not.toContain("In review may be missing");
    });

    it("counts a short or unreadable answer as pull requests not read (363:G30)", async () => {
        const bad: unknown[] = [
            { data: { nodes: [] } },
            { data: { nodes: [{ id: "I_12", closedByPullRequestsReferences: null }] } },
        ];
        for (const body of bad) {
            await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "ActiveSprintPulls" ? { ok: true, status: 200, body } : undefined) })));
            expect(text()).toContain("In review may be missing");
            unmount!();
            unmount = undefined;
        }
    });

    it("says In review may be missing when GitHub forbids the pull requests of a private repository (363:G30)", async () => {
        // GitHub's answer to an App with no Pull requests permission: success, a null entry and an error.
        const forbidden = (ids: string[]): unknown => ({
            data: {
                nodes: ids.map((id) => ({ id, closedByPullRequestsReferences: { pageInfo: { hasNextPage: false }, nodes: [null] } })),
            },
            errors: [{ type: "FORBIDDEN", path: ["nodes", 0, "closedByPullRequestsReferences", "nodes", 0], message: "Resource not accessible by integration" }],
        });
        const ids: string[] = ["I_12", "I_13", "I_14", "I_15", "I_16", "I_20", "I_30", "I_5"];
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "ActiveSprintPulls" ? { ok: true, status: 200, body: forbidden(ids) } : undefined) })));
        expect(text()).toContain("In review may be missing");
        expect(row(12)).toEqual(["In progress"]);
    });

    it("asks only about open issues and open epics (363:G26)", async () => {
        const gateway = fakeSprintGitHub(world());
        await open(gateway);
        const asked = gateway.requests
            .filter((_, at) => gateway.operations[at] === "ActiveSprintPulls")
            .flatMap((r) => (r.body as { variables: { ids: string[] } }).variables.ids);
        expect(asked.sort()).toEqual(["I_12", "I_13", "I_14", "I_15", "I_16", "I_20", "I_30", "I_5"]);
    });

    it("keeps the badges when the updates cannot be read (363:G22, 363:G25)", async () => {
        await open(fakeSprintGitHub(world({ fail: (_, operation) => (operation === "/updates/read" ? { ok: false, kind: "other" } : undefined) })));
        expect(row(12)).toEqual(["In review"]);
    });

    it("writes nothing to GitHub (363:G41)", async () => {
        let broken: boolean = true;
        const gateway = fakeSprintGitHub(world({ fail: refused(() => broken) }));
        await open(gateway);
        broken = false;
        await click("Try again");
        await click("Collapse epic #5");
        await settle();
        expect(pullReads(gateway)).toBe(2);
        for (const request of gateway.requests.filter((r) => r.to !== "backend")) {
            const query: string | undefined = (request.body as { query?: string } | undefined)?.query;
            if (query === undefined) {
                expect(request.method ?? "GET").toBe("GET");
            } else {
                expect(query.trimStart().startsWith("query ")).toBe(true);
            }
        }
    });
});

describe("the main App's permissions", () => {
    const guide: string = readFileSync(resolve(import.meta.dirname, "../../../docs/setup/github-app.md"), "utf8");
    const registration: string = guide.slice(guide.indexOf("## Register the App"), guide.indexOf("## Fix the extension ID"));

    it("lists Pull requests read-only, adds no write and says how to upgrade (363:G36)", () => {
        expect(registration).toContain("**Pull requests:** Read-only");
        expect(registration).not.toMatch(/\*\*Pull requests:\*\* Read and write/);
        expect([...registration.matchAll(/\*\*([A-Za-z ]+):\*\* Read and write/g)].map((m) => m[1])).toEqual(["Issues", "Projects"]);
        const upgrade: string = guide.slice(guide.indexOf("**Upgrading a deployment set up before Active Sprint showed status badges.**")).split("\n\n")[0]!.replace(/\s+/g, " ");
        expect(upgrade).toContain("**Pull requests**");
        expect(upgrade).toContain("Read-only");
        expect(upgrade).toContain("owner must approve");
        expect(upgrade).toContain("sign out and sign in again");
    });
});
