// @vitest-environment jsdom
// Story #298: the Issue View sheet is read in three tabs (epic #296, D4, D6), with the guarantees
// this story delivers and the sheet behaviour it has to preserve.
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
import { refParts } from "./links.tsx";
import { planningTabCount, stepTab, subIssueCount, subIssueProgress, TABS, type TabId } from "./issuetabs.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SPRINTS = [{ id: "a", field: "F", iteration: "a", name: "Sprint a", start: "2026-10-05", end: "2026-10-18", origin: "github" }];
const ISSUES: FakeIssue[] = [{ n: 4, title: "Loose" }];

interface Node {
    repo: string;
    num: number;
    title: string;
    state: string;
    body: string;
    type?: string;
    labels?: string[];
    children: string[];
}

let tree: Record<string, Node>;
let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let written: string[];
let github: FakeGitHub;
let all: GitHubRequest[];
// Per issue key, an answer that replaces the tree's own.
let issueAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let childAnswers: Record<string, () => GitHubResult | Promise<GitHubResult>>;
let totals: Record<string, number | undefined>;
// Holds back the read of the issue's dependencies, so their number stays unknown.
let holdRelations: boolean;

function node(repo: string, num: number, title: string, extra: Partial<Node> = {}): void {
    tree[`${repo}#${num}`] = { repo, num, title, state: "open", body: `<p>Body of ${title}</p>`, children: [], ...extra };
}

const issueResult = (key: string): GitHubResult => {
    const n: Node = tree[key]!;
    const total: number | undefined = key in totals ? totals[key] : n.children.length;
    return {
        ok: true,
        status: 200,
        body: {
            number: n.num,
            title: n.title,
            state: n.state,
            state_reason: null,
            body_html: n.body,
            html_url: "x",
            sub_issues_summary: total === undefined ? undefined : { total, completed: 0, percent_completed: 0 },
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
            type: n.type === undefined ? null : { name: n.type },
            labels: (n.labels ?? []).map((name: string) => ({ name })),
            html_url: `https://github.com/${n.repo}/issues/${n.num}`,
            repository_url: `https://api.github.com/repos/${n.repo}`,
        };
    }),
});

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

