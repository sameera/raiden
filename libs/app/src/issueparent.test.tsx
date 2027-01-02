// @vitest-environment jsdom
// Story #297: the top of the Issue View sheet shows the issue's type, state and parent (epic #296,
// D1, D2, D3, D6), with the guarantees this story delivers.
import { readFileSync } from "node:fs";
import { URL as NodeURL, fileURLToPath } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import { issueKind, workItemKind } from "./workitemicon.tsx";
import { parentState, readRelations, type ParentRef, type RelationsRead } from "./relations.ts";
import { nexusLabels, stateText } from "./issuestrip.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SPRINTS = [{ id: "a", field: "F", iteration: "a", name: "Sprint a", start: "2026-10-05", end: "2026-10-18", origin: "github" }];
const ISSUES: FakeIssue[] = [{ n: 4, title: "Loose", issueType: "Bug" }];

interface Node {
    repo: string;
    num: number;
    title: string;
    state: string;
    reason: string | null;
    type?: string;
    labels: string[];
    parent?: string;
    children: string[];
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

function node(repo: string, num: number, title: string, extra: Partial<Node> = {}): void {
    tree[`${repo}#${num}`] = { repo, num, title, state: "open", reason: null, labels: [], children: [], ...extra };
}

const issueResult = (key: string): GitHubResult => {
    const n: Node = tree[key]!;
    const parent: Node | undefined = n.parent === undefined ? undefined : tree[n.parent];
    return {
        ok: true,
        status: 200,
        body: {
            number: n.num,
            title: n.title,
            state: n.state,
            state_reason: n.reason,
            body_html: `<p>Body of ${n.title}</p>`,
            html_url: "x",
            type: n.type === undefined ? null : { name: n.type },
            labels: n.labels.map((name: string) => ({ name })),
            parent_issue_url: parent ? `https://api.github.com/repos/${parent.repo}/issues/${parent.num}` : null,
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
            number: n.num,
            title: n.title,
            state: n.state,
            type: n.type === undefined ? null : { name: n.type },
            labels: n.labels.map((name: string) => ({ name })),
            html_url: `https://github.com/${n.repo}/issues/${n.num}`,
            repository_url: `https://api.github.com/repos/${n.repo}`,
        };
    }),
});

const parentNode = (key: string): Record<string, unknown> => {
    const n: Node = tree[key]!;
    return {
        number: n.num,
        title: n.title,
        state: n.state.toUpperCase(),
        url: `https://github.com/${n.repo}/issues/${n.num}`,
        repository: { nameWithOwner: n.repo },
        issueType: n.type === undefined ? null : { name: n.type },
        labels: { nodes: n.labels.map((name: string) => ({ name })) },
    };
};

const relationResult = (parent: Record<string, unknown> | null, errors?: Record<string, unknown>[]): GitHubResult => ({
    ok: true,
    status: 200,
    body: { data: { repository: { issue: { parent } } }, ...(errors ? { errors } : {}) },
});

const isRelations = (request: GitHubRequest): boolean => request.path === "/graphql" && (request.body as { query: string }).query.startsWith("query IssueRelations");

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

