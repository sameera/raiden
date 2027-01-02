// @vitest-environment jsdom
// Story #300: the Planning tab states the issue's parent and sprint (epic #296, D3, D7), with the
// guarantees this story delivers. Story #478: it states the author and assignees, and leaves the
// sub-issues to their tab and the blockers to the Dependencies section.
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import { blockedByFact, sprintAnswer, type BlockedByFact, type SprintAnswer } from "./issuefacts.tsx";
import { readRelations, type Dependencies, type RelationsRead } from "./relations.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SPRINTS = [{ id: "a", field: "F", iteration: "a", name: "Sprint a", start: "2026-10-05", end: "2026-10-18", origin: "github" }];
const ISSUES: FakeIssue[] = [{ n: 4, title: "Loose", sprints: [["P", "F", "a"]] }];

interface Node {
    repo: string;
    num: number;
    title: string;
    state: string;
    type?: string;
    parent?: string;
    children: string[];
    blockedBy: string[];
    blocking: string[];
}

let tree: Record<string, Node>;
let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let github: FakeGitHub;
let all: GitHubRequest[];
// Per issue key, an answer that replaces the tree's own.
let issueAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let childAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let relationAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let valuesAnswer: (() => GitHubResult | Promise<GitHubResult>) | undefined;
// When set, Raiden's answer to the Grooming sync waits for this promise.
let syncHeld: Promise<void> | undefined;

function node(repo: string, num: number, title: string, extra: Partial<Node> = {}): void {
    tree[`${repo}#${num}`] = { repo, num, title, state: "open", children: [], blockedBy: [], blocking: [], ...extra };
}

const issueResult = (key: string): GitHubResult => {
    const n: Node = tree[key]!;
    return {
        ok: true,
        status: 200,
        body: {
            node_id: idOf(n.repo, n.num),
            number: n.num,
            title: n.title,
            state: n.state,
            state_reason: null,
            body_html: `<p>Body of ${n.title}</p>`,
            html_url: "x",
            parent_issue_url: n.parent === undefined ? null : "https://api.github.com/repos/x/y/issues/1",
            sub_issues_summary: { total: n.children.length, completed: 0, percent_completed: 0 },
        },
    };
};

const childResult = (keys: string[]): GitHubResult => ({
    ok: true,
    status: 200,
    body: keys.map((key: string) => {
        const n: Node = tree[key]!;
        return {
            node_id: idOf(n.repo, n.num),
            number: n.num,
            title: n.title,
            state: n.state,
            html_url: `https://github.com/${n.repo}/issues/${n.num}`,
            repository_url: `https://api.github.com/repos/${n.repo}`,
        };
    }),
});

const related = (key: string): Record<string, unknown> => {
    const n: Node = tree[key]!;
    return {
        number: n.num,
        title: n.title,
        state: n.state.toUpperCase(),
        url: `https://github.com/${n.repo}/issues/${n.num}`,
        repository: { nameWithOwner: n.repo },
        issueType: n.type === undefined ? null : { name: n.type },
        labels: { nodes: [] },
    };
};

const openOf = (keys: string[]): number => keys.filter((k) => tree[k]!.state === "open").length;

const relationBody = (key: string): Record<string, unknown> => {
    const n: Node = tree[key]!;
    return {
        parent: n.parent === undefined ? null : related(n.parent),
        issueDependenciesSummary: { blockedBy: openOf(n.blockedBy), totalBlockedBy: n.blockedBy.length, blocking: openOf(n.blocking), totalBlocking: n.blocking.length },
        blockedBy: {
            totalCount: n.blockedBy.length,
            nodes: n.blockedBy.map((k) => ({
                ...related(k),
                issueDependenciesSummary: { blockedBy: openOf(tree[k]!.blockedBy), totalBlockedBy: tree[k]!.blockedBy.length },
                blockedBy: { totalCount: tree[k]!.blockedBy.length, nodes: tree[k]!.blockedBy.map(related) },
            })),
        },
        blocking: { totalCount: n.blocking.length, nodes: n.blocking.map(related) },
    };
};

const relationResult = (issue: Record<string, unknown> | null, errors?: Record<string, unknown>[]): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { repository: { issue } }, ...(errors ? { errors } : {}) },
});

const queryOf = (request: GitHubRequest): string => (request.path === "/graphql" ? (request.body as { query: string }).query : "");

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

