// @vitest-environment jsdom
// Story #301: the Planning tab draws what blocks the issue and what it blocks as one tree
// (epic #296, D6, D8, D9, D10), with the guarantees this story delivers.
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import { dependencySummary, dependencyTree, type DepNode, type DepTree, type ShownIssue } from "./issuedeps.tsx";
import type { Blocker, Dependencies, Related } from "./relations.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const ISSUES: FakeIssue[] = [{ n: 4, title: "Loose" }];

interface Node {
    repo: string;
    num: number;
    title: string;
    state: string;
    type?: string;
    blockedBy: string[];
    blocking: string[];
}

let tree: Record<string, Node>;
let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let github: FakeGitHub;
let issueAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let relationAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;

function node(repo: string, num: number, title: string, extra: Partial<Node> = {}): void {
    tree[`${repo}#${num}`] = { repo, num, title, state: "open", blockedBy: [], blocking: [], ...extra };
}
const key = (num: number): string => `acme/widgets#${num}`;

const issueResult = (k: string): GitHubResult => {
    const n: Node = tree[k]!;
    return {
        ok: true,
        status: 200,
        body: { node_id: idOf(n.repo, n.num), number: n.num, title: n.title, state: n.state, state_reason: null, body_html: "", html_url: "x", type: n.type === undefined ? null : { name: n.type }, parent_issue_url: null, sub_issues_summary: { total: 0, completed: 0, percent_completed: 0 } },
    };
};

