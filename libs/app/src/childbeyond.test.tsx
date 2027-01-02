// @vitest-environment jsdom
// Epic #373, story #376: open children past the backlog limit follow their parent, in a Raiden
// Project and in any repository with no linked GitHub project.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { dragOnto } from "./testing/drag.ts";
import { MOVE_PATH } from "./moves.ts";
import { SEARCH_CAP } from "./backlogload.ts";
import { clearGroomingCache } from "./groomingcache.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "", iteration: "", name: `Sprint ${id}`, start, end, origin: "raiden" });
const SPRINTS = [sprint("a", "2099-01-05", "2099-01-18"), sprint("b", "2099-01-19", "2099-02-01"), sprint("c", "2099-02-02", "2099-02-15")];
const id = (n: number): string => idOf("acme/widgets", n);
// The two kinds of repository the story covers.
const KINDS: [string, boolean][] = [["a repository with no linked GitHub project", false], ["a Raiden Project", true]];

// An issue the backlog does not return.
const out = (n: number, parent: number | string, extra: Partial<FakeIssue> = {}): FakeIssue => ({ n, parent, inQuery: false, title: `Out ${n}`, ...extra });
// A parent, then more open issues than the backlog loads, then the children, so they fall past the limit.
const past = (...children: number[]): FakeIssue[] => [
    { n: 1, title: "Parent" },
    ...Array.from({ length: SEARCH_CAP }, (_, i) => ({ n: 100 + i })),
    ...children.map((n) => ({ n, parent: 1, title: `Child ${n}` })),
];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await flush();
    }
}