async function mount(issues: FakeIssue[] = ISSUES, move?: (request: GitHubRequest) => GitHubResult | undefined): Promise<void> {
    unmount?.();
    root.replaceChildren();
    clearGroomingCache();
    github = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true }, move });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            const m: RegExpMatchArray | null = request.to === "backend" ? null : request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(\/sub_issues)?$/);
            if (holdRelations && request.path === "/graphql" && (request.body as { query: string }).query.startsWith("query IssueRelations")) {
                return new Promise<GitHubResult>(() => {});
            }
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
    written = [];
    prefs = {
        get: async (k: string) => stored[k],
        set: async (k: string, v: unknown) => {
            written.push(k);
            stored[k] = v;
        },
    };
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    all = [];
    issueAnswers = {};
    childAnswers = {};
    totals = {};
    holdRelations = false;
    tree = {};
    node("acme/widgets", 4, "Loose", { children: ["acme/widgets#31", "acme/planning#7", "acme/widgets#12"] });
    node("acme/widgets", 31, "Closed child", { state: "closed", type: "Bug" });
    node("acme/planning", 7, "Elsewhere child", { labels: ["epic"], children: ["acme/widgets#50"] });
    node("acme/widgets", 12, "Plain child");
    node("acme/widgets", 50, "Grandchild");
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
const tabs = (): HTMLButtonElement[] => $$<HTMLButtonElement>('.rd-issue-sheet [role="tab"]');
const tab = (name: string): HTMLButtonElement => tabs().find((t) => t.textContent!.startsWith(name))!;
const count = (name: string): string | null => tab(name).querySelector(".rd-issue-tab__count")?.textContent ?? null;
const panels = (): HTMLElement[] => $$<HTMLElement>('.rd-issue-sheet [role="tabpanel"]');
const visible = (): HTMLElement[] => panels().filter((p) => !p.hidden);
const rows = (): HTMLAnchorElement[] => $$<HTMLAnchorElement>(".rd-issue-sheet__children a");
const rowFor = (title: string): HTMLAnchorElement => rows().find((a) => a.textContent!.includes(title))!;
const title = (): string => $(".rd-issue-sheet__title")!.textContent!;
const opener = (): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-row[data-num="4"] a.rd-ref`)!;

async function click(el: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
    const event: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
    await act(async () => void el.dispatchEvent(event));
    await settle();
    return event;
}
async function key(el: Element, name: string): Promise<void> {
    await act(async () => void el.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })));
    await settle();
}
const openSheet = async (): Promise<void> => void (await click(opener()));

function selected(): string {
    const on: HTMLButtonElement[] = tabs().filter((t) => t.getAttribute("aria-selected") === "true");
    expect(on).toHaveLength(1);
    expect(visible()).toHaveLength(1);
    expect(visible()[0]!.id).toBe(on[0]!.getAttribute("aria-controls"));
    expect(visible()[0]!.getAttribute("aria-labelledby")).toBe(on[0]!.id);
    return on[0]!.textContent!.replace(/\s*\d+$/, "");
}

function random(seed: number): (n: number) => number {
    let s: number = seed;
    return (n: number): number => (s = (s * 1103515245 + 12345) % 2147483648) % n;
}

describe("the tabs of the Issue View sheet (story #298)", () => {
    it("opens on Overview with its tabs, and shows only the picked tab's panel (296:G6)", async () => {
        await openSheet();
        expect(tabs().map((t) => t.textContent!.replace(/\s*\d+$/, ""))).toEqual(["Overview", "Sub-issues", "Planning", "History", "Comments"]);
        expect(panels()).toHaveLength(5);
        expect(selected()).toBe("Overview");
        for (const name of ["Sub-issues", "Planning", "Overview"]) {
            await click(tab(name));
            expect(selected()).toBe(name);
        }
    });

    it("moves selection and focus together with Left and Right, wrapping at both ends (296:G6)", async () => {
        await openSheet();
        tab("Overview").focus();
        const walk: [string, string][] = [["ArrowRight", "Sub-issues"], ["ArrowRight", "Planning"], ["ArrowRight", "History"], ["ArrowRight", "Comments"], ["ArrowRight", "Overview"], ["ArrowLeft", "Comments"], ["ArrowLeft", "History"]];
        for (const [name, expected] of walk) {
            await key(document.activeElement!, name);
            expect(selected()).toBe(expected);
            expect(document.activeElement).toBe(tab(expected));
            expect(tabs().map((t) => t.tabIndex)).toEqual(tabs().map((t) => (t === tab(expected) ? 0 : -1)));
        }
    });

    it("steps one tab either way from any tab and ignores every other key, for any walk (296:G6)", () => {
        const next = random(11);
        const ids: TabId[] = TABS.map((t) => t.id);
        let at: TabId = "overview";
        let index: number = 0;
        for (let step = 0; step < 500; step++) {
            const right: boolean = next(2) === 0;
            at = stepTab(at, right ? "ArrowRight" : "ArrowLeft")!;
            index = (index + (right ? 1 : ids.length - 1)) % ids.length;
            expect(at).toBe(ids[index]);
        }
        for (const other of ["ArrowUp", "ArrowDown", "Enter", "Escape", " ", "Tab", "a"]) {
            expect(stepTab(at, other)).toBeNull();
        }
    });

    it("opens on Overview again after another tab was picked and the sheet was closed (296:G6)", async () => {
        await openSheet();
        await click(tab("Planning"));
        await click($(".rd-issue-sheet__close")!);
        await openSheet();
        expect(selected()).toBe("Overview");
    });

    it("holds the description and Open on GitHub in Overview, or says there is none", async () => {
        await openSheet();
        expect(panels()[0]!.querySelector(".rd-issue-sheet__body")!.textContent).toBe("Body of Loose");
        expect(panels()[0]!.lastElementChild!.textContent).toBe("Open on GitHub");
        await key(document.body, "Escape");
        tree["acme/widgets#4"]!.body = "";
        await openSheet();
        expect(panels()[0]!.textContent).toBe("No description provided.Open on GitHub");
    });

    it("carries the sub-issue count on the tab, with each row's glyph, number, title and state, and how many are done", async () => {
        await openSheet();
        expect(count("Sub-issues")).toBe("3");
        await click(tab("Sub-issues"));
        const panel: HTMLElement = visible()[0]!;
        expect(panel.querySelector(".rd-issue-sheet__subissues-progress")!.textContent).toBe("1 of 3 done");
        expect(rows().map((a) => a.querySelector(".rd-ref__icon")!.getAttribute("data-kind"))).toEqual(["bug", "epic", "unknown"]);
        for (const a of rows()) {
            expect(Array.from(a.children).slice(0, 3).map((c) => c.className)).toEqual(["rd-ref__icon", "rd-ref__num", "rd-ref__title"]);
        }
        expect(Array.from(panel.querySelectorAll("li .rd-pill"), (p) => p.textContent)).toEqual(["Closed", "Open", "Open"]);
    });

    it("opens a sub-issue on the same sheet from its row on a plain click, and leaves any other click to GitHub (296:G2)", async () => {
        await openSheet();
        await click(tab("Sub-issues"));
        const row: HTMLAnchorElement = rowFor("Elsewhere child");
        expect(row.getAttribute("href")).toBe("https://github.com/acme/planning/issues/7");
        for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
            expect((await click(row, init)).defaultPrevented).toBe(false);
            expect(title()).toBe("Loose");
        }
        const menu: MouseEvent = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
        await act(async () => void row.dispatchEvent(menu));
        expect(menu.defaultPrevented).toBe(false);
        expect((await click(row)).defaultPrevented).toBe(true);
        expect(title()).toBe("Elsewhere child");
        expect($$(".rd-issue-sheet")).toHaveLength(1);
        expect(selected()).toBe("Overview");
    });

    it("takes over exactly the unmodified primary click of a sub-issue row, for any button and modifiers (296:G2)", async () => {
        const next = random(5);
        await openSheet();
        for (let round = 0; round < 24; round++) {
            const init: MouseEventInit = { button: next(2), ctrlKey: next(2) === 1, metaKey: next(2) === 1, shiftKey: next(2) === 1, altKey: next(2) === 1 };
            const plain: boolean = init.button === 0 && !init.ctrlKey && !init.metaKey && !init.shiftKey && !init.altKey;
            const event: MouseEvent = await click(rowFor("Plain child"), init);
            expect(event.defaultPrevented, JSON.stringify(init)).toBe(plain);
            expect(title()).toBe(plain ? "Plain child" : "Loose");
            if (plain) {
                await key(document.body, "Escape");
                await openSheet();
            }
        }
    });

    it("shows a sub-issue of another repository as ↗, number and repository name, with the full reference for screen readers (296:G12)", async () => {
        await openSheet();
        const row: HTMLAnchorElement = rowFor("Elsewhere child");
        expect(row.querySelector(".rd-ref__num")!.textContent).toBe("↗7");
        expect(row.querySelector(".rd-ref__repo")!.textContent).toBe("planning");
        expect(row.getAttribute("aria-label")).toBe("acme/planning#7 Elsewhere child");
    });

    it("marks exactly the references to other repositories, for any repository and number (296:G12)", () => {
        const next = random(17);
        const owners: string[] = ["acme", "Acme", "other"];
        const names: string[] = ["widgets", "Widgets", "planning"];
        for (let round = 0; round < 300; round++) {
            const owner: string = owners[next(3)]!;
            const name: string = names[next(3)]!;
            const num: number = 1 + next(9999);
            const parts = refParts(`${owner}/${name}`, num, WIDGETS);
            const same: boolean = owner.toLowerCase() === "acme" && name.toLowerCase() === "widgets";
            expect(parts.num).toBe(same ? `#${num}` : `↗${num}`);
            expect(parts.repoLabel).toBe(same ? null : owner.toLowerCase() === "acme" ? name : `${owner}/${name}`);
            expect(parts.fullRef).toBe(same ? `#${num}` : `${owner}/${name}#${num}`);
        }
    });

    it("shows 0 on the tab and reads that there are no sub-issues, with no sub-issue read (296:G7, 296:G24)", async () => {
        tree["acme/widgets#4"]!.children = [];
        await openSheet();
        expect(count("Sub-issues")).toBe("0");
        await click(tab("Sub-issues"));
        expect(visible()[0]!.textContent).toBe("This issue has no sub-issues.");
        expect(all.filter((r) => /\/sub_issues$/.test(r.path))).toEqual([]);
    });

    it("shows no sub-issue count until one is known (296:G7)", async () => {
        totals["acme/widgets#4"] = undefined;
        let answer: (value: GitHubResult) => void = () => {};
        childAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>((resolve) => void (answer = resolve));
        await openSheet();
        expect(count("Sub-issues")).toBeNull();
        await act(async () => answer(childResult([])));
        await settle();
        expect(count("Sub-issues")).toBe("0");
        await click(tab("Sub-issues"));
        expect(visible()[0]!.textContent).toBe("This issue has no sub-issues.");
    });

    it("shows a count exactly when it is known, zero included, for any counts (296:G7)", () => {
        const next = random(23);
        const some = (): number | null => (next(3) === 0 ? null : next(4));
        for (let round = 0; round < 200; round++) {
            const total: number | null = some();
            const listed: number | null = some();
            expect(subIssueCount(total, listed)).toBe(total ?? listed ?? undefined);
            const blockedBy: number = next(4);
            const blocking: number = next(4);
            expect(planningTabCount({ blockedBy, blocking, openBlockers: 0 })!.count).toBe(blockedBy + blocking);
        }
        expect(planningTabCount(undefined)).toBeUndefined();
    });

    it("says how many sub-issues GitHub counts but does not list, and never that there are none", async () => {
        totals["acme/widgets#4"] = 2;
        childAnswers["acme/widgets#4"] = () => childResult([]);
        await openSheet();
        expect(count("Sub-issues")).toBe("2");
        const panel: HTMLElement = panels()[1]!;
        expect(panel.textContent).toContain("2 more not shown");
        expect(panel.textContent).not.toContain("no sub-issues");
        expect(panel.querySelector(".rd-issue-sheet__subissues-progress")).toBeNull();
    });

    it("keeps the state, tabs and Overview while the sub-issues load, and the Sub-issues tab says so (296:G8)", async () => {
        childAnswers["acme/widgets#4"] = () => new Promise<GitHubResult>(() => {});
        await openSheet();
        expect($(".rd-issue-sheet__state")!.textContent).toBe("Open");
        expect(tabs()).toHaveLength(5);
        expect(visible()[0]!.textContent).toContain("Body of Loose");
        await click(tab("Sub-issues"));
        expect(visible()[0]!.textContent).toBe("Loading the sub-issues.");
    });

    it("keeps the rest of the issue and names why the sub-issues failed, for every failure (296:G8)", async () => {
        const reasons: [() => GitHubResult | Promise<GitHubResult>, RegExp][] = [
            [() => ({ ok: false, kind: "permission" }), /permission/],
            [() => ({ ok: false, kind: "sign-in-needed" }), /sign-in has ended/],
            [() => ({ ok: false, kind: "network" }), /network request failed/],
            [() => ({ ok: false, kind: "rate-limit" }), /rate limit/],
            [() => ({ ok: false, kind: "other" }), /GitHub did not return them/],
            [() => ({ ok: true, status: 200, body: { message: "nope" } }), /GitHub did not return them/],
            [() => Promise.reject(new Error("offline")), /network request failed/],
        ];
        for (const [answer, reason] of reasons) {
            childAnswers["acme/widgets#4"] = answer;
            await openSheet();
            expect($(".rd-issue-sheet__state")!.textContent).toBe("Open");
            expect(tabs()).toHaveLength(5);
            expect(visible()[0]!.textContent).toContain("Body of Loose");
            await click(tab("Sub-issues"));
            expect(visible()[0]!.textContent).toMatch(/child issues could not be loaded/i);
            expect(visible()[0]!.textContent).toMatch(reason);
            expect(count("Sub-issues")).toBe("3");
            await key(document.body, "Escape");
        }
    });

    it("shows no Planning count while the dependencies are not known, so none reads as red (296:G16)", async () => {
        holdRelations = true;
        await openSheet();
        expect(count("Planning")).toBeNull();
        expect($(".rd-issue-tab__count--danger")).toBeNull();
    });

    it("makes the Planning count red exactly while a blocker is open, for any counts (296:G16)", () => {
        const next = random(29);
        for (let round = 0; round < 300; round++) {
            const blockedBy: number = next(5);
            const openBlockers: number = next(blockedBy + 1);
            const shown = planningTabCount({ blockedBy, blocking: next(5), openBlockers })!;
            expect(shown.alert).toBe(openBlockers > 0);
        }
    });

    it("counts closed sub-issues as done in the panel head (296:G19)", async () => {
        tree["acme/widgets#12"]!.state = "closed";
        await openSheet();
        expect($(".rd-issue-sheet__subissues-progress")!.textContent).toBe("2 of 3 done");
    });

    it("counts exactly the closed sub-issues as done, for any list (296:G19)", () => {
        const next = random(31);
        for (let round = 0; round < 200; round++) {
            const states: string[] = Array.from({ length: next(8) }, () => (next(2) === 0 ? "open" : "closed"));
            const unlisted: number = next(3);
            expect(subIssueProgress(states, states.length + unlisted)).toEqual({ done: states.filter((s) => s === "closed").length, total: states.length, unlisted });
            expect(subIssueProgress(states, null).unlisted).toBe(0);
        }
    });
});