const related = (k: string): Record<string, unknown> => {
    const n: Node = tree[k]!;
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

const relationBody = (k: string): Record<string, unknown> => {
    const n: Node = tree[k]!;
    return {
        parent: null,
        issueDependenciesSummary: { blockedBy: openOf(n.blockedBy), totalBlockedBy: n.blockedBy.length },
        blockedBy: {
            totalCount: n.blockedBy.length,
            nodes: n.blockedBy.map((b) => ({
                ...related(b),
                issueDependenciesSummary: { blockedBy: openOf(tree[b]!.blockedBy) },
                blockedBy: { totalCount: tree[b]!.blockedBy.length, nodes: tree[b]!.blockedBy.map(related) },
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

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

async function mount(): Promise<void> {
    unmount?.();
    root.replaceChildren();
    clearGroomingCache();
    github = fakeGitHub({ issues: ISSUES });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (request.to !== "backend" && request.path === "/graphql" && (request.body as { query: string }).query.startsWith("query IssueRelations")) {
                const v = (request.body as { variables: { owner: string; name: string; number: number } }).variables;
                const k: string = `${v.owner}/${v.name}#${v.number}`;
                return relationAnswers[k]?.() ?? relationResult(relationBody(k));
            }
            const m: RegExpMatchArray | null = request.to === "backend" ? null : request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)$/);
            if (!m) {
                return github.request(request);
            }
            const k: string = `${m[1]}#${m[2]}`;
            return issueAnswers[k]?.() ?? issueResult(k);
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
    issueAnswers = {};
    relationAnswers = {};
    tree = {};
    node("acme/widgets", 4, "Loose", { blockedBy: [key(8), key(9)], blocking: [key(10), key(11)] });
    node("acme/widgets", 8, "Open blocker", { type: "Epic", blockedBy: [key(20), key(21), key(4), key(22), key(23), key(24)] });
    node("acme/widgets", 9, "Done blocker", { state: "closed", blockedBy: [key(20)] });
    node("acme/widgets", 10, "Waiting one");
    node("acme/widgets", 11, "Finished one", { state: "closed" });
    for (const n of [20, 21, 22, 23]) {
        node("acme/widgets", n, `Upstream ${n}`);
    }
    node("acme/widgets", 24, "Upstream done", { state: "closed" });
    node("acme/planning", 7, "Far issue");
    await mount();
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const sheet = (): HTMLElement => $<HTMLElement>(".rd-issue-sheet")!;
const tab = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('.rd-issue-sheet [role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const deps = (): HTMLElement => $<HTMLElement>(".rd-issue-deps")!;
const summary = (): string => $(".rd-issue-deps__summary")!.textContent!;
const groups = (): HTMLElement[] => $$<HTMLElement>(".rd-deps__tree > .rd-deps__group");
const rows = (group: number): HTMLElement[] => Array.from(groups()[group]!.querySelectorAll<HTMLElement>(".rd-dep-tree__row"));
const word = (el: Element): string => el.querySelector(".rd-dep-node__state")!.textContent!;
const nodeLink = (el: Element): HTMLAnchorElement => el.querySelector<HTMLAnchorElement>("a.rd-dep-node__open")!;
const chain = (el: Element): string | null => el.querySelector(".rd-dep-chain")?.textContent ?? null;
const chainLinks = (el: Element): HTMLAnchorElement[] => Array.from(el.querySelectorAll<HTMLAnchorElement>(".rd-dep-chain a"));
const list = (): HTMLDetailsElement => $<HTMLDetailsElement>(".rd-issue-deps__more")!;
const heading = (): string => $(".rd-issue-sheet__title")!.textContent!;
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
async function openPlanning(): Promise<void> {
    await click(opener());
    await click(tab("Planning"));
}

function random(seed: number): (n: number) => number {
    let s: number = seed;
    // The high bits: the low bits of this generator repeat quickly.
    return (n: number): number => Math.floor(((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
}

// Random dependencies as the relations read gives them, with some counted but not listed.
function randomDependencies(next: (n: number) => number): { dependencies: Dependencies; shown: ShownIssue } {
    const related = (num: number): Related => ({ repo: next(4) === 0 ? "acme/planning" : "acme/widgets", num, title: `T${num}`, href: `https://github.com/acme/widgets/issues/${num}`, kind: null, state: next(2) === 0 ? "open" : "closed" });
    const shownState: boolean | undefined = [true, false, undefined][next(3)];
    const self: Related = { repo: "acme/widgets", num: 4, title: "Self", href: "https://github.com/acme/widgets/issues/4", kind: null, state: shownState === false ? "closed" : "open" };
    const openIn = (issues: Related[]): number => issues.filter((i) => i.state === "open").length;
    const blockedBy: Blocker[] = Array.from({ length: next(4) }, (_, i) => {
        const blockers: Related[] = Array.from({ length: next(7) }, (__, j) => related(100 + i * 10 + j));
        if (next(3) === 0) {
            blockers.splice(next(blockers.length + 1), 0, self);
        }
        const hidden: number = next(3);
        return { ...related(8 + i), blockers, blockersTotal: blockers.length + hidden, openBlockers: openIn(blockers) + next(hidden + 1) };
    });
    const blocking: Related[] = Array.from({ length: next(4) }, (_, i) => related(50 + i));
    const unlisted: number = next(3);
    return {
        shown: { repo: "acme/widgets", num: 4, open: shownState },
        dependencies: { blockedBy, blocking, blockedByTotal: blockedBy.length + unlisted, blockingTotal: blocking.length + next(3), openBlockers: openIn(blockedBy) + next(unlisted + 1) },
    };
}

describe("the dependency tree (story #301)", () => {
    it("reads Blocked by above the issue, the issue highlighted, and Blocks below", async () => {
        await openPlanning();
        expect(groups()).toHaveLength(3);
        expect(groups()[0]!.querySelector("h4")!.textContent).toBe("Blocked by 2");
        expect(groups()[2]!.querySelector("h4")!.textContent).toBe("Blocks 2");
        const self: HTMLElement = groups()[1]!.querySelector<HTMLElement>(".rd-dep-node--this")!;
        expect(self.getAttribute("aria-current")).toBe("true");
        expect(self.textContent).toContain("#4");
        expect(self.textContent).toContain("Loose");
        expect(word(self)).toBe("Open");
        expect(self.querySelector("a")).toBeNull();
        expect(rows(0).map((r) => nodeLink(r).querySelector(".rd-ref__num")!.textContent)).toEqual(["#8", "#9"]);
        expect(rows(2).map((r) => nodeLink(r).querySelector(".rd-ref__num")!.textContent)).toEqual(["#10", "#11"]);
    });

    it("reads Nothing blocks it and Nothing waits on it for an empty side, with the issue still on the trunk", async () => {
        Object.assign(tree[key(4)]!, { blockedBy: [], blocking: [] });
        await openPlanning();
        expect(groups()[0]!.querySelector(".rd-deps__empty")!.textContent).toBe("Nothing blocks it");
        expect(groups()[2]!.querySelector(".rd-deps__empty")!.textContent).toBe("Nothing waits on it");
        expect(groups()[1]!.querySelector(".rd-dep-node--this")).not.toBeNull();
        expect(deps().querySelector(".rd-dep-tree")).toBeNull();
    });

    it("opens a node's issue on the same sheet on a plain click, a blocker's name too (296:G2)", async () => {
        await openPlanning();
        await click(nodeLink(rows(0)[0]!));
        expect(heading()).toBe("Open blocker");
        await escape();
        await openPlanning();
        await click(nodeLink(rows(2)[0]!));
        expect(heading()).toBe("Waiting one");
        await escape();
        await openPlanning();
        await click(chainLinks(rows(0)[0]!)[0]!);
        expect(heading()).toBe("Upstream 20");
    });

    it("leaves every other way of following a node or a blocker's name to GitHub (296:G2)", async () => {
        await openPlanning();
        for (const link of [nodeLink(rows(0)[0]!), nodeLink(rows(2)[0]!), chainLinks(rows(0)[0]!)[0]!]) {
            expect(link.getAttribute("href")).toMatch(/^https:\/\/github\.com\/acme\/widgets\/issues\/\d+$/);
            expect(link.target).toBe("_blank");
            for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
                expect((await click(link, init)).defaultPrevented).toBe(false);
            }
        }
        expect(heading()).toBe("Loose");
        expect(deps().querySelector("a a")).toBeNull();
    });

    it("shows a node and a blocker's name of another repository with ↗, repository name and full link name (296:G12)", async () => {
        tree[key(4)]!.blockedBy = ["acme/planning#7", key(8)];
        tree[key(8)]!.blockedBy = ["acme/planning#7"];
        await openPlanning();
        for (const link of [nodeLink(rows(0)[0]!), chainLinks(rows(0)[1]!)[0]!]) {
            expect(link.querySelector(".rd-ref__num")!.textContent).toBe("↗7");
            expect(link.querySelector(".rd-ref__repo")!.textContent).toBe("planning");
            expect(link.getAttribute("aria-label")).toBe("acme/planning#7 Far issue");
        }
    });

    it("shows each node's type glyph as its backlog row would (296:G1)", async () => {
        tree[key(4)]!.type = "Bug";
        await openPlanning();
        const kind = (el: Element): string | null => el.querySelector(".rd-ref__icon")!.getAttribute("data-kind");
        expect(kind(rows(0)[0]!)).toBe("epic");
        expect(kind(rows(0)[1]!)).toBe("unknown");
        expect(kind(groups()[1]!)).toBe("bug");
    });
});

describe("lines and state words (story #301)", () => {
    it("marks an open blocker's line and word, a resolved one's, and a waiting issue's (296:G17)", async () => {
        await openPlanning();
        expect(rows(0).map((r) => [r.className, word(r)])).toEqual([
            ["rd-dep-tree__row rd-dep-tree__row--open", "Open"],
            ["rd-dep-tree__row rd-dep-tree__row--resolved", "Closed"],
        ]);
        expect(rows(2).map((r) => [r.className, word(r)])).toEqual([
            ["rd-dep-tree__row rd-dep-tree__row--waiting", "Waiting"],
            ["rd-dep-tree__row rd-dep-tree__row--waiting", "Closed"],
        ]);
        expect(groups()[0]!.querySelector(".rd-dep-tree--in")!.className).toContain("rd-dep-tree--open");
        expect(groups()[0]!.querySelector(".rd-deps__group-head--danger")).not.toBeNull();
        expect(groups()[2]!.querySelector(".rd-dep-tree--out")).not.toBeNull();
    });

    it("turns the trunk above to resolved when no blocker is open (296:G17)", async () => {
        tree[key(8)]!.state = "closed";
        await openPlanning();
        expect(groups()[0]!.querySelector(".rd-dep-tree--in")!.className).toContain("rd-dep-tree--resolved");
        expect(deps().querySelector(".rd-deps__group-head--danger")).toBeNull();
    });

    it("says a blocked issue's own state, not Waiting, once the shown issue is closed (296:G17)", async () => {
        tree[key(4)]!.state = "closed";
        await openPlanning();
        expect(rows(2).map(word)).toEqual(["Open", "Closed"]);
        expect(word(groups()[1]!)).toBe("Closed");
    });

    it("gives each node the line and word its state calls for, for any dependencies (296:G17)", () => {
        const next = random(17);
        for (let round = 0; round < 500; round++) {
            const { dependencies, shown } = randomDependencies(next);
            const built: DepTree = dependencyTree(dependencies, shown);
            for (const n of built.blockedBy.nodes) {
                expect(n.line).toBe(n.issue.state === "open" ? "open" : "resolved");
                expect(n.word).toBe(n.issue.state === "open" ? "Open" : "Closed");
            }
            for (const n of built.blocking.nodes) {
                expect(n.line).toBe("waiting");
                const waits: boolean = n.issue.state === "open" && shown.open === true;
                expect(n.word).toBe(waits ? "Waiting" : n.issue.state === "open" ? "Open" : "Closed");
            }
        }
    });

    it("draws the open line red and solid, the resolved one done and dashed, the waiting one muted and solid (296:G17)", () => {
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        const rule = (selector: string): string => css.split("}").find((r) => r.split("{")[0]!.split(",").some((s) => s.trim().endsWith(selector)))!.split("{")[1]!;
        for (const scope of ["row", "tree"]) {
            const open: string = rule(scope === "row" ? ".rd-dep-tree__row--open" : ".rd-dep-tree--open");
            expect(open).toContain("--rail-color: var(--rd-danger)");
            expect(open).toContain("--rail-style: solid");
            const resolved: string = rule(scope === "row" ? ".rd-dep-tree__row--resolved" : ".rd-dep-tree--resolved");
            expect(resolved).toContain("--rail-color: var(--rd-done)");
            expect(resolved).toContain("--rail-style: dashed");
        }
        const waiting: string = rule(".rd-dep-tree__row");
        expect(waiting).toContain("--rail-color: var(--rd-border-control)");
        expect(waiting).toContain("--rail-style: solid");
        expect(css).not.toMatch(/\.rd-dep-node--this[^{]*\{[^}]*box-shadow/);
    });
});

describe("what blocks a blocker (story #301)", () => {
    it("names up to three open blockers of an open blocker, other than the shown issue, and counts the rest (296:G23)", async () => {
        await openPlanning();
        expect(chainLinks(rows(0)[0]!).map((a) => a.querySelector(".rd-ref__num")!.textContent)).toEqual(["#20", "#21", "#22"]);
        expect(chain(rows(0)[0]!)).toMatch(/^blocked by/);
        expect(chain(rows(0)[0]!)).toContain("and 1 more");
        // A closed blocker names nothing, though it has an open blocker.
        expect(chain(rows(0)[1]!)).toBeNull();
        expect(rows(2).map(chain)).toEqual([null, null]);
    });

    it("counts blockers it cannot list, and names nothing when the shown issue is the only one (296:G23)", async () => {
        tree[key(8)]!.blockedBy = [key(4)];
        await openPlanning();
        expect(chain(rows(0)[0]!)).toBeNull();
        await escape();
        const body = relationBody(key(4)) as { blockedBy: { nodes: { issueDependenciesSummary: { blockedBy: number }; blockedBy: { totalCount: number; nodes: unknown[] } }[] } };
        Object.assign(body.blockedBy.nodes[0]!, { issueDependenciesSummary: { blockedBy: 2 }, blockedBy: { totalCount: 2, nodes: [null, null] } });
        relationAnswers[key(4)] = () => relationResult(body, [{ type: "FORBIDDEN", path: ["repository", "issue", "blockedBy", "nodes", 0, "blockedBy", "nodes", 0] }]);
        await openPlanning();
        expect(chain(rows(0)[0]!)).toBe("blocked by 2 more");
    });

    it("names at most three open issues other than the shown one and counts every other, for any dependencies (296:G23)", () => {
        const next = random(23);
        const isShown = (i: Related): boolean => i.repo === "acme/widgets" && i.num === 4;
        for (let round = 0; round < 500; round++) {
            const { dependencies, shown } = randomDependencies(next);
            const built: DepTree = dependencyTree(dependencies, shown);
            built.blockedBy.nodes.forEach((n: DepNode, i: number) => {
                const blocker: Blocker = dependencies.blockedBy[i]!;
                if (blocker.state !== "open") {
                    expect([n.blockers, n.more]).toEqual([[], 0]);
                    return;
                }
                const others: Related[] = blocker.blockers.filter((b) => b.state === "open" && !isShown(b));
                const self: number = blocker.blockers.some((b) => b.state === "open" && isShown(b)) ? 1 : 0;
                expect(n.blockers).toEqual(others.slice(0, 3));
                expect(n.blockers.length + n.more).toBe(blocker.openBlockers - self);
            });
            for (const n of built.blocking.nodes) {
                expect([n.blockers, n.more]).toEqual([[], 0]);
            }
        }
    });

    it("leaves the shown issue out of the count when GitHub lists the blocker among those it blocks (296:G23)", () => {
        const issue: Related = { repo: "acme/widgets", num: 8, title: "B", href: "https://github.com/acme/widgets/issues/8", kind: null, state: "open" };
        const built: DepTree = dependencyTree(
            { blockedBy: [{ ...issue, blockers: [], blockersTotal: 1, openBlockers: 1 }], blocking: [issue], blockedByTotal: 1, blockingTotal: 1, openBlockers: 1 },
            { repo: "acme/widgets", num: 4, open: true },
        );
        expect(built.blockedBy.nodes[0]!.more).toBe(0);
    });
});

describe("around the tree (story #301)", () => {
    it("shows the heading, summary, tree, legend and a closed list, in that order (296:G22)", async () => {
        await openPlanning();
        expect(Array.from(deps().children).map((c) => c.className)).toEqual(["rd-issue-deps__heading", "rd-issue-deps__summary", "rd-deps__tree", "rd-issue-deps__legend", "rd-issue-deps__more"]);
        expect(deps().querySelector("h3")!.textContent).toBe("Dependencies");
        expect(summary()).toBe("Blocked by 2 issues (1 open), blocks 2.");
        expect($(".rd-issue-deps__legend")!.textContent).toBe("Open blockerResolvedWaitingArrows point at the issue that waits");
        expect(list().open).toBe(false);
        expect(list().querySelector("summary")!.textContent).toBe("Show as a list");
    });

    it("reads No dependencies recorded only when both totals are zero (296:G22)", async () => {
        Object.assign(tree[key(4)]!, { blockedBy: [], blocking: [] });
        await openPlanning();
        expect(summary()).toBe("No dependencies recorded.");
        await escape();
        tree[key(4)]!.blocking = [key(10)];
        await openPlanning();
        expect(summary()).toBe("Blocked by 0 issues, blocks 1.");
    });

    it("words the summary from the totals, for any dependencies (296:G22, 296:G13)", () => {
        const next = random(22);
        for (let round = 0; round < 500; round++) {
            const { dependencies } = randomDependencies(next);
            const { blockedByTotal, blockingTotal, openBlockers, blockedBy } = dependencies;
            const text: string = dependencySummary(dependencies);
            expect(text === "No dependencies recorded.").toBe(blockedByTotal === 0 && blockingTotal === 0);
            if (blockedByTotal + blockingTotal === 0) {
                continue;
            }
            expect(text).toContain(`Blocked by ${blockedByTotal} ${blockedByTotal === 1 ? "issue" : "issues"}`);
            expect(text).toContain(`blocks ${blockingTotal}.`);
            expect(text.includes("open")).toBe(openBlockers > 0 || (blockedByTotal > 0 && blockedByTotal === blockedBy.length));
            if (openBlockers > 0) {
                expect(text).toContain(`(${openBlockers} open)`);
            }
        }
    });

    it("states in the list the same relations as the tree (296:G22)", async () => {
        const rowsOf = (): string[][] =>
            Array.from(list().querySelectorAll(".rd-issue-deps__list li")).map((li) => [li.querySelector("a")!.getAttribute("href")!, li.querySelector(".rd-pill")!.textContent!, li.querySelector(".rd-dep-chain")?.textContent ?? ""]);
        const treeOf = (): string[][] => [...rows(0), ...rows(2)].map((r) => [nodeLink(r).getAttribute("href")!, word(r), chain(r) ?? ""]);
        await openPlanning();
        expect(Array.from(list().querySelectorAll("h4")).map((h) => h.textContent)).toEqual(["Blocked by", "Blocks"]);
        expect(rowsOf()).toEqual(treeOf());
        const next = random(5);
        const pool: number[] = [8, 9, 10, 11, 20, 24];
        for (let round = 0; round < 8; round++) {
            await escape();
            tree[key(4)]!.blockedBy = pool.filter(() => next(2) === 0).map(key);
            tree[key(4)]!.blocking = pool.filter(() => next(3) === 0).map(key);
            await openPlanning();
            expect(rowsOf()).toEqual(treeOf());
        }
    });
});

describe("what is not known (story #301)", () => {
    const absent: RegExp = /Nothing blocks it|Nothing waits on it|No dependencies recorded/;

    it("draws no tree and states no absence while the dependencies load (296:G13)", async () => {
        relationAnswers[key(4)] = () => new Promise<GitHubResult>(() => {});
        await openPlanning();
        expect(summary()).toBe("Loading the dependencies.");
        expect($(".rd-deps__tree")).toBeNull();
        expect(deps().textContent).not.toMatch(absent);
        expect(list().open).toBe(false);
    });

    it("says why the dependencies could not be read, and states no absence (296:G13)", async () => {
        relationAnswers[key(4)] = () => ({ ok: false, kind: "network" });
        await openPlanning();
        expect(summary()).toBe("The dependencies could not be loaded. The network request failed.");
        expect($(".rd-deps__tree")).toBeNull();
        expect(deps().textContent).not.toMatch(absent);
    });

    it("says how many blockers and blocked issues are not shown, and not that there are none (296:G13)", async () => {
        const body = relationBody(key(4)) as { blockedBy: { nodes: unknown[] }; blocking: { nodes: unknown[] } };
        body.blockedBy.nodes = [null, null];
        body.blocking.nodes = [null, null];
        relationAnswers[key(4)] = () => relationResult(body, [{ type: "FORBIDDEN", path: ["repository", "issue", "blockedBy", "nodes", 0] }]);
        await openPlanning();
        expect(groups()[0]!.textContent).toBe("Blocked by 22 more not shown");
        expect(groups()[2]!.textContent).toBe("Blocks 22 more not shown");
        expect(deps().textContent).not.toMatch(absent);
        expect(summary()).toBe("Blocked by 2 issues (1 open), blocks 2.");
        expect(list().textContent).toContain("2 more not shown");
    });

    it("reads an empty side only for a total of zero, for any dependencies (296:G13)", () => {
        const next = random(13);
        for (let round = 0; round < 500; round++) {
            const { dependencies, shown } = randomDependencies(next);
            const built: DepTree = dependencyTree(dependencies, shown);
            expect(built.blockedBy.total).toBe(dependencies.blockedByTotal);
            expect(built.blocking.total).toBe(dependencies.blockingTotal);
            for (const side of [built.blockedBy, built.blocking]) {
                expect(side.nodes.length + side.unlisted).toBe(side.total);
            }
        }
    });

    it("keeps the tree when the issue itself could not be read (296:G9)", async () => {
        issueAnswers[key(4)] = () => ({ ok: false, kind: "network" });
        await click(opener());
        expect(sheet().textContent).toContain("This issue could not be loaded.");
        expect(rows(0)).toHaveLength(2);
        expect(rows(2).map(word)).toEqual(["Open", "Closed"]);
        const self: Element = groups()[1]!.querySelector(".rd-dep-node--this")!;
        expect(self.textContent).toBe("#4Loose");
    });
});

describe("the tree at any width (story #301)", () => {
    const handle = (): HTMLElement => $<HTMLElement>('.rd-issue-sheet [role="separator"]')!;
    const press = async (k: string): Promise<void> => {
        await act(async () => void handle().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
        await settle();
    };

    it("keeps one layout down to 360 pixels, measuring and redrawing nothing on resize (296:G20)", async () => {
        await openPlanning();
        const before: string = deps().innerHTML;
        const changes: MutationRecord[] = [];
        const observer: MutationObserver = new MutationObserver((m) => changes.push(...m));
        observer.observe(deps(), { subtree: true, childList: true, attributes: true, characterData: true });
        const inTree: Element[] = [];
        const rect = Element.prototype.getBoundingClientRect;
        vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element): DOMRect {
            if (this.closest(".rd-issue-deps")) {
                inTree.push(this);
            }
            return rect.call(this);
        });
        for (let i = 0; i < 30 && Number(handle().getAttribute("aria-valuenow")) > 360; i++) {
            await press("ArrowRight");
        }
        expect(handle().getAttribute("aria-valuenow")).toBe("360");
        await act(async () => void window.dispatchEvent(new Event("resize")));
        await settle();
        observer.disconnect();
        expect(inTree).toEqual([]);
        expect(changes).toEqual([]);
        expect(deps().innerHTML).toBe(before);
    });

    it("wraps every title and has no rule that changes with the width (296:G20)", () => {
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        const rules: string[] = css.split("}").filter((r) => /rd-dep|rd-issue-deps/.test(r.split("{")[0]!));
        expect(rules.some((r) => /\.rd-ref__title/.test(r) && /white-space: normal/.test(r))).toBe(true);
        for (const r of rules) {
            expect(r).not.toMatch(/line-clamp|text-overflow: ellipsis|@media|@container|min-width: [1-9]/);
        }
        for (const block of css.split(/@(?:media|container)/).slice(1)) {
            expect(block.slice(0, block.indexOf("}\n}") + 1)).not.toMatch(/rd-dep|rd-issue-deps/);
        }
    });

    it("styles the tree in the design system, with theme colours only (296:G35)", () => {
        const read = (path: string): string => readFileSync(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");
        const mine: RegExp = /rd-dep|rd-issue-deps/;
        const rules: string[] = read("../../design-system/components.css").split("}").filter((r) => mine.test(r.split("{")[0]!));
        expect(rules.length).toBeGreaterThan(20);
        for (const r of rules) {
            expect(r.split("{")[1]).not.toMatch(/#[0-9a-f]{3}|rgb|hsl/i);
        }
        expect(read("./app.css")).not.toMatch(mine);
    });
});