beforeEach(() => {
    clearGroomingCache();
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function mount(gateway: FakeGitHub): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
    await act(async () => {
        unmount = await mountApp(root, { initialPage: "grooming", prefs, signIn, gateway, repo: createRepoStore(WIDGETS) });
    });
    await settle();
}

// The fake, with the REST reads the issue sheet makes of any issue and of issue 1's sub-issues.
function withSheet(gateway: FakeGitHub, issues: FakeIssue[]): FakeGitHub {
    const request = gateway.request;
    const children: FakeIssue[] = issues.filter((i) => i.parent === 1);
    gateway.request = async (r: GitHubRequest): Promise<GitHubResult> => {
        const asked: RegExpMatchArray | null = r.to === "backend" ? null : r.path.match(/^\/repos\/acme\/widgets\/issues\/(\d+)(\/sub_issues)?$/);
        if (asked === null) {
            return request(r);
        }
        const n: number = Number(asked[1]);
        if (asked[2] !== undefined) {
            const body = children.map((c) => ({ node_id: id(c.n), number: c.n, title: c.title, state: "open", html_url: `https://github.com/acme/widgets/issues/${c.n}`, repository_url: "https://api.github.com/repos/acme/widgets" }));
            return { ok: true, status: 200, body };
        }
        const title: string = issues.find((i) => i.n === n)?.title ?? `Issue ${n}`;
        return { ok: true, status: 200, body: { number: n, node_id: id(n), title, state: "open", body_html: "", sub_issues_summary: { total: n === 1 ? children.length : 0 } } };
    };
    return gateway;
}

async function open(issues: FakeIssue[], onRaiden: boolean, assignments: Record<string, string | null>, o: Partial<FakeOptions> = {}): Promise<FakeGitHub> {
    const gateway = withSheet(fakeGitHub({ issues, sync: { source: null, sprints: SPRINTS, milestones: [], mayEdit: true, onRaiden, assignments }, ...o }), issues);
    await mount(gateway);
    return gateway;
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const row = (n: number): HTMLElement | null => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`);
const drag = (n: number, to: string): Promise<unknown> => dragOnto(row(n)!, band(to), settle);
const moves = (g: FakeGitHub): { issue: string; sprint: string | null }[] => g.backend.filter((r) => r.path === MOVE_PATH).map((r) => r.body as { issue: string; sprint: string | null });
// The saves in the order they were sent, as [number, sprint].
const sent = (g: FakeGitHub): [number, string | null][] => moves(g).map((m) => [Number(m.issue.split("#")[1]), m.sprint]);
const notice = (): string => $$(".rd-bands__notice").map((e) => e.textContent).join(" ");

async function click(el: Element): Promise<void> {
    await act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
    await settle();
}
const openParent = (): Promise<void> => click(row(1)!.querySelector("a.rd-ref")!);
// Opens a child from its parent's sheet and reads the sprint its Planning tab names.
async function sprintOfChild(n: number): Promise<string> {
    await openParent();
    await click($$(".rd-issue-sheet__children a").find((a) => a.textContent!.includes(`Child ${n}`) || a.textContent!.includes(`Out ${n}`))!);
    await click($$('.rd-issue-sheet [role="tab"]').find((t) => t.textContent!.startsWith("Planning"))!);
    return sprintFact();
}
const sprintFact = (): string => $$(".rd-issue-facts dt").find((e) => e.textContent === "Sprint")!.nextElementSibling!.textContent!;

// A backlog over the limit is a thousand rows to draw.
const BIG: number = 60_000;

describe("open children past the backlog limit follow their parent (story #376)", () => {
    it.each(KINDS)("shows the parent's sprint when the lead opens the child, also after a reload, in %s (376:AC1, 373:G1, 373:G7, 373:G10)", async (_kind, onRaiden) => {
        const issues: FakeIssue[] = past(5000, 5001);
        const gateway = await open(issues, onRaiden, { [id(1)]: "a", [id(5000)]: "a" });
        expect(row(5000)).toBeNull();
        await drag(1, "c");
        expect(sent(gateway)).toEqual([[1, "c"], [5000, "c"], [5001, "c"]]);
        expect(await sprintOfChild(5000)).toBe("Sprint c");
        clearGroomingCache();
        await mount(gateway);
        expect(await sprintOfChild(5000)).toBe("Sprint c");
    }, BIG);

    it.each(KINDS)("keeps the sprint of a child in a different sprint from its parent, in %s (376:AC2, 373:G2)", async (_kind, onRaiden) => {
        const gateway = await open(past(5000), onRaiden, { [id(1)]: "a", [id(5000)]: "b" });
        await drag(1, "c");
        expect(sent(gateway)).toEqual([[1, "c"]]);
        expect(await sprintOfChild(5000)).toBe("Sprint b");
    }, BIG);

    it("reads no GitHub project and writes nothing to GitHub on a Raiden Project (376:AC3, 373:G15)", async () => {
        const gateway = await open([{ n: 1, title: "Parent" }, out(3, 1), out(4, 3)], true, { [id(1)]: "a" });
        await drag(1, "c");
        expect(sent(gateway)).toEqual([[1, "c"], [3, "c"], [4, "c"]]);
        const toGitHub: string[] = [...gateway.requests, ...gateway.childReads].map((r) => (r.body as { query: string }).query);
        expect(toGitHub.filter((q) => /^mutation|projectItems|query SprintValues|query ProjectBacklog/.test(q.trim()))).toEqual([]);
        expect(gateway.childReads.length).toBeGreaterThan(0);
    });

    it("does not save a child that is already in the target sprint (376:AC1)", async () => {
        const gateway = await open([{ n: 1, title: "Parent" }, out(3, 1)], false, { [id(3)]: "c" });
        await drag(1, "c");
        expect(sent(gateway)).toEqual([[1, "c"]]);
    });

    it("names a child of another repository as not moved (373:G11, 373:G14)", async () => {
        await open([{ n: 1, title: "Parent" }, out(9, "acme/widgets#1", { repo: "acme/other" })], false, { [id(1)]: "a" }, {
            move: (r: GitHubRequest): GitHubResult | undefined => ((r.body as { issue: string }).issue === idOf("acme/other", 9) ? { ok: false, kind: "other", reason: "unknown-issue" } : undefined),
        });
        await drag(1, "c");
        expect(notice()).toContain("The move of #9 (acme/other) was not saved. It is in another repository and not in the linked project.");
    });
});

describe("the sprint the page remembers for a child the backlog did not load (epic #373, D11)", () => {
    const TREE: FakeIssue[] = [{ n: 1, title: "Parent" }, out(3, 1)];

    it("shows in a sheet already open on the child once the save is confirmed (373:G10)", async () => {
        let release: () => void = () => {};
        const held: Promise<void> = new Promise<void>((resolve) => void (release = resolve));
        await open(TREE, false, { [id(1)]: "a", [id(3)]: "a" }, {
            move: async (r: GitHubRequest): Promise<undefined> => {
                if ((r.body as { issue: string }).issue === id(3)) {
                    await held;
                }
                return undefined;
            },
        });
        await drag(1, "c");
        expect(await sprintOfChild(3)).toBe("Sprint a");
        release();
        await settle();
        expect(sprintFact()).toBe("Sprint c");
    });

    it("stays the old one when the save fails (373:G10)", async () => {
        await open(TREE, false, { [id(1)]: "a", [id(3)]: "a" }, {
            move: (r: GitHubRequest): GitHubResult | undefined => ((r.body as { issue: string }).issue === id(3) ? { ok: false, kind: "network" } : undefined),
        });
        await drag(1, "c");
        expect(await sprintOfChild(3)).toBe("Sprint a");
    });

    it("offers no 'Add all' for a child that already followed (373:G10)", async () => {
        await open(TREE, false, { [id(1)]: "a" });
        await drag(1, "c");
        await openParent();
        expect($$(".rd-issue-sheet button").filter((b) => b.textContent!.startsWith("Add all to"))).toEqual([]);
    });

    async function goTo(page: string): Promise<void> {
        await click($(`[data-label="${page}"]`)!);
    }

    it("gives way to a sprint someone else set, once a later load has it (373:G2)", async () => {
        const gateway = await open(TREE, false, { [id(1)]: "a", [id(3)]: "a" });
        await drag(1, "b");
        expect(sent(gateway)).toEqual([[1, "b"], [3, "b"]]);
        gateway.assignments[id(3)] = "a";
        await goTo("Timeline");
        await goTo("Grooming");
        await drag(1, "c");
        expect(sent(gateway).slice(2)).toEqual([[1, "c"]]);
    });

    it("lets a child follow that someone else moved together with its parent (373:G1)", async () => {
        const gateway = await open(TREE, false, { [id(1)]: "a", [id(3)]: "a" });
        await drag(1, "b");
        gateway.assignments[id(1)] = "a";
        gateway.assignments[id(3)] = "a";
        await goTo("Timeline");
        await goTo("Grooming");
        await drag(1, "c");
        expect(sent(gateway).slice(2)).toEqual([[1, "c"], [3, "c"]]);
    });
});