describe("what the tabs leave as it was (story #298)", () => {
    it("discards an answer for an issue no longer shown, the sub-issue read's included (296:G25)", async () => {
        let late: (value: GitHubResult) => void = () => {};
        childAnswers["acme/planning#7"] = () => new Promise<GitHubResult>((resolve) => void (late = resolve));
        await openSheet();
        await click(rowFor("Elsewhere child"));
        await key(document.body, "Escape");
        await openSheet();
        await act(async () => late(childResult(["acme/widgets#50"])));
        await settle();
        expect(title()).toBe("Loose");
        expect(rows().map((a) => a.textContent)).not.toContainEqual(expect.stringContaining("Grandchild"));
        let issue: (value: GitHubResult) => void = () => {};
        issueAnswers["acme/widgets#12"] = () => new Promise<GitHubResult>((resolve) => void (issue = resolve));
        await click(rowFor("Plain child"));
        await key(document.body, "Escape");
        await openSheet();
        await act(async () => issue(issueResult("acme/widgets#12")));
        await settle();
        expect(title()).toBe("Loose");
    });

    it("keeps focus inside the sheet after the shown issue changes (296:G26)", async () => {
        await openSheet();
        await click(tab("Sub-issues"));
        await click(rowFor("Elsewhere child"));
        expect(sheet()!.contains(document.activeElement)).toBe(true);
    });

    it("returns focus to the first opener after moves inside the sheet, and takes a new one from outside (296:G27, 296:G32)", async () => {
        const first: HTMLAnchorElement = opener();
        await openSheet();
        await click(rowFor("Elsewhere child"));
        await click(rowFor("Grandchild"));
        await click(tab("Planning"));
        tab("Planning").focus();
        await key(tab("Planning"), "Escape");
        expect(sheet()).toBeNull();
        expect(document.activeElement).toBe(first);
    });

    it("only ever reads the issue and its sub-issues from GitHub (296:G28)", async () => {
        await openSheet();
        await click(tab("Sub-issues"));
        await click(rowFor("Elsewhere child"));
        const reads: GitHubRequest[] = all.filter((r) => r.to !== "backend" && /\/issues\//.test(r.path));
        expect(reads.length).toBeGreaterThanOrEqual(4);
        for (const r of reads) {
            expect(r.method ?? "GET").toBe("GET");
            expect(r.body).toBeUndefined();
        }
    });

    it("shows the full reference of another repository's issue in the header (296:G29)", async () => {
        await openSheet();
        await click(rowFor("Elsewhere child"));
        expect($(".rd-issue-sheet__num")!.textContent).toBe("↗7");
        expect($(".rd-issue-sheet__head .rd-ref__repo")!.textContent).toBe("planning");
        expect($(".rd-issue-sheet__link")!.getAttribute("aria-label")).toBe("acme/planning#7 Elsewhere child");
    });

    it("leaves the layout, width and stored width as they were on a move between issues (296:G30)", async () => {
        await openSheet();
        const shape = (): unknown[] => [sheet()!.className, sheet()!.getAttribute("style"), $('.rd-issue-sheet [role="separator"]')!.outerHTML];
        const before: unknown[] = shape();
        written.length = 0;
        await click(rowFor("Elsewhere child"));
        expect(shape()).toEqual(before);
        expect(written).toEqual([]);
    });

    it("keeps the resize handle a focusable separator where Left widens and Right narrows (296:G31)", async () => {
        await openSheet();
        const handle = (): HTMLElement => $<HTMLElement>('.rd-issue-sheet [role="separator"]')!;
        const width = (): number => Number(handle().getAttribute("aria-valuenow"));
        expect(handle().tabIndex).toBe(0);
        const start: number = width();
        await key(handle(), "ArrowLeft");
        expect(width()).toBeGreaterThan(start);
        const wide: number = width();
        await key(handle(), "ArrowRight");
        expect(width()).toBeLessThan(wide);
    });

    it("adds all sub-issues to the sprint from the Sub-issues tab, by the same eligibility and save (296:G33)", async () => {
        await mount([{ n: 4, title: "Loose", sprints: [["P", "F", "a"]] }, { n: 31 }, { n: 12, sprints: [["P", "F", "a"]] }, { n: 7, repo: "acme/planning", inQuery: false }]);
        await openSheet();
        const button: HTMLButtonElement = panels()[1]!.querySelector("button")!;
        expect(button.textContent).toBe("Add all to Sprint a");
        expect(panels()[0]!.querySelector("button")).toBeNull();
        await click(tab("Sub-issues"));
        await click(button);
        const moved: string[] = github.backend.filter((r) => r.path === "/grooming/move").map((r) => (r.body as { issue: string }).issue);
        expect(moved.sort()).toEqual([idOf("acme/planning", 7), idOf("acme/widgets", 31)].sort());
        expect(panels()[1]!.querySelector("button")).toBeNull();
        expect(selected()).toBe("Sub-issues");
    });

    it("still cleans the description and opens its links in a new tab (296:G34)", async () => {
        tree["acme/widgets#4"]!.body = `<p onclick="x()">Text <a href="https://example.com">link</a></p><script>bad()</script>`;
        await openSheet();
        const body: HTMLElement = $<HTMLElement>(".rd-issue-sheet__body")!;
        expect(body.querySelector("script")).toBeNull();
        expect(body.querySelector("p")!.getAttribute("onclick")).toBeNull();
        expect(body.querySelector("a")!.getAttribute("target")).toBe("_blank");
    });

    it("styles the tabs and sub-issue list in the design system, with theme colours only (296:G35)", () => {
        const read = (path: string): string => readFileSync(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");
        const system: string = read("../../design-system/components.css");
        const app: string = read("./app.css");
        const mine: RegExp = /rd-issue-tab|rd-issue-sheet__(subissues|children|empty)/;
        const rules: string[] = system.split("}").filter((rule) => mine.test(rule.split("{")[0]!));
        expect(rules.length).toBeGreaterThan(5);
        for (const rule of rules) {
            expect(rule.split("{")[1]).not.toMatch(/#[0-9a-f]{3}|rgb|hsl/i);
        }
        expect(app).not.toMatch(mine);
    });
});