async function mount(issues: FakeIssue[] = ISSUES): Promise<void> {
    unmount?.();
    root.replaceChildren();
    clearGroomingCache();
    github = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true } });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            if (request.to !== "backend" && isRelations(request)) {
                const v = (request.body as { variables: { owner: string; name: string; number: number } }).variables;
                const key: string = `${v.owner}/${v.name}#${v.number}`;
                const parent: string | undefined = tree[key]!.parent;
                return relationAnswers[key]?.() ?? relationResult(parent === undefined ? null : parentNode(parent));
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
    tree = {};
    node("acme/widgets", 4, "Loose", { type: "Bug", parent: "acme/widgets#2", children: ["acme/widgets#31"] });
    node("acme/widgets", 2, "The epic", { labels: ["epic"] });
    node("acme/widgets", 31, "Child", { parent: "acme/widgets#4" });
    node("acme/planning", 7, "Far parent", { type: "Initiative" });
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
const strip = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet__meta");
const parentPart = (): HTMLElement => $<HTMLElement>(".rd-issue-sheet__parent")!;
const parentLink = (): HTMLAnchorElement | null => $<HTMLAnchorElement>(".rd-issue-sheet__parent a");
const title = (): string => $(".rd-issue-sheet__title")!.textContent!;
const headKind = (): string | null => $(".rd-issue-sheet__head .rd-ref__icon")?.getAttribute("data-kind") ?? null;
const rowKind = (num: number): string => $(`.rd-lb-row[data-num="${num}"] .rd-ref__icon`)!.getAttribute("data-kind")!;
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

function random(seed: number): (n: number) => number {
    let s: number = seed;
    return (n: number): number => Math.floor(((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
}

const TYPES: (string | null)[] = [null, "Bug", "Epic", "Story", "Task", "Initiative", "Milestone", "Decision Record", "Chore"];
const LABELS: string[] = ["epic", "story", "type: bug", "decision-record", "needs-refinement", "help wanted"];

describe("the type glyph (story #297)", () => {
    it("shows the glyph of the issue's backlog row before the number in the header (296:G1)", async () => {
        const cases: [string | undefined, string[]][] = [["Bug", []], [undefined, ["epic"]], ["Story", ["bug"]], [undefined, []]];
        for (const [type, labels] of cases) {
            Object.assign(tree["acme/widgets#4"]!, { type, labels });
            await mount([{ n: 4, title: "Loose", issueType: type, labels }]);
            await openSheet();
            expect(headKind()).toBe(rowKind(4));
            const inLink: Element[] = Array.from($(".rd-issue-sheet__link")!.children);
            expect(inLink.slice(0, 3).map((c) => c.className)).toEqual(["rd-ref__icon", "rd-ref__num rd-issue-sheet__num", "rd-ref__title rd-issue-sheet__title"]);
            expect(title()).toBe("Loose");
            await escape();
        }
    });

    it("shows the parent reference with the glyph of the parent's backlog row (296:G1)", async () => {
        await mount([...ISSUES, { n: 2, title: "The epic", labels: ["epic"] }]);
        await openSheet();
        expect(parentLink()!.querySelector(".rd-ref__icon")!.getAttribute("data-kind")).toBe(rowKind(2));
        expect(rowKind(2)).toBe("epic");
    });

    it("reads the same kind from every read's shape as a backlog row does, for any type and labels (296:G1)", () => {
        const next = random(3);
        for (let round = 0; round < 500; round++) {
            const type: string | null = TYPES[next(TYPES.length)]!;
            const labels: string[] = Array.from({ length: next(3) }, () => LABELS[next(LABELS.length)]!);
            const row = workItemKind(type, labels);
            const shaped = { name: type };
            expect(issueKind(type === null ? null : shaped, labels.map((name) => ({ name })))).toBe(row);
            const read: RelationsRead = readRelations(
                relationResult({ number: 1, title: "P", state: "OPEN", url: "https://github.com/acme/widgets/issues/1", repository: { nameWithOwner: "acme/widgets" }, issueType: type === null ? null : shaped, labels: { nodes: labels.map((name) => ({ name })) } }),
            );
            expect(read.status === "done" && read.parent!.kind).toBe(row);
        }
    });
});

describe("the strip over the tabs (story #297)", () => {
    it("starts with the state chip, above the tabs, with no chip left in the header (296:G3)", async () => {
        const cases: [string, string | null, string, string][] = [
            ["open", null, "Open", "rd-pill--success"],
            ["closed", "completed", "Closed", "rd-pill--done"],
            ["closed", "not_planned", "Closed as not planned", "rd-pill--done"],
            ["closed", "duplicate", "Closed as duplicate", "rd-pill--done"],
        ];
        for (const [state, reason, text, tone] of cases) {
            Object.assign(tree["acme/widgets#4"]!, { state, reason });
            await openSheet();
            const chip: Element = strip()!.firstElementChild!;
            expect(chip.textContent).toBe(text);
            expect(chip.classList.contains("rd-pill")).toBe(true);
            expect(chip.classList.contains(tone)).toBe(true);
            expect(strip()!.previousElementSibling!.classList.contains("rd-issue-sheet__head")).toBe(true);
            expect(strip()!.nextElementSibling!.getAttribute("role")).toBe("tablist");
            expect($(".rd-issue-sheet__head .rd-pill")).toBeNull();
            await escape();
        }
    });

    it("words any state as Open or Closed first, for any reason (296:G3)", () => {
        const next = random(9);
        const reasons: (string | null)[] = [null, "completed", "not_planned", "duplicate", "reopened", "", "something_new"];
        for (let round = 0; round < 200; round++) {
            const closed: boolean = next(2) === 0;
            const text: string = stateText(closed ? "closed" : "open", reasons[next(reasons.length)]!);
            expect(text.startsWith(closed ? "Closed" : "Open")).toBe(true);
        }
    });

    it("shows the parent after the state, and opens it on the same sheet on a plain click (296:G2)", async () => {
        await openSheet();
        expect(strip()!.children[1]).toBe(parentPart());
        expect(parentPart().textContent).toBe("Parent#2The epic");
        expect(parentLink()!.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/2");
        expect((await click(parentLink()!)).defaultPrevented).toBe(true);
        expect(title()).toBe("The epic");
        expect($$(".rd-issue-sheet")).toHaveLength(1);
    });

    it("leaves every other way of following the parent to the browser (296:G2)", async () => {
        const next = random(5);
        await openSheet();
        for (let round = 0; round < 24; round++) {
            const init: MouseEventInit = { button: next(2), ctrlKey: next(2) === 1, metaKey: next(2) === 1, shiftKey: next(2) === 1, altKey: next(2) === 1 };
            if (init.button === 0 && !init.ctrlKey && !init.metaKey && !init.shiftKey && !init.altKey) {
                continue;
            }
            expect((await click(parentLink()!, init)).defaultPrevented, JSON.stringify(init)).toBe(false);
            expect(title()).toBe("Loose");
        }
        const menu: MouseEvent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
        await act(async () => void parentLink()!.dispatchEvent(menu));
        expect(menu.defaultPrevented).toBe(false);
    });

    it("reads Top level · no parent only after GitHub has answered that there is none (296:G4)", async () => {
        tree["acme/widgets#4"]!.parent = undefined;
        let answer: (value: GitHubResult) => void = () => {};
        relationAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>((resolve) => void (answer = resolve));
        await openSheet();
        expect(parentPart().textContent).toBe("Loading the parent.");
        expect(sheet()!.textContent).not.toContain("Top level");
        await act(async () => answer(relationResult(null)));
        await settle();
        expect(parentPart().textContent).toBe("Top level · no parent");
        expect(parentPart().classList.contains("rd-issue-sheet__parent--none")).toBe(true);
    });

    it("says there is no parent for exactly one state of the two reads (296:G4)", () => {
        const next = random(13);
        const parent: ParentRef = { repo: "acme/widgets", num: 2, title: "P", href: "https://github.com/acme/widgets/issues/2", kind: null };
        for (let round = 0; round < 300; round++) {
            const reads: (RelationsRead | null)[] = [null, { status: "failed", kind: "other" }, { status: "done", parent: null, hidden: false }, { status: "done", parent: null, hidden: true }, { status: "done", parent, hidden: false }];
            const at: number = next(reads.length);
            const named: boolean = next(2) === 0;
            expect(parentState(reads[at]!, named).status === "none").toBe(at === 2 && !named);
        }
    });

    it("says why the parent could not be read, and never that there is none (296:G5)", async () => {
        const failures: [() => GitHubResult | Promise<GitHubResult>, RegExp][] = [
            [() => ({ ok: false, kind: "permission" }), /permission/],
            [() => ({ ok: false, kind: "sign-in-needed" }), /sign-in has ended/],
            [() => ({ ok: false, kind: "network" }), /network request failed/],
            [() => ({ ok: false, kind: "rate-limit" }), /rate limit/],
            [() => ({ ok: false, kind: "other" }), /GitHub did not return it/],
            [() => relationResult(null, [{ type: "RATE_LIMITED" }]), /rate limit/],
            [() => relationResult(null, [{ type: "INTERNAL", path: ["repository", "issue", "parent"] }]), /GitHub did not return it/],
            [() => ({ ok: true, status: 200, body: { data: { repository: { issue: {} } } } }), /GitHub did not return it/],
            [() => ({ ok: true, status: 200, body: { data: { repository: { issue: null } } } }), /GitHub did not return it/],
            [() => Promise.reject(new Error("offline")), /network request failed/],
        ];
        for (const [answer, reason] of failures) {
            relationAnswers["acme/widgets#4"] = answer;
            await openSheet();
            expect(parentPart().textContent).toMatch(/^The parent could not be loaded\./);
            expect(parentPart().textContent).toMatch(reason);
            expect(parentLink()).toBeNull();
            expect(sheet()!.textContent).not.toContain("Top level");
            await escape();
        }
    });

    it("says a parent the lead cannot read is not visible, however GitHub says so (296:G5)", async () => {
        const hidden: (() => GitHubResult)[] = [
            () => relationResult(null),
            () => relationResult(null, [{ type: "FORBIDDEN", path: ["repository", "issue", "parent"] }]),
            () => relationResult(null, [{ type: "NOT_FOUND", path: ["repository", "issue", "parent", "repository"] }]),
        ];
        for (const answer of hidden) {
            relationAnswers["acme/widgets#4"] = answer;
            await openSheet();
            expect(parentPart().textContent).toBe("The parent is not visible to you.");
            expect(sheet()!.textContent).not.toContain("Top level");
            await escape();
        }
    });

    it("names a parent only when GitHub returned that one, for any reads (296:G5)", () => {
        const next = random(19);
        for (let round = 0; round < 300; round++) {
            const num: number = 1 + next(999);
            const node: Record<string, unknown> = { number: num, title: `T${num}`, state: "OPEN", url: `https://github.com/acme/widgets/issues/${num}`, repository: { nameWithOwner: "acme/widgets" }, issueType: null, labels: { nodes: [] } };
            const broken: string | null = next(2) === 0 ? ["number", "title", "url", "repository"][next(4)]! : null;
            if (broken !== null) {
                delete node[broken];
            }
            const state = parentState(readRelations(relationResult(node)), next(2) === 0);
            expect(state.status).toBe(broken === null ? "link" : "failed");
            if (state.status === "link") {
                expect([state.parent.num, state.parent.title, state.parent.href]).toEqual([num, `T${num}`, node.url]);
            }
        }
    });

    it("keeps the description and sub-issues when the parent read fails (296:G9)", async () => {
        relationAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        expect($(".rd-issue-sheet__body")!.textContent).toBe("Body of Loose");
        expect($$(".rd-issue-sheet__children li")).toHaveLength(1);
        expect(strip()!.firstElementChild!.textContent).toBe("Open");
    });

    it("keeps the parent when the sub-issues or the issue could not be read (296:G9)", async () => {
        childAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        expect(parentLink()!.textContent).toContain("The epic");
        await escape();
        issueAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        await openSheet();
        expect(sheet()!.textContent).toContain("This issue could not be loaded.");
        expect(parentLink()!.textContent).toContain("The epic");
        expect($('.rd-issue-sheet [role="tab"]')).toBeNull();
        expect($(".rd-issue-sheet__state")).toBeNull();
    });

    it("claims nothing about the parent when the issue could not be read and no parent came back (296:G4, 296:G9)", async () => {
        issueAnswers["acme/widgets#4"] = () => ({ ok: false, kind: "network" });
        relationAnswers["acme/widgets#4"] = () => relationResult(null);
        await openSheet();
        expect(strip()).toBeNull();
        expect(sheet()!.textContent).not.toContain("Top level");
    });

    it("shows a parent in another repository as ↗, number and repository name, with the full reference for screen readers (296:G12)", async () => {
        tree["acme/widgets#4"]!.parent = "acme/planning#7";
        await openSheet();
        const link: HTMLAnchorElement = parentLink()!;
        expect(link.querySelector(".rd-ref__num")!.textContent).toBe("↗7");
        expect(link.querySelector(".rd-ref__repo")!.textContent).toBe("planning");
        expect(link.getAttribute("aria-label")).toBe("acme/planning#7 Far parent");
    });
});

describe("the reads behind the strip (story #297)", () => {
    it("asks for the parent with the issue, without waiting for it, through the lead's GitHub access only (296:G21)", async () => {
        issueAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>(() => {});
        await openSheet();
        const asked: GitHubRequest[] = all.filter((r) => r.to !== "backend" && isRelations(r));
        expect(asked).toHaveLength(1);
        expect(asked[0]!.method).toBe("POST");
        expect((asked[0]!.body as { variables: unknown }).variables).toEqual({ owner: "acme", name: "widgets", number: 4 });
        expect(github.backend.filter((r) => /issue|relation|parent/.test(r.path))).toEqual([]);
    });

    it("sends only queries and GETs to GitHub (296:G28, 296:G21)", async () => {
        await openSheet();
        await click(parentLink()!);
        const sent: GitHubRequest[] = all.filter((r) => r.to !== "backend");
        for (const r of sent) {
            if (r.path === "/graphql") {
                expect((r.body as { query: string }).query.startsWith("query ")).toBe(true);
            } else {
                expect(r.method ?? "GET").toBe("GET");
                expect(r.body).toBeUndefined();
            }
        }
        expect(sent.filter(isRelations)).toHaveLength(2);
    });

    it("discards a parent answer for an issue no longer shown (296:G25)", async () => {
        let late: (value: GitHubResult) => void = () => {};
        relationAnswers["acme/widgets#31"] = () => new Promise<GitHubResult>((resolve) => void (late = resolve));
        await openSheet();
        await click($<HTMLAnchorElement>(".rd-issue-sheet__children a")!);
        await escape();
        await openSheet();
        await act(async () => late(relationResult(parentNode("acme/planning#7"))));
        await settle();
        expect(parentLink()!.textContent).toContain("The epic");
    });

    it("keeps focus in the sheet after moving to the parent, and returns it to the first opener (296:G26, 296:G27, 296:G32)", async () => {
        const first: HTMLAnchorElement = opener();
        await openSheet();
        await click(parentLink()!);
        expect(sheet()!.contains(document.activeElement)).toBe(true);
        await escape();
        expect(sheet()).toBeNull();
        expect(document.activeElement).toBe(first);
    });

    it("styles the strip in the design system, with theme colours only (296:G35)", () => {
        const read = (path: string): string => readFileSync(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");
        const mine: RegExp = /rd-issue-sheet__(meta|parent)/;
        const rules: string[] = read("../../design-system/components.css").split("}").filter((rule) => mine.test(rule.split("{")[0]!));
        expect(rules.length).toBeGreaterThan(3);
        for (const rule of rules) {
            expect(rule.split("{")[1]).not.toMatch(/#[0-9a-f]{3}|rgb|hsl/i);
        }
        expect(read("./app.css")).not.toMatch(mine);
    });
});

const nexusPart = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet__nexus");
const PIPELINE: string[] = ["needs-refinement", "needs-design", "in-progress"];

describe("Nexus labels in the strip (story #335)", () => {
    it("shows each pipeline label the issue carries after the state and before the parent (AC1)", async () => {
        const cases: string[][] = [["needs-refinement"], ["in-progress", "needs-design"], PIPELINE];
        for (const labels of cases) {
            Object.assign(tree["acme/widgets#4"]!, { labels });
            await openSheet();
            const shown: string[] = Array.from(nexusPart()!.children).map((c) => c.textContent!);
            expect(shown).toEqual(PIPELINE.filter((name) => labels.includes(name)));
            expect(strip()!.children[1]).toBe(nexusPart());
            expect(strip()!.children[2]).toBe(parentPart());
            await escape();
        }
    });

    it("shows no other label (AC2)", async () => {
        Object.assign(tree["acme/widgets#4"]!, { labels: ["epic", "story", "decision-record", "help wanted", "in-progress"] });
        await openSheet();
        expect(Array.from(nexusPart()!.children).map((c) => c.textContent)).toEqual(["in-progress"]);
        expect(nexusPart()!.textContent).not.toMatch(/epic|story|decision-record|help wanted/);
    });

    it("leaves no placeholder or gap when the issue has no pipeline label (AC3)", async () => {
        Object.assign(tree["acme/widgets#4"]!, { labels: ["epic", "help wanted"] });
        await openSheet();
        expect(nexusPart()).toBeNull();
        expect(strip()!.children).toHaveLength(2);
        expect(strip()!.children[1]).toBe(parentPart());
    });

    it("picks the pipeline labels in order, once each, for any labels (AC1, AC2)", () => {
        const next = random(11);
        const pool: string[] = [...PIPELINE, "epic", "story", "Needs-Design", "help wanted", "needs-design "];
        for (let round = 0; round < 300; round++) {
            const labels: string[] = Array.from({ length: next(6) }, () => pool[next(pool.length)]!);
            const out: string[] = nexusLabels(labels);
            expect(out.every((name) => PIPELINE.includes(name))).toBe(true);
            expect(new Set(out).size).toBe(out.length);
            expect(out).toEqual(PIPELINE.filter((name) => labels.some((l) => l.toLowerCase() === name)));
        }
    });

    it("wraps the strip and keeps every label whole at the narrowest width (AC4)", () => {
        const css: string = readFileSync(fileURLToPath(new NodeURL("../../design-system/components.css", import.meta.url)), "utf8");
        const rule = (sel: string): string => css.split("}").find((r) => r.split("{")[0]!.trim() === sel)?.split("{")[1] ?? "";
        expect(rule(".rd-issue-sheet__meta")).toMatch(/flex-wrap:\s*wrap/);
        expect(rule(".rd-issue-sheet__nexus")).toMatch(/flex-wrap:\s*wrap/);
        expect(rule(".rd-issue-sheet__nexus")).toMatch(/flex:\s*none/);
        expect(rule(".rd-issue-sheet__nexus .rd-pill")).toMatch(/white-space:\s*nowrap/);
        expect(rule(".rd-issue-sheet__nexus")).not.toMatch(/#[0-9a-f]{3}|rgb|hsl/i);
    });
});