async function mount(issues: FakeIssue[] = ISSUES, keep: boolean = false): Promise<void> {
    unmount?.();
    root.replaceChildren();
    if (!keep) {
        clearGroomingCache();
        github = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true } });
    }
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            if (request.to === "backend" && request.path === "/grooming/sync" && syncHeld) {
                await syncHeld;
            }
            if (request.to !== "backend" && queryOf(request).startsWith("query IssueRelations")) {
                const v = (request.body as { variables: { owner: string; name: string; number: number } }).variables;
                const key: string = `${v.owner}/${v.name}#${v.number}`;
                return relationAnswers[key]?.() ?? relationResult(relationBody(key));
            }
            if (request.to !== "backend" && queryOf(request).startsWith("query SprintValues") && valuesAnswer) {
                return valuesAnswer();
            }
            const m: RegExpMatchArray | null = request.to === "backend" ? null : request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(\/sub_issues)?$/);
            if (!m) {
                return github.request(request);
            }
            const key: string = `${m[1]}#${m[2]}`;
            if (m[3] !== undefined) {
                return childAnswers[key]?.() ?? childResult(tree[key]!.children);
            }
            return issueAnswers[key]?.() ?? issueResult(key);
        },
    };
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

beforeEach(async () => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    all = [];
    issueAnswers = {};
    childAnswers = {};
    relationAnswers = {};
    valuesAnswer = undefined;
    syncHeld = undefined;
    tree = {};
    node("acme/widgets", 4, "Loose", { parent: "acme/widgets#2", children: ["acme/widgets#31", "acme/widgets#12"], blockedBy: ["acme/widgets#8", "acme/widgets#9"], blocking: ["acme/widgets#10"] });
    node("acme/widgets", 2, "The epic", { type: "Epic" });
    node("acme/widgets", 31, "Closed child", { state: "closed" });
    node("acme/widgets", 12, "Open child");
    node("acme/widgets", 8, "Open blocker");
    node("acme/widgets", 9, "Done blocker", { state: "closed" });
    node("acme/widgets", 10, "Waiting one");
    node("acme/planning", 7, "Far parent");
    await mount();
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const sheet = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet");
const tab = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('.rd-issue-sheet [role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const count = (): string | null => tab("Planning").querySelector(".rd-issue-tab__count")?.textContent ?? null;
const red = (): boolean => tab("Planning").querySelector(".rd-issue-tab__count--danger") !== null;
const planning = (): HTMLElement => $<HTMLElement>("#rd-issue-panel-planning")!;
const terms = (): string[] => $$(".rd-issue-facts dt").map((e) => e.textContent!);
const fact = (name: string): HTMLElement => $$<HTMLElement>(".rd-issue-facts dt").find((e) => e.textContent === name)!.nextElementSibling as HTMLElement;
const text = (name: string): string => fact(name).textContent!;
const summary = (): HTMLElement => $<HTMLElement>(".rd-issue-deps__summary")!;
const blockers = (): string => summary().textContent!;
const subPanel = (): HTMLElement => $<HTMLElement>("#rd-issue-panel-subissues")!;
const subProgress = (): string | null => subPanel().querySelector(".rd-issue-sheet__subissues-progress")?.textContent ?? null;
const subCount = (): string | null => tab("Sub-issues").querySelector(".rd-issue-tab__count")?.textContent ?? null;
const opener = (): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-row[data-num="4"] a.rd-ref`)!;

async function click(el: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
    const event: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    await act(async () => void el.dispatchEvent(event));
    await settle();
    return event;
}
async function escape(): Promise<void> {
    await act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    await settle();
}
const openSheet = async (): Promise<void> => void (await click(opener()));
async function openPlanning(): Promise<void> {
    await openSheet();
    await click(tab("Planning"));
}

// Moves to a sub-issue of issue 4, to show the sheet for an issue the backlog does not list.
async function openChild(key: string, extra: Partial<Node> = {}): Promise<void> {
    const [repo, num] = key.split("#") as [string, string];
    node(repo, Number(num), "Moved to", extra);
    tree["acme/widgets#4"]!.children = [key];
    await openSheet();
    await click($<HTMLAnchorElement>(".rd-issue-sheet__children a")!);
    await click(tab("Planning"));
}

function random(seed: number): (n: number) => number {
    let s: number = seed;
    return (n: number): number => Math.floor(((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
}

describe("the planning facts (story #300)", () => {
    it("lists Parent, Sprint, Author and Assignees, with no Sub-issues or Blocked by line (#478 AC4)", async () => {
        await openPlanning();
        expect(planning().hidden).toBe(false);
        expect(terms()).toEqual(["Parent", "Sprint", "Author", "Assignees"]);
        expect(text("Parent")).toBe("#2The epic");
        expect(text("Sprint")).toBe("Sprint a");
    });

    it("offers no control in the facts, and leaves add-all as the sheet's only write (296:G14)", async () => {
        await mount([...ISSUES, { n: 31, inQuery: false }, { n: 12, inQuery: false }]);
        await openPlanning();
        expect(planning().querySelectorAll("button, input, select, textarea, [contenteditable]")).toHaveLength(0);
        const buttons: string[] = $$(".rd-issue-sheet button").map((b) => b.textContent!);
        expect(buttons.filter((b) => b.startsWith("Add all"))).toHaveLength(1);
        for (const r of all) {
            if (r.to === "backend") {
                expect(r.path).not.toBe("/grooming/move");
            } else if (r.path === "/graphql") {
                expect(queryOf(r).startsWith("query ")).toBe(true);
            } else {
                expect(r.method ?? "GET").toBe("GET");
            }
        }
    });

    it("follows the strip's states in the Parent fact (296:G5)", async () => {
        const cases: [() => GitHubResult | Promise<GitHubResult>, string][] = [
            [() => new Promise<GitHubResult>(() => {}), "Loading the parent."],
            [() => ({ ok: false, kind: "network" }), "The parent could not be loaded. The network request failed."],
            [() => relationResult({ ...relationBody("acme/widgets#4"), parent: null }), "The parent is not visible to you."],
        ];
        for (const [answer, expected] of cases) {
            relationAnswers["acme/widgets#4"] = answer;
            await openPlanning();
            expect(text("Parent")).toBe(expected);
            expect(text("Parent")).toBe($(".rd-issue-sheet__parent")!.textContent);
            await escape();
        }
        delete relationAnswers["acme/widgets#4"];
        tree["acme/widgets#4"]!.parent = undefined;
        await openPlanning();
        expect(text("Parent")).toBe("Top level · no parent");
    });

    it("shows a parent in another repository with ↗, repository name and full link name (296:G12)", async () => {
        tree["acme/widgets#4"]!.parent = "acme/planning#7";
        await openPlanning();
        const link: HTMLAnchorElement = fact("Parent").querySelector("a")!;
        expect(link.querySelector(".rd-ref__num")!.textContent).toBe("↗7");
        expect(link.querySelector(".rd-ref__repo")!.textContent).toBe("planning");
        expect(link.getAttribute("aria-label")).toBe("acme/planning#7 Far parent");
    });
});

describe("the Sprint fact (story #300)", () => {
    it("reads Unplanned for an issue of this repository that no sprint holds (296:G15)", async () => {
        await mount([{ n: 4, title: "Loose" }]);
        await openPlanning();
        expect(text("Sprint")).toBe("Unplanned");
    });

    it("reads the sprint or Unplanned for an issue the backlog does not list, from its own values (296:G15)", async () => {
        await mount([...ISSUES, { n: 31, inQuery: false, sprints: [["P", "F", "a"]] }]);
        await openChild("acme/widgets#31");
        expect(text("Sprint")).toBe("Sprint a");
        await escape();
        await mount([...ISSUES, { n: 31, inQuery: false }]);
        await openChild("acme/widgets#31");
        expect(text("Sprint")).toBe("Unplanned");
    });

    it("reads Not in this repository's sprints for another repository's issue that no sprint holds (296:G15)", async () => {
        await mount([...ISSUES, { n: 7, repo: "acme/planning", inQuery: false }]);
        await openChild("acme/planning#7");
        expect(text("Sprint")).toBe("Not in this repository's sprints");
        await escape();
        await mount([...ISSUES, { n: 7, repo: "acme/planning", inQuery: false, sprints: [["P", "F", "a"]] }]);
        await openChild("acme/planning#7");
        expect(text("Sprint")).toBe("Sprint a");
    });

    it("says it is loading, or not known, and never Unplanned, while the values are not read (296:G15)", async () => {
        await mount([...ISSUES, { n: 31, inQuery: false }]);
        valuesAnswer = () => new Promise<GitHubResult>(() => {});
        await openChild("acme/widgets#31");
        expect(text("Sprint")).toBe("Loading the sprint.");
        await escape();
        valuesAnswer = undefined;
        await mount([...ISSUES, { n: 31, inQuery: false }]);
        valuesAnswer = () => ({ ok: false, kind: "network" });
        await openChild("acme/widgets#31");
        expect(text("Sprint")).toBe("Not known");
    });

    it("reads no project values while the remembered bands wait for the fresh sync, also after a switch made elsewhere (291:G12)", async () => {
        await mount([...ISSUES, { n: 31, inQuery: false, sprints: [["P", "F", "a"]] }]);
        // Another tab switches the repository; this tab's remembered answer still names the project.
        github.onRaiden = true;
        let release: () => void = () => {};
        syncHeld = new Promise<void>((r) => (release = r));
        await mount([...ISSUES, { n: 31, inQuery: false, sprints: [["P", "F", "a"]] }], true);
        all = [];
        await openChild("acme/widgets#31");
        expect(all.filter((r) => queryOf(r).startsWith("query SprintValues"))).toEqual([]);
        expect(text("Sprint")).not.toBe("Unplanned");
        release();
        await settle();
        expect(all.filter((r) => queryOf(r).startsWith("query SprintValues"))).toEqual([]);
    });

    it("keeps its answer when the same issue is opened again from outside (296:G15)", async () => {
        await mount([{ n: 4, title: "Loose", inQuery: true }, { n: 31, inQuery: false }]);
        await openPlanning();
        await openPlanning();
        expect(text("Sprint")).toBe("Unplanned");
    });

    it("claims no sprint absence without data, for any inputs (296:G15)", () => {
        const next = random(7);
        const bands: (string | null | undefined)[] = [undefined, null, "a", "gone"];
        for (let round = 0; round < 500; round++) {
            const loaded: boolean = next(2) === 0;
            const band: string | null | undefined = bands[next(bands.length)];
            const own: boolean = next(2) === 0;
            const pending: boolean = next(2) === 0;
            const answer: SprintAnswer = sprintAnswer({ sprints: loaded ? [{ id: "a", name: "Sprint a" }] : undefined, band, own, pending });
            expect(answer.status === "unplanned").toBe(loaded && own && (band === null || band === "gone"));
            expect(answer.status === "elsewhere").toBe(loaded && !own && (band === null || band === "gone"));
            expect(answer.status === "sprint").toBe(loaded && band === "a");
            if (!loaded || band === undefined) {
                expect(["loading", "unknown"]).toContain(answer.status);
            }
        }
    });
});

describe("the sub-issue done count (story #300)", () => {
    it("counts closed sub-issues as done in the panel head (296:G19)", async () => {
        await openPlanning();
        expect(subProgress()).toBe("1 of 2 done");
    });

    it("says an issue with none has no sub-issues", async () => {
        tree["acme/widgets#4"]!.children = [];
        await openPlanning();
        expect(subPanel().textContent).toBe("This issue has no sub-issues.");
        expect(subCount()).toBe("0");
    });

    it("gives no done count while the list is loading or failed", async () => {
        childAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>(() => {});
        await openPlanning();
        expect(subProgress()).toBeNull();
        expect(subCount()).toBe("2");
        await escape();
        childAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openPlanning();
        expect(subProgress()).toBeNull();
        expect(subCount()).toBe("2");
    });
});

describe("the dependencies and Planning count (story #300)", () => {
    it("reads 0 open when every blocker is closed, with a count that is not red (296:G16)", async () => {
        tree["acme/widgets#8"]!.state = "closed";
        await openPlanning();
        expect(blockers()).toBe("Blocked by 2 issues (0 open), blocks 1.");
        expect($(".rd-deps__group-head--danger")).toBeNull();
        expect(count()).toBe("3");
        expect(red()).toBe(false);
    });

    it("counts blockers and blocked issues on the tab, red while a blocker is open (296:G16)", async () => {
        await openSheet();
        expect(count()).toBe("3");
        expect(red()).toBe(true);
    });

    it("paints the count red while a blocker is open, whether or not the Planning tab is selected (296:G16)", async () => {
        // jsdom applies the cascade but does not resolve var(), so the two tokens get stand-in colours.
        const RED: string = "rgb(255, 0, 0)";
        const BRAND: string = "rgb(0, 0, 255)";
        const style: HTMLStyleElement = document.createElement("style");
        style.textContent = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8")
            .replaceAll("var(--rd-danger)", RED)
            .replaceAll("var(--rd-brand-fg)", BRAND);
        document.head.append(style);
        try {
            const colour = (): string => getComputedStyle(tab("Planning").querySelector(".rd-issue-tab__count")!).color;
            await openSheet();
            expect(tab("Planning").getAttribute("aria-selected")).toBe("false");
            expect(colour()).toBe(RED);
            await click(tab("Planning"));
            expect(tab("Planning").getAttribute("aria-selected")).toBe("true");
            expect(colour()).toBe(RED);
            await escape();
            tree["acme/widgets#8"]!.state = "closed";
            await openPlanning();
            expect(colour()).toBe(BRAND);
        } finally {
            style.remove();
        }
    });

    it("reads No dependencies recorded and counts 0 only for a known zero (296:G13)", async () => {
        Object.assign(tree["acme/widgets#4"]!, { blockedBy: [], blocking: [] });
        await openPlanning();
        expect(blockers()).toBe("No dependencies recorded.");
        expect(count()).toBe("0");
        expect(red()).toBe(false);
    });

    it("says it is loading, and shows no count, while the dependencies load (296:G13)", async () => {
        relationAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>(() => {});
        await openPlanning();
        expect(blockers()).toBe("Loading the dependencies.");
        expect(count()).toBeNull();
        expect(planning().textContent).not.toMatch(/Nothing|No dependencies|0 open/);
    });

    it("says why the dependencies could not be read, and never that there are none (296:G13)", async () => {
        const failures: [() => GitHubResult | Promise<GitHubResult>, RegExp][] = [
            [() => ({ ok: false, kind: "network" }), /network request failed/],
            [() => ({ ok: false, kind: "rate-limit" }), /rate limit/],
            [() => ({ ok: false, kind: "permission" }), /permission/],
            [() => relationResult(null), /GitHub did not return them/],
            [() => relationResult({ parent: null }), /GitHub did not return them/],
            [() => Promise.reject(new Error("offline")), /network request failed/],
        ];
        for (const [answer, reason] of failures) {
            relationAnswers["acme/widgets#4"] = answer;
            await openPlanning();
            expect(blockers()).toMatch(/^The dependencies could not be loaded\./);
            expect(blockers()).toMatch(reason);
            expect(planning().textContent).not.toMatch(/Nothing|No dependencies|0 open/);
            expect(count()).toBeNull();
            await escape();
        }
    });

    it("says how many blockers are not shown, and not 0 open (296:G13)", async () => {
        tree["acme/widgets#8"]!.state = "closed";
        const body = relationBody("acme/widgets#4") as { blockedBy: { nodes: unknown[] } };
        body.blockedBy.nodes[0] = null;
        relationAnswers["acme/widgets#4"] = () => relationResult(body, [{ type: "FORBIDDEN", path: ["repository", "issue", "blockedBy", "nodes", 0] }]);
        await openPlanning();
        expect(blockers()).toBe("Blocked by 2 issues (1 not shown), blocks 1.");
        expect(count()).toBe("3");
        expect(text("Parent")).toBe("#2The epic");
    });

    it("never reads as having no blockers unless the total is known to be zero or all are listed closed, for any reads (296:G13)", () => {
        const next = random(11);
        for (let round = 0; round < 500; round++) {
            const listed: boolean[] = Array.from({ length: next(4) }, () => next(2) === 0);
            const hidden: number = next(3);
            const openListed: number = listed.filter(Boolean).length;
            const openHidden: number = next(hidden + 1);
            const total: number = listed.length + hidden;
            const node = (open: boolean, i: number): Record<string, unknown> => ({ number: i + 1, title: "B", state: open ? "OPEN" : "CLOSED", url: "https://github.com/acme/widgets/issues/1", repository: { nameWithOwner: "acme/widgets" }, issueType: null, labels: { nodes: [] }, issueDependenciesSummary: { blockedBy: 0, totalBlockedBy: 0 }, blockedBy: { totalCount: 0, nodes: [] } });
            const read: RelationsRead = readRelations(
                relationResult({
                    parent: null,
                    issueDependenciesSummary: { blockedBy: openListed + openHidden, totalBlockedBy: total, blocking: 0, totalBlocking: 0 },
                    blockedBy: { totalCount: total, nodes: [...listed.map(node), ...Array.from({ length: hidden }, () => null)] },
                    blocking: { totalCount: 0, nodes: [] },
                }),
            );
            const answer: BlockedByFact = blockedByFact(read);
            expect(answer.status === "nothing").toBe(total === 0);
            expect(answer.status === "clear").toBe(total > 0 && hidden === 0 && openListed === 0);
            if (answer.status === "open") {
                expect(answer.open).toBe(openListed + openHidden);
                expect(answer.unlisted).toBe(hidden);
            }
        }
        expect(blockedByFact(null).status).toBe("loading");
        expect(blockedByFact({ status: "failed", kind: "other" }).status).toBe("failed");
        expect(blockedByFact({ status: "done", parent: null, hidden: false }).status).toBe("failed");
    });

    it("keeps the dependencies when the parent is refused (296:G9)", async () => {
        const body = { ...relationBody("acme/widgets#4"), parent: null };
        relationAnswers["acme/widgets#4"] = () => relationResult(body, [{ type: "FORBIDDEN", path: ["repository", "issue", "parent"] }]);
        await openPlanning();
        expect(text("Parent")).toBe("The parent is not visible to you.");
        expect(blockers()).toBe("Blocked by 2 issues (1 open), blocks 1.");
    });

    it("keeps the description and sub-issues when the dependencies fail (296:G9)", async () => {
        relationAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        expect($(".rd-issue-sheet__body")!.textContent).toBe("Body of Loose");
        expect($$(".rd-issue-sheet__children li")).toHaveLength(2);
    });

    it("keeps the blockers when the sub-issues or the issue could not be read (296:G9)", async () => {
        childAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openPlanning();
        expect(blockers()).toBe("Blocked by 2 issues (1 open), blocks 1.");
        await escape();
        issueAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        expect(sheet()!.textContent).toContain("This issue could not be loaded.");
        expect(terms()).toEqual(["Blocked by"]);
        expect(text("Blocked by")).toBe("1 open");
    });
});

describe("the dependency read (story #300)", () => {
    it("reads parent and dependencies in one query to GitHub, with nothing sent to Raiden (296:G21)", async () => {
        const before: number = github.backend.length;
        await openPlanning();
        const asked: GitHubRequest[] = all.filter((r) => r.to !== "backend" && queryOf(r).startsWith("query IssueRelations"));
        expect(asked).toHaveLength(1);
        for (const part of ["parent", "issueDependenciesSummary", "blockedBy(first:", "blocking(first:", "totalCount"]) {
            expect(queryOf(asked[0]!)).toContain(part);
        }
        expect(github.backend.slice(before).filter((r) => /issue|relation|depend|block/.test(r.path))).toEqual([]);
    });

    it("carries each open blocker's own blockers in the one read", () => {
        const read: RelationsRead = readRelations(relationResult(relationBody("acme/widgets#4")));
        tree["acme/widgets#8"]!.blockedBy = ["acme/widgets#12"];
        const chained: RelationsRead = readRelations(relationResult(relationBody("acme/widgets#4")));
        const of = (r: RelationsRead): Dependencies => (r as Extract<RelationsRead, { status: "done" }>).dependencies!;
        expect(of(read).blockedBy[0]!.blockers).toEqual([]);
        expect(of(chained).blockedBy[0]!.blockers.map((b) => [b.num, b.state])).toEqual([[12, "open"]]);
    });

    it("styles the facts in the design system, with theme colours only (296:G35)", () => {
        const read = (path: string): string => readFileSync(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");
        const mine: RegExp = /rd-issue-facts/;
        const rules: string[] = read("../../design-system/components.css").split("}").filter((rule) => mine.test(rule.split("{")[0]!));
        expect(rules.length).toBeGreaterThan(3);
        for (const rule of rules) {
            expect(rule.split("{")[1]).not.toMatch(/#[0-9a-f]{3}|rgb|hsl/i);
        }
        expect(read("./app.css")).not.toMatch(mine);
    });
});

describe("the blocked status badge (story #428)", () => {
    const badge = (): HTMLElement => $<HTMLElement>(".rd-issue-sheet__state")!;
    const shows = (words: string, tone: "success" | "danger" | "done"): void => {
        expect(badge().textContent).toBe(words);
        expect(badge().classList.contains(`rd-pill--${tone}`)).toBe(true);
        for (const other of ["success", "danger", "done"].filter((t) => t !== tone)) {
            expect(badge().classList.contains(`rd-pill--${other}`)).toBe(false);
        }
    };

    it("reads Blocked in red for an open issue with an open blocker (AC1)", async () => {
        await openSheet();
        shows("Blocked", "danger");
    });

    it("counts an open blocker that cannot be listed (AC1)", async () => {
        const body = relationBody("acme/widgets#4");
        relationAnswers["acme/widgets#4"] = () => relationResult({ ...body, blockedBy: { totalCount: 1, nodes: [] } });
        await openSheet();
        shows("Blocked", "danger");
    });

    it("reads Open in green with no blockers (AC2)", async () => {
        tree["acme/widgets#4"]!.blockedBy = [];
        await openSheet();
        shows("Open", "success");
    });

    it("reads Open in green when every blocker is closed (AC2)", async () => {
        tree["acme/widgets#4"]!.blockedBy = ["acme/widgets#9"];
        await openSheet();
        shows("Open", "success");
    });

    it("keeps the closed text and colour of a closed issue with an open blocker (AC3)", async () => {
        const cases: [string | null, string][] = [[null, "Closed"], ["completed", "Closed"], ["not_planned", "Closed as not planned"], ["duplicate", "Closed as duplicate"]];
        tree["acme/widgets#4"]!.state = "closed";
        for (const [reason, words] of cases) {
            const answer = issueResult("acme/widgets#4") as Extract<GitHubResult, { ok: true }>;
            issueAnswers["acme/widgets#4"] = () => ({ ...answer, body: { ...(answer.body as Record<string, unknown>), state_reason: reason } });
            await openSheet();
            shows(words, "done");
            await escape();
        }
    });

    it("reads Open in green while the blockers are loading, then Blocked (AC4)", async () => {
        let answer: (result: GitHubResult) => void = () => {};
        relationAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>((resolve) => (answer = resolve));
        await openSheet();
        shows("Open", "success");
        await act(async () => answer(relationResult(relationBody("acme/widgets#4"))));
        await settle();
        shows("Blocked", "danger");
    });

    it("reads Open in green when the blockers could not be loaded (AC4)", async () => {
        relationAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        shows("Open", "success");
    });

    it("does not carry one issue's blockers to the next one shown (AC2)", async () => {
        await openSheet();
        shows("Blocked", "danger");
        await click($<HTMLAnchorElement>(".rd-issue-sheet__children a")!);
        shows("Closed", "done");
        await escape();
        tree["acme/widgets#4"]!.children = ["acme/widgets#12"];
        await openSheet();
        await click($<HTMLAnchorElement>(".rd-issue-sheet__children a")!);
        shows("Open", "success");
    });

    it("leaves the dependency tree's own wording for the shown issue", async () => {
        await openPlanning();
        expect($(".rd-dep-node--this .rd-dep-node__state")!.textContent).toBe("Open");
    });
});

describe("the blocked status badge opens the Planning tab (story #429)", () => {
    const badge = (): HTMLElement => $<HTMLElement>(".rd-issue-sheet__state")!;
    const control = (): HTMLButtonElement | null => badge().closest("button");
    const selected = (): string => $$<HTMLElement>('.rd-issue-sheet [role="tab"][aria-selected="true"]').map((t) => t.id).join();
    const title = (): string => $(".rd-issue-sheet__title")!.textContent!;

    it.each(["Overview", "Sub-issues", "Planning", "History"])("shows the Planning tab of the same issue on a click from %s (AC1)", async (from: string) => {
        await openSheet();
        await click(tab(from));
        await click(badge());
        expect(selected()).toBe("rd-issue-tab-planning");
        expect(planning().hidden).toBe(false);
        expect(title()).toBe("Loose");
    });

    it("stays on an issue reached from another one (AC1)", async () => {
        await openChild("acme/widgets#40", { blockedBy: ["acme/widgets#8"] });
        await click(badge());
        expect(selected()).toBe("rd-issue-tab-planning");
        expect(title()).toBe("Moved to");
    });

    // A native button turns Enter and Space into a click; jsdom does not, so this pins what the browser needs.
    it("is a native button the keyboard reaches and whose Enter and Space nothing cancels (AC2)", async () => {
        await openSheet();
        const button: HTMLButtonElement = control()!;
        expect(button.type).toBe("button");
        expect(button.tabIndex).toBe(0);
        expect(button.disabled).toBe(false);
        expect(button.textContent).toBe("Blocked");
        button.focus();
        expect((button.getRootNode() as Document | ShadowRoot).activeElement).toBe(button);
        for (const key of ["Enter", " "]) {
            expect(button.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))).toBe(true);
        }
    });

    it("does nothing when an Open badge is clicked (AC3)", async () => {
        tree["acme/widgets#4"]!.blockedBy = [];
        await openSheet();
        expect(control()).toBeNull();
        await click(badge());
        expect(selected()).toBe("rd-issue-tab-overview");
    });

    it("does nothing when a closed badge is clicked (AC3)", async () => {
        tree["acme/widgets#4"]!.state = "closed";
        await openSheet();
        expect(control()).toBeNull();
        await click(badge());
        expect(selected()).toBe("rd-issue-tab-overview");
    });
});

describe("the author and assignees (story #478)", () => {
    // Answers the issue read with these people, as GitHub's REST issue carries them.
    function people(user: { login: string } | null, assignees: { login: string }[]): void {
        const answer = issueResult("acme/widgets#4") as Extract<GitHubResult, { ok: true }>;
        issueAnswers["acme/widgets#4"] = () => ({ ...answer, body: { ...(answer.body as Record<string, unknown>), user, assignees } });
    }

    it("shows the author's login under Author, as plain text (AC1)", async () => {
        people({ login: "grace" }, []);
        await openPlanning();
        expect(text("Author")).toBe("grace");
        expect(fact("Author").querySelector("a, img")).toBeNull();
    });

    it("reads ghost for an author whose account was deleted (AC1)", async () => {
        people(null, []);
        await openPlanning();
        expect(text("Author")).toBe("ghost");
    });

    it.each([
        [["linus"], "linus"],
        [["linus", "barbara", "ken"], "linus, barbara, ken"],
    ])("shows every assignee's login under Assignees: %j (AC2)", async (logins: string[], shown: string) => {
        people({ login: "grace" }, logins.map((login) => ({ login })));
        await openPlanning();
        expect(text("Assignees")).toBe(shown);
        expect(fact("Assignees").querySelector("a, img")).toBeNull();
    });

    it("reads Unassigned with no assignee (AC3)", async () => {
        people({ login: "grace" }, []);
        await openPlanning();
        expect(text("Assignees")).toBe("Unassigned");
    });

    it("takes both from the one issue read the sheet already makes (AC1, AC2)", async () => {
        people({ login: "grace" }, [{ login: "linus" }]);
        await openPlanning();
        expect(all.filter((r) => r.to !== "backend" && r.path === "/repos/acme/widgets/issues/4")).toHaveLength(1);
        expect(all.filter((r) => r.to !== "backend" && /assignee|\/users/.test(r.path))).toEqual([]);
    });

    it("tells a screen reader the dependencies are loading (AC5)", async () => {
        relationAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>(() => {});
        await openPlanning();
        const told: HTMLElement[] = Array.from(planning().querySelectorAll<HTMLElement>('.rd-issue-deps [role="status"]'));
        expect(told.map((e) => e.textContent)).toEqual(["Loading the dependencies."]);
    });

    it("tells a screen reader the dependencies could not be loaded (AC5)", async () => {
        relationAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openPlanning();
        const told: HTMLElement[] = Array.from(planning().querySelectorAll<HTMLElement>('.rd-issue-deps [role="alert"]'));
        expect(told.map((e) => e.textContent)).toEqual(["The dependencies could not be loaded. The network request failed."]);
        expect(planning().querySelector('.rd-issue-deps [role="status"]')).toBeNull();
    });

    it("announces nothing once the dependencies are read (AC5)", async () => {
        await openPlanning();
        expect(planning().querySelector('.rd-issue-deps [role="status"], .rd-issue-deps [role="alert"]')).toBeNull();
    });
});
