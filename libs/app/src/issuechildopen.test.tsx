// @vitest-environment jsdom
// Story #241: a child issue opens from the Issue View sheet's list (D2, D3, D4), and the guarantees
// of epic #239 the sheet keeps.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { keepOpener } from "./issuesheet.tsx";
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

interface Node {
    repo: string;
    number: number;
    title: string;
    state: string;
    body: string;
    children: string[];
}

const key = (repo: string, n: number): string => `${repo}#${n}`;
const TREE: Record<string, Node> = {};
function node(repo: string, number: number, title: string, state: string, children: string[] = []): void {
    TREE[key(repo, number)] = { repo, number, title, state, body: `Body of ${title}`, children };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
let github: FakeGitHub;
let all: GitHubRequest[];
const room = { body: 2200 };

const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

function lookup(path: string): { node: Node; children: boolean } | null {
    const m: RegExpMatchArray | null = path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(\/sub_issues)?$/);
    const found: Node | undefined = m ? TREE[key(m[1]!, Number(m[2]))] : undefined;
    return m && found ? { node: found, children: m[3] !== undefined } : null;
}
const issueReads = (): string[] => all.filter((r: GitHubRequest) => /\/issues\/\d+$/.test(r.path)).map((r: GitHubRequest) => r.path);

beforeEach(async () => {
    for (const k of Object.keys(TREE)) {
        delete TREE[k];
    }
    node("acme/widgets", 4, "Loose, the parent", "open", ["acme/widgets#31", "acme/planning#7"]);
    node("acme/widgets", 31, "First story", "closed", ["acme/widgets#50"]);
    node("acme/planning", 7, "Planning story", "open");
    node("acme/widgets", 50, "Grandchild", "open");
    node("acme/widgets", 1, "Planned", "open");
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    room.body = 2200;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: room.body });
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const rect = (left: number, width: number): DOMRect => ({ width, left, right: left + width, top: 0, bottom: 600, height: 600, x: left, y: 0, toJSON() {} }) as DOMRect;
        if (this.classList.contains("rd-groom__body")) {
            return rect(0, room.body);
        }
        if (this.classList.contains("rd-bands")) {
            return rect(0, 1500);
        }
        return original.call(this);
    });
    all = [];
    github = fakeGitHub({ issues: ISSUES, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit: true } });
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

