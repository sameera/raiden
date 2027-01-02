// @vitest-environment jsdom
// Story #299: the lead goes back after following a related issue from the Issue View sheet (epic
// #296, D5), with the guarantees this story delivers: G10, G11 and G18.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import { pushTrail, popTrail, type TrailEntry } from "./issuetrail.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SPRINTS = [{ id: "a", field: "F", iteration: "a", name: "Sprint a", start: "2026-10-05", end: "2026-10-18", origin: "github" }];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Planned", sprints: [["P", "F", "a"]] },
    { n: 4, title: "Loose", issueType: "Bug" },
];

interface Node {
    repo: string;
    num: number;
    title: string;
    type?: string;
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
const room = { body: 2200 };

function node(repo: string, num: number, title: string, extra: Partial<Node> = {}): void {
    tree[`${repo}#${num}`] = { repo, num, title, children: [], ...extra };
}

const typeOf = (n: Node): { name: string } | null => (n.type === undefined ? null : { name: n.type });

const issueResult = (key: string): GitHubResult => {
    const n: Node = tree[key]!;
    return {
        ok: true,
        status: 200,
        body: {
            number: n.num,
            title: n.title,
            state: "open",
            state_reason: null,
            body_html: `<p>Body of ${n.title}</p>`,
            html_url: "x",
            type: typeOf(n),
            labels: [],
            sub_issues_summary: { total: n.children.length, completed: 0, percent_completed: 0 },
        },
    };
};

const childResult = (keys: string[]): GitHubResult => ({
    ok: true,
    status: 200,
    body: keys.map((key: string) => {
        const n: Node = tree[key]!;
        return { number: n.num, title: n.title, state: "open", type: typeOf(n), labels: [], html_url: `https://github.com/${n.repo}/issues/${n.num}`, repository_url: `https://api.github.com/repos/${n.repo}` };
    }),
});

const relationResult = (key: string | undefined): GitHubResult => {
    const n: Node | undefined = key === undefined ? undefined : tree[key];
    const parent = n && { number: n.num, title: n.title, state: "OPEN", url: `https://github.com/${n.repo}/issues/${n.num}`, repository: { nameWithOwner: n.repo }, issueType: typeOf(n), labels: { nodes: [] } };
    return { ok: true, status: 200, body: { data: { repository: { issue: { parent: parent ?? null } } } } };
};

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

async function mount(): Promise<void> {
    github = fakeGitHub({ issues: ISSUES, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true } });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            if (request.to !== "backend" && request.path === "/graphql" && (request.body as { query: string }).query.startsWith("query IssueRelations")) {
                const v = (request.body as { variables: { owner: string; name: string; number: number } }).variables;
                return relationResult(tree[`${v.owner}/${v.name}#${v.number}`]!.parent);
            }
            const m: RegExpMatchArray | null = request.to === "backend" ? null : request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(\/sub_issues)?$/);
            if (!m) {
                return github.request(request);
            }
            const key: string = `${m[1]}#${m[2]}`;
            if (m[3] !== undefined) {
                return childResult(tree[key]!.children);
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
    clearGroomingCache();
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    room.body = 2200;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: room.body });
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const rect = (width: number): DOMRect => ({ width, left: 0, right: width, top: 0, bottom: 600, height: 600, x: 0, y: 0, toJSON() {} }) as DOMRect;
        if (this.classList.contains("rd-groom__body")) {
            return rect(room.body);
        }
        if (this.classList.contains("rd-bands")) {
            return rect(1500);
        }
        return original.call(this);
    });
    all = [];
    issueAnswers = {};
    tree = {};
    node("acme/widgets", 1, "Planned");
    node("acme/widgets", 4, "Loose", { type: "Bug", parent: "acme/widgets#2", children: ["acme/widgets#31", "acme/planning#7"] });
    node("acme/widgets", 2, "The epic", { type: "Epic", children: ["acme/widgets#4"] });
    node("acme/widgets", 31, "First story", { type: "Story", parent: "acme/widgets#4", children: ["acme/widgets#50"] });
    node("acme/planning", 7, "Far story", { parent: "acme/widgets#4" });
    node("acme/widgets", 50, "Grandchild", { parent: "acme/widgets#31" });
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
const sheet = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet");
const title = (): string => $(".rd-issue-sheet__title")!.textContent!;
const content = (): HTMLElement => $<HTMLElement>(".rd-issue-sheet__content")!;
const trail = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet__trail");
const back = (): HTMLButtonElement | null => $<HTMLButtonElement>(".rd-issue-sheet__trail button");
const trailTitle = (): string => $(".rd-issue-sheet__trail-ref .rd-ref__title")!.textContent!;
const trailKind = (): string | null => $(".rd-issue-sheet__trail-ref .rd-ref__icon")?.getAttribute("data-kind") ?? null;
const selectedTab = (): string => $('.rd-issue-sheet [role="tab"][aria-selected="true"]')!.firstChild!.textContent!;
const tabButton = (name: string): HTMLButtonElement => $$<HTMLButtonElement>('.rd-issue-sheet [role="tab"]').find((t) => t.textContent!.startsWith(name))!;
const childLinks = (): HTMLAnchorElement[] => $$<HTMLAnchorElement>(".rd-issue-sheet__children a");
const parentLink = (): HTMLAnchorElement | null => $<HTMLAnchorElement>(".rd-issue-sheet__parent a");
const outside = (n: number): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-row[data-num="${n}"] a.rd-ref`)!;
const child = (text: string): HTMLAnchorElement => childLinks().find((a) => a.textContent!.includes(text))!;

async function click(el: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
    const event: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, button: 0, ...init });
    await act(async () => void el.dispatchEvent(event));
    await settle();
    return event;
}
const close = (): Promise<MouseEvent> => click($(".rd-issue-sheet__close")!);
async function escape(): Promise<void> {
    await act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    await settle();
}
async function resizeTo(body: number): Promise<void> {
    room.body = body;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: body });
    await act(async () => void window.dispatchEvent(new Event("resize")));
    await settle();
}

function random(seed: number): (n: number) => number {
    let s: number = seed;
    return (n: number): number => Math.floor(((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) * n);
}

// The moved-to issue shows from its Overview, at the top, with focus on the sheet.
function expectFresh(): void {
    expect(selectedTab()).toBe("Overview");
    expect(content().scrollTop).toBe(0);
    expect(document.activeElement).toBe(sheet());
}

async function disturb(tab: string): Promise<void> {
    await click(tabButton(tab));
    tabButton(tab).focus();
    content().scrollTop = 40;
}

describe("going back after moving to a related issue (story #299)", () => {
    it("shows no Back on a freshly opened sheet (296:G11)", async () => {
        await click(outside(4));
        expect(trail()).toBeNull();
    });

    it("shows Back with the issue the lead came from, with its type glyph, after a move (296:G11, 296:G1)", async () => {
        await click(outside(4));
        await click(child("First story"));
        expect(back()!.textContent!.trim()).toBe("Back");
        expect(back()!.getAttribute("aria-label")).toBe("Back to #4 Loose");
        expect(trail()!.textContent).toContain("#4");
        expect(trailTitle()).toBe("Loose");
        expect(trailKind()).toBe("bug");
    });

    it("names the repository of an issue of another repository in Back (296:G12)", async () => {
        await click(outside(4));
        await click(child("Far story"));
        await click(parentLink()!);
        expect(trail()!.textContent).toContain("↗7");
        expect($(".rd-issue-sheet__trail-ref .rd-ref__repo")!.textContent).toBe("planning");
        expect(back()!.getAttribute("aria-label")).toBe("Back to acme/planning#7 Far story");
    });

    it("returns through each issue in turn and drops Back once the trail is empty (296:G11)", async () => {
        await click(outside(4));
        await click(child("First story"));
        await click(child("Grandchild"));
        await click(back()!);
        expect(title()).toBe("First story");
        expect(trailTitle()).toBe("Loose");
        await click(back()!);
        expect(title()).toBe("Loose");
        expect(trail()).toBeNull();
    });

    it("reads the issue returned to again, with no write to GitHub (296:G28)", async () => {
        await click(outside(4));
        await click(child("First story"));
        const reads = (): number => all.filter((r) => r.path === "/repos/acme/widgets/issues/4").length;
        const before: number = reads();
        const from: number = all.length;
        await click(back()!);
        expect(reads()).toBe(before + 1);
        const writes: GitHubRequest[] = all.slice(from).filter((r) => (r.method ?? "GET") !== "GET" && r.path !== "/graphql");
        expect(writes).toEqual([]);
    });

    it("selects Overview, scrolls to the top and focuses the sheet after a move and after Back (296:G10, 296:G26)", async () => {
        await click(outside(4));
        await disturb("Sub-issues");
        await click(child("First story"));
        expectFresh();
        await disturb("Planning");
        await click(back()!);
        expectFresh();
    });

    it("keeps Back when the issue moved to could not be read (296:G11)", async () => {
        issueAnswers["acme/widgets#31"] = () => ({ ok: false, kind: "network" }) as GitHubResult;
        await click(outside(4));
        await click(child("First story"));
        expect(sheet()!.textContent).toContain("This issue could not be loaded.");
        expect(trailTitle()).toBe("Loose");
        await click(back()!);
        expect(title()).toBe("Loose");
        expect(trail()).toBeNull();
    });

    it("shows no type glyph in Back for an issue whose type was never read (296:G1)", async () => {
        issueAnswers["acme/widgets#31"] = () => ({ ok: false, kind: "network" }) as GitHubResult;
        await click(outside(4));
        await click(child("First story"));
        await click(parentLink()!);
        expect(trailTitle()).toBe("First story");
        expect(trailKind()).toBeNull();
    });

    it("clears the trail when the sheet is closed by its button or Escape (296:G11)", async () => {
        for (const shut of [close, escape]) {
            await click(outside(4));
            await click(child("First story"));
            await shut();
            expect(sheet()).toBeNull();
            await click(outside(4));
            expect(trail()).toBeNull();
            await close();
        }
    });

    it("clears the trail on an open from outside the sheet (296:G11)", async () => {
        await click(outside(4));
        await click(child("First story"));
        await click(outside(1));
        expect(title()).toBe("Planned");
        expect(trail()).toBeNull();
    });

    it("keeps the first opener through Back, to close or Escape on (296:G27, 296:G32)", async () => {
        for (const shut of [close, escape]) {
            const opener: HTMLAnchorElement = outside(4);
            await click(opener);
            await click(child("First story"));
            await click(back()!);
            await shut();
            expect(document.activeElement).toBe(opener);
        }
    });

    it("discards an answer that arrives for an issue left by Back (296:G25)", async () => {
        let answer: ((r: GitHubResult) => void) | undefined;
        issueAnswers["acme/widgets#31"] = () => new Promise<GitHubResult>((r) => (answer = r));
        await click(outside(4));
        await click(child("First story"));
        await click(back()!);
        await act(async () => answer!(issueResult("acme/widgets#31")));
        await settle();
        expect(title()).toBe("Loose");
        expect(sheet()!.textContent).not.toContain("Body of First story");
    });

    it("has Back exactly while the model has an issue to return to, over random moves, Backs, closes and outside opens (296:G11, 296:G10)", async () => {
        const next = random(17);
        let model: string[] = [];
        let shown: string | null = null;
        for (let step = 0; step < 60; step++) {
            const links: HTMLAnchorElement[] = shown === null ? [] : [...childLinks(), ...(parentLink() ? [parentLink()!] : [])];
            const choice: number = shown === null ? 0 : next(10);
            if (choice === 0) {
                const n: number = next(2) === 0 ? 1 : 4;
                await click(outside(n));
                shown = n === 1 ? "Planned" : "Loose";
                model = [];
            } else if (choice === 1) {
                await close();
                shown = null;
                model = [];
            } else if (choice <= 4 && model.length > 0) {
                await disturb("Sub-issues");
                await click(back()!);
                shown = model.pop()!;
                expectFresh();
            } else if (links.length > 0) {
                const pick: HTMLAnchorElement = links[next(links.length)]!;
                const to: string = pick.querySelector(".rd-ref__title")!.textContent!;
                await disturb("Sub-issues");
                await click(pick);
                model.push(shown!);
                shown = to;
                expectFresh();
            }
            if (shown === null) {
                expect(sheet()).toBeNull();
                continue;
            }
            expect(title()).toBe(shown);
            expect(back() !== null).toBe(model.length > 0);
            if (model.length > 0) {
                expect(trailTitle()).toBe(model[model.length - 1]);
            }
        }
    });

    it("returns the entries in reverse order of the moves, and nothing after an outside open, for any sequence (296:G11)", () => {
        const next = random(3);
        const entry = (num: number): TrailEntry => ({ target: { repo: "acme/widgets", num, title: `T${num}`, href: "h" } });
        for (let round = 0; round < 300; round++) {
            let held: TrailEntry[] = [];
            const model: number[] = [];
            for (let i = 0; i < 20; i++) {
                const choice: number = next(5);
                if (choice === 0) {
                    held = pushTrail(held, entry(i), false);
                    model.length = 0;
                } else if (choice === 1) {
                    const popped = popTrail(held);
                    expect(popped?.entry.target.num).toBe(model.pop());
                    held = popped?.rest ?? held;
                } else {
                    held = pushTrail(held, entry(i), true);
                    model.push(i);
                }
                expect(held.map((e) => e.target.num)).toEqual(model);
            }
        }
    });

    it("keeps the shown issue, selected tab, Back trail and scroll when the layout changes either way (296:G18)", async () => {
        await click(outside(4));
        await click(child("First story"));
        await click(tabButton("Sub-issues"));
        content().scrollTop = 40;
        const reads: number = all.length;
        for (const [body, column] of [
            [1500, false],
            [2200, true],
        ] as const) {
            await resizeTo(body);
            expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(column);
            expect(title()).toBe("First story");
            expect(selectedTab()).toBe("Sub-issues");
            expect(trailTitle()).toBe("Loose");
            expect(content().scrollTop).toBe(40);
        }
        expect(all.slice(reads).filter((r) => r.path.includes("/issues/"))).toEqual([]);
        await click(back()!);
        expect(title()).toBe("Loose");
    });
});