async function mount(): Promise<void> {
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            all.push(request);
            const hit = request.to === "backend" ? null : lookup(request.path);
            if (!hit) {
                return github.request(request);
            }
            if (hit.children) {
                return {
                    ok: true,
                    status: 200,
                    body: hit.node.children.map((k: string) => {
                        const c: Node = TREE[k]!;
                        return {
                            number: c.number,
                            title: c.title,
                            state: c.state,
                            html_url: `https://github.com/${c.repo}/issues/${c.number}`,
                            repository_url: `https://api.github.com/repos/${c.repo}`,
                        };
                    }),
                };
            }
            const n: Node = hit.node;
            return {
                ok: true,
                status: 200,
                body: {
                    number: n.number,
                    title: n.title,
                    state: n.state,
                    state_reason: null,
                    body_html: `<p>${n.body}</p>`,
                    html_url: `https://github.com/${n.repo}/issues/${n.number}`,
                    sub_issues_summary: { total: n.children.length, completed: 0, percent_completed: 0 },
                },
            };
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

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const sheet = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet");
const title = (): string => $(".rd-issue-sheet__title")!.textContent!;
const rows = (): HTMLAnchorElement[] => Array.from(root.querySelectorAll<HTMLAnchorElement>(".rd-issue-sheet__children a"));
const rowFor = (text: string): HTMLAnchorElement => rows().find((a: HTMLAnchorElement) => a.textContent!.includes(text))!;
const outside = (n: number): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-row[data-num="${n}"] a.rd-ref`)!;
const handle = (): HTMLElement => $<HTMLElement>('.rd-issue-sheet [role="separator"]')!;

async function fire(el: Element, type: string, init: MouseEventInit = {}): Promise<MouseEvent> {
    const event: MouseEvent = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 0, ...init });
    await act(async () => void el.dispatchEvent(event));
    await settle();
    return event;
}
const click = (el: Element, init: MouseEventInit = {}): Promise<MouseEvent> => fire(el, "click", init);
const close = (): Promise<MouseEvent> => click($(".rd-issue-sheet__close")!);
async function resizeTo(body: number): Promise<void> {
    room.body = body;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: body });
    await act(async () => void window.dispatchEvent(new Event("resize")));
    await settle();
}

describe("opening a child issue from the list (story #241)", () => {
    it("shows the child's title, state, body and child list in the same sheet, at the same width and layout, on a plain click (239:G5)", async () => {
        await mount();
        await click(outside(4));
        const before: HTMLElement = sheet()!;
        const layout: string = before.className;
        const width: string | null = handle().getAttribute("aria-valuenow");
        await click(rowFor("First story"));
        expect(sheet()).toBe(before);
        expect(before.className).toBe(layout);
        expect(handle().getAttribute("aria-valuenow")).toBe(width);
        expect(title()).toBe("First story");
        expect(before.textContent).toContain("Closed");
        expect(before.textContent).toContain("Body of First story");
        expect(rows().map((a: HTMLAnchorElement) => a.textContent)).toEqual([expect.stringContaining("Grandchild")]);
        expect(issueReads()).toContain("/repos/acme/widgets/issues/31");
        expect($(".rd-sheet-backdrop")).toBeNull();
    });

    it("reads a child in another repository from its own repository (239:G5)", async () => {
        await mount();
        await click(outside(4));
        await click(rowFor("Planning story"));
        expect(title()).toBe("Planning story");
        expect(issueReads()).toContain("/repos/acme/planning/issues/7");
        expect($(".rd-issue-sheet__children")).toBeNull();
    });

    it("shows whichever child was clicked, whatever the walk down the tree, a property over walks (239:G5, 239:G9)", async () => {
        await mount();
        let seed: number = 11;
        const next = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
        for (let round = 0; round < 6; round++) {
            const opener: HTMLAnchorElement = outside(4);
            await click(opener);
            let expected: string = "Loose, the parent";
            for (let step = 0; step < 1 + next(4); step++) {
                const list: HTMLAnchorElement[] = rows();
                if (list.length === 0) {
                    break;
                }
                const pick: HTMLAnchorElement = list[next(list.length)]!;
                expected = pick.querySelector(".rd-ref__title")!.textContent!;
                await click(pick);
                expect(title()).toBe(expected);
            }
            await close();
            expect(sheet()).toBeNull();
            expect(document.activeElement).toBe(opener);
        }
    });

    it("opens the child's GitHub page in a new tab on Ctrl+Click or Cmd+Click and leaves the sheet unchanged (239:G6)", async () => {
        await mount();
        await click(outside(4));
        const reads: number = issueReads().length;
        for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
            const link: HTMLAnchorElement = rowFor("First story");
            expect(link.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/31");
            expect(link.getAttribute("target")).toBe("_blank");
            expect(link.getAttribute("rel")).toContain("noopener");
            const event: MouseEvent = await click(link, init);
            expect(event.defaultPrevented).toBe(false);
            expect(title()).toBe("Loose, the parent");
            expect(rows()).toHaveLength(2);
        }
        expect(issueReads()).toHaveLength(reads);
    });

    it("leaves a middle click and the context menu on a child to the browser, as on any issue reference (239:G7)", async () => {
        await mount();
        await click(outside(4));
        const reads: number = issueReads().length;
        const middle: MouseEvent = await fire(rowFor("First story"), "click", { button: 1 });
        const aux: MouseEvent = await fire(rowFor("First story"), "auxclick", { button: 1 });
        const menu: MouseEvent = await fire(rowFor("First story"), "contextmenu", { button: 2 });
        const secondary: MouseEvent = await click(rowFor("First story"), { button: 2 });
        for (const e of [middle, aux, menu, secondary]) {
            expect(e.defaultPrevented).toBe(false);
        }
        expect(title()).toBe("Loose, the parent");
        expect(issueReads()).toHaveLength(reads);
        expect(rowFor("First story").getAttribute("draggable")).toBe("false");
    });

    it("puts keyboard focus inside the sheet after the shown issue changes (239:G8)", async () => {
        await mount();
        await click(outside(4));
        const link: HTMLAnchorElement = rowFor("First story");
        link.focus();
        await click(link);
        expect(title()).toBe("First story");
        expect(sheet()!.contains(document.activeElement)).toBe(true);
        await click(rowFor("Grandchild"));
        expect(title()).toBe("Grandchild");
        expect(sheet()!.contains(document.activeElement)).toBe(true);
    });

    it("returns focus to the element that first opened the sheet when it closes after child clicks (239:G9)", async () => {
        await mount();
        const opener: HTMLAnchorElement = outside(4);
        await click(opener);
        await click(rowFor("First story"));
        await click(rowFor("Grandchild"));
        await close();
        expect(sheet()).toBeNull();
        expect(document.activeElement).toBe(opener);
    });

    it("closes on Escape after child clicks and returns focus to the first opener (239:G9)", async () => {
        await mount();
        const opener: HTMLAnchorElement = outside(4);
        await click(opener);
        await click(rowFor("First story"));
        await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        await settle();
        expect(document.activeElement).toBe(opener);
    });

    it("closes without error when the first opener has left the page (239:G9)", async () => {
        await mount();
        const opener: HTMLAnchorElement = outside(4);
        await click(opener);
        await click(rowFor("First story"));
        opener.remove();
        await close();
        expect(sheet()).toBeNull();
    });

    it("replaces the sheet and sets a new first opener on a plain click on an issue reference outside it (239:G14)", async () => {
        await mount();
        await click(outside(4));
        await click(rowFor("First story"));
        const other: HTMLAnchorElement = outside(1);
        await click(other);
        expect(title()).toBe("Planned");
        expect(document.querySelectorAll(".rd-issue-sheet")).toHaveLength(1);
        await close();
        expect(document.activeElement).toBe(other);
    });

    it("decides the first opener by where the request came from: the last outside request's element, for any sequence of requests (239:G9, 239:G14)", () => {
        const inside: HTMLElement = document.createElement("a");
        const makers: HTMLElement[] = Array.from({ length: 4 }, () => document.createElement("button"));
        let seed: number = 5;
        const next = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
        for (let round = 0; round < 200; round++) {
            let held: HTMLElement | undefined;
            let expected: HTMLElement | undefined;
            for (let i = 0, len = 1 + next(8); i < len; i++) {
                const fromInside: boolean = next(2) === 0;
                const el: HTMLElement = fromInside ? inside : makers[next(makers.length)]!;
                held = keepOpener(held, el, fromInside);
                if (!fromInside || expected === undefined) {
                    expected = el;
                }
            }
            expect(held).toBe(expected);
        }
        expect(keepOpener(undefined, inside, true)).toBe(inside);
    });
});

describe("what showing a child leaves alone (story #241)", () => {
    it("decides column or overlay by the Grooming width only, never by the child shown (239:G11)", async () => {
        for (const [body, column] of [
            [1656, true],
            [1655, false],
        ] as const) {
            room.body = body;
            await mount();
            await click(outside(4));
            expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(column);
            await click(rowFor("First story"));
            expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(column);
            await click(rowFor("Grandchild"));
            expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(column);
            unmount?.();
            unmount = undefined;
            root.replaceChildren();
        }
    });

    it("keeps the shown child, its body, child list and scroll when the layout point is crossed (239:G12)", async () => {
        await mount();
        await click(outside(4));
        await click(rowFor("First story"));
        const before: HTMLElement = sheet()!;
        const content: HTMLElement = $<HTMLElement>(".rd-issue-sheet__content")!;
        content.scrollTop = 40;
        await resizeTo(1500);
        for (const w of [1500, 2200]) {
            if (w === 2200) {
                await resizeTo(2200);
            }
            expect(sheet()).toBe(before);
            expect($<HTMLElement>(".rd-issue-sheet__content")).toBe(content);
            expect(content.scrollTop).toBe(40);
            expect(title()).toBe("First story");
            expect(before.textContent).toContain("Body of First story");
            expect(rows()).toHaveLength(1);
        }
    });

    it("leaves the width limits and the lead's stored width unchanged when a child is shown (239:G13)", async () => {
        stored["groomIssueWidth"] = 700;
        await mount();
        await click(outside(4));
        const limits = (): (string | null)[] => ["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((a: string) => handle().getAttribute(a));
        const before: (string | null)[] = limits();
        const width: string = sheet()!.style.width;
        await click(rowFor("First story"));
        await click(rowFor("Grandchild"));
        expect(limits()).toEqual(before);
        expect(sheet()!.style.width).toBe(width);
        expect(stored["groomIssueWidth"]).toBe(700);
    });
});
