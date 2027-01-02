// @vitest-environment jsdom
// Story #220: a plain click on an issue reference opens that issue in a side sheet (D1 to D7).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { fire, Transfer } from "./testing/drag.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18")];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Planned", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Epic parent", repo: "acme/planning" },
    { n: 3, title: "Child of parent", parent: "acme/planning#2" },
    { n: 4, title: "Loose" },
];

type Answer = GitHubResult | Promise<GitHubResult>;
interface Reads {
    // Every REST issue read, in order.
    paths: string[];
    requests: GitHubRequest[];
    all: GitHubRequest[];
    // Set to answer reads by path.
    answer: (path: string) => Answer;
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let reads: Reads;
let github: FakeGitHub;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
const issueBody = (title: string, html: string, state: string = "open"): GitHubResult => ({
    ok: true,
    status: 200,
    body: { number: 0, title, state, state_reason: null, body_html: html, html_url: "x" },
});

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    reads = { paths: [], requests: [], all: [], answer: (path) => issueBody(`Read ${path}`, `<p>Body of ${path}</p>`) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

async function open(o: { mayEdit?: boolean; issues?: FakeIssue[]; login?: string } = {}): Promise<void> {
    github = fakeGitHub({
        issues: o.issues ?? ISSUES,
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [{ id: "M_1", number: 1, title: "M", due: "", description: "", state: "OPEN", origin: "github" }], mayEdit: o.mayEdit ?? true },
    });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            reads.all.push(request);
            if (request.to !== "backend" && /^\/repos\/[^/]+\/[^/]+\/issues\/\d+$/.test(request.path)) {
                reads.paths.push(request.path);
                reads.requests.push(request);
                return reads.answer(request.path);
            }
            return github.request(request);
        },
    };
    const login: string = o.login ?? "ada";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const issueSheet = (): HTMLElement | null => $<HTMLElement>(".rd-issue-sheet");
const headLink = (): HTMLAnchorElement => $<HTMLAnchorElement>(".rd-issue-sheet__link")!;
const ref = (n: number): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-row[data-num="${n}"] a.rd-ref`)!;
const crumbRef = (n: number): HTMLAnchorElement => $<HTMLAnchorElement>(`.rd-lb-crumb[data-num="${n}"] a.rd-ref`)!;

// Sends a click and returns the event, so a test can see whether it was cancelled.
async function click(el: Element, init: MouseEventInit = {}): Promise<MouseEvent> {
    const event: MouseEvent = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, button: 0, ...init });
    await act(async () => void el.dispatchEvent(event));
    await settle();
    return event;
}
async function key(k: string, target: Element = document.body): Promise<void> {
    await act(async () => void target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, composed: true })));
    await settle();
}

describe("opening an issue in the side sheet (story #220)", () => {
    it("opens the sheet on a plain click on a row reference, with its number, title, state and body, and opens no tab (219:G1, 219:G7)", async () => {
        const opened = vi.spyOn(window, "open").mockReturnValue(null);
        reads.answer = () => issueBody("Loose, as GitHub has it", "<h2>Heading</h2><p>Hello</p>", "closed");
        await open();
        const event: MouseEvent = await click(ref(4));
        expect(event.defaultPrevented).toBe(true);
        expect(opened).not.toHaveBeenCalled();
        const sheet: HTMLElement = issueSheet()!;
        expect(sheet).not.toBeNull();
        expect(sheet.textContent).toContain("#4");
        expect(sheet.textContent).toContain("Loose, as GitHub has it");
        expect(sheet.textContent).toMatch(/closed/i);
        expect(sheet.querySelector(".rd-issue-sheet__body h2")!.textContent).toBe("Heading");
        expect(reads.paths).toEqual(["/repos/acme/widgets/issues/4"]);
        expect(reads.requests[0]!.accept).toBe("html");
        expect(reads.requests[0]!.method ?? "GET").toBe("GET");
    });

    it("shows the number and title at once, before the read answers (219:G1)", async () => {
        let release: (r: GitHubResult) => void = () => undefined;
        reads.answer = () => new Promise<GitHubResult>((r) => (release = r));
        await open();
        await click(ref(4));
        expect(issueSheet()!.textContent).toContain("#4");
        expect(issueSheet()!.textContent).toContain("Loose");
        expect($(".rd-issue-sheet__body")).toBeNull();
        await act(async () => release(issueBody("Loose", "<p>late</p>")));
        await settle();
        expect($(".rd-issue-sheet__body")!.textContent).toBe("late");
    });

    it("opens the sheet from a parent crumb and from a reference to another repository, read from that issue's own repository (219:G1, 219:G5, 219:G7)", async () => {
        await open();
        const crumb: HTMLAnchorElement = crumbRef(2);
        expect(crumb.getAttribute("href")).toBe("https://github.com/acme/planning/issues/2");
        const event: MouseEvent = await click(crumb);
        expect(event.defaultPrevented).toBe(true);
        expect(headLink().getAttribute("aria-label")).toContain("acme/planning#2");
        expect($(".rd-issue-sheet__num")!.textContent).toBe("↗2");
        expect($(".rd-issue-sheet__head .rd-ref__repo")!.textContent).toBe("planning");
        expect(reads.paths).toEqual(["/repos/acme/planning/issues/2"]);
    });

    it("shows the number and title as a link that opens the issue on GitHub, and keeps the sheet open", async () => {
        await open();
        await click(ref(4));
        const link: HTMLAnchorElement = headLink();
        expect(link.closest("h2")).not.toBeNull();
        expect($(".rd-issue-sheet__num")!.textContent).toBe("#4");
        expect($(".rd-issue-sheet__head .rd-ref__repo")).toBeNull();
        expect(link.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/4");
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")).toBe("noopener noreferrer");
        const event: MouseEvent = await click(link);
        expect(event.defaultPrevented).toBe(false);
        expect(issueSheet()).not.toBeNull();
    });

    it("opens the issue from its own header icon link", async () => {
        await open();
        const icon = $<HTMLAnchorElement>('.rd-lb-crumb[data-num="2"] a.rd-lb-icon-link')!;
        expect(icon.href).toBe(crumbRef(2).href);
        expect(icon.getAttribute("aria-label")).toContain("acme/planning#2");
        const event = await click(icon);
        expect(event.defaultPrevented).toBe(true);
        expect(reads.paths).toEqual(["/repos/acme/planning/issues/2"]);
    });

    it("keeps every issue reference a link to the GitHub page of the issue's own repository (219:G5)", async () => {
        await open();
        const refs: HTMLAnchorElement[] = $$<HTMLAnchorElement>("a.rd-ref");
        expect(refs.length).toBeGreaterThan(2);
        for (const a of refs) {
            expect(a.getAttribute("href")).toMatch(/^https:\/\/github\.com\/acme\/(widgets|planning)\/issues\/\d+$/);
            expect(a.getAttribute("target")).toBe("_blank");
            expect(a.getAttribute("rel")).toBe("noopener noreferrer");
        }
        expect(ref(4).getAttribute("href")).toBe("https://github.com/acme/widgets/issues/4");
        expect(ref(4).getAttribute("aria-description")).toMatch(/preview/i);
    });

    it("leaves a Ctrl+Click and a Cmd+Click to the browser and opens no sheet (219:G2)", async () => {
        await open();
        for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
            const event: MouseEvent = await click(ref(4), init);
            expect(event.defaultPrevented).toBe(false);
        }
        expect(issueSheet()).toBeNull();
        expect(reads.paths).toEqual([]);
    });

    it("leaves a middle click and a secondary click to the browser and opens no sheet (219:G3)", async () => {
        await open();
        for (const init of [{ button: 1 }, { button: 2 }]) {
            const event: MouseEvent = await click(ref(4), init);
            expect(event.defaultPrevented).toBe(false);
        }
        await act(async () => void ref(4).dispatchEvent(new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 })));
        expect(issueSheet()).toBeNull();
        expect(ref(4).getAttribute("href")).not.toBeNull();
    });

    it("leaves a Shift+Click and an Alt+Click to the browser and opens no sheet (219:G4)", async () => {
        await open();
        for (const init of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true, shiftKey: true }]) {
            const event: MouseEvent = await click(ref(4), init);
            expect(event.defaultPrevented).toBe(false);
        }
        expect(issueSheet()).toBeNull();
        expect(reads.paths).toEqual([]);
    });

    it("decides every button and modifier combination the same way: only a plain primary click opens the sheet, a property over all combinations (219:G2, 219:G3, 219:G4)", async () => {
        await open();
        const opened: Array<[string, boolean]> = [];
        for (const button of [0, 1, 2]) {
            for (let mask = 0; mask < 16; mask++) {
                const init: MouseEventInit = { button, ctrlKey: (mask & 1) !== 0, metaKey: (mask & 2) !== 0, shiftKey: (mask & 4) !== 0, altKey: (mask & 8) !== 0 };
                const event: MouseEvent = await click(ref(4), init);
                const plain: boolean = button === 0 && mask === 0;
                expect(event.defaultPrevented, JSON.stringify(init)).toBe(plain);
                expect(issueSheet() !== null, JSON.stringify(init)).toBe(plain);
                opened.push([JSON.stringify(init), issueSheet() !== null]);
                await key("Escape");
                expect(issueSheet()).toBeNull();
            }
        }
        expect(opened.filter(([, o]) => o)).toHaveLength(1);
        expect(ref(4).getAttribute("href")).toBe("https://github.com/acme/widgets/issues/4");
        expect(ref(4).getAttribute("target")).toBe("_blank");
    });

    it("still opens the milestone edit, New initiative and sign-out links in a new tab on a plain click (219:G6)", async () => {
        await open();
        const links: HTMLAnchorElement[] = [$<HTMLAnchorElement>("a.rd-backlog__new")!];
        const edit: HTMLAnchorElement | null = $<HTMLAnchorElement>("a.rd-milestone__edit");
        if (edit) {
            links.push(edit);
        }
        expect(links.length).toBeGreaterThanOrEqual(1);
        for (const a of links) {
            const event: MouseEvent = await click(a);
            expect(event.defaultPrevented).toBe(false);
            expect(a.getAttribute("target")).toBe("_blank");
        }
        expect(issueSheet()).toBeNull();
    });

    it("shows a failed read as could not be loaded, names the reason, and offers the GitHub page (219:G11)", async () => {
        const kinds: [string, RegExp][] = [["permission", /permission|access/i], ["sign-in-needed", /sign/i], ["network", /network|connect/i], ["rate-limit", /rate|limit/i], ["other", /./]];
        for (const [kind, reason] of kinds) {
            reads.answer = () => ({ ok: false, kind: kind as "other" });
            await open();
            await click(ref(4));
            const sheet: HTMLElement = issueSheet()!;
            expect(sheet.textContent, kind).toMatch(/could not be loaded/i);
            expect(sheet.textContent, kind).toMatch(reason);
            const offer: HTMLAnchorElement = sheet.querySelector<HTMLAnchorElement>("a[href='https://github.com/acme/widgets/issues/4']")!;
            expect(offer, kind).not.toBeNull();
            expect(offer.getAttribute("target")).toBe("_blank");
            expect(offer.getAttribute("rel")).toBe("noopener noreferrer");
            unmount?.();
            unmount = undefined;
            root.innerHTML = "";
        }
    });

    it("shows only the issue opened last when an earlier answer arrives later (219:G12)", async () => {
        const pending: Record<string, (r: GitHubResult) => void> = {};
        reads.answer = (path) => new Promise<GitHubResult>((r) => (pending[path] = r));
        await open();
        await click(ref(4));
        await click(crumbRef(2));
        await act(async () => pending["/repos/acme/planning/issues/2"]!(issueBody("Second", "<p>second body</p>")));
        await settle();
        await act(async () => pending["/repos/acme/widgets/issues/4"]!(issueBody("First", "<p>first body</p>")));
        await settle();
        const text: string = issueSheet()!.textContent!;
        expect(text).toContain("second body");
        expect(text).not.toContain("first body");
        expect(text).not.toContain("First");
    });

    it("shows only the last issue opened whatever order the answers arrive in, a property over orders (219:G12)", async () => {
        for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2], [1, 2, 0], [0, 2, 1], [2, 0, 1]]) {
            const pending: ((r: GitHubResult) => void)[] = [];
            reads.answer = () => new Promise<GitHubResult>((r) => pending.push(r));
            await open();
            await click(ref(4));
            await click(crumbRef(2));
            await click(ref(4));
            expect(pending).toHaveLength(3);
            for (const i of order) {
                await act(async () => pending[i]!(issueBody(`T${i}`, `<p>answer ${i}</p>`)));
                await settle();
            }
            expect(issueSheet()!.textContent, order.join()).toContain("answer 2");
            expect(issueSheet()!.textContent, order.join()).not.toMatch(/answer [01]/);
            unmount?.();
            unmount = undefined;
            root.innerHTML = "";
        }
    });

    it("reads again on every open and sends only reads to GitHub and nothing to Raiden's backend (219:G7, 219:G14)", async () => {
        await open({ mayEdit: true });
        const backendBefore: number = github.backend.length;
        // A GraphQL query is sent as a POST but writes nothing; every other POST counts.
        const writes = (): number => reads.all.filter((r) => r.method === "POST" && !(r.path === "/graphql" && (r.body as { query: string }).query.startsWith("query "))).length;
        const writesBefore: number = writes();
        await click(ref(4));
        await key("Escape");
        await click(ref(4));
        await click($<HTMLElement>(".rd-issue-sheet__close")!);
        expect(reads.paths).toEqual(["/repos/acme/widgets/issues/4", "/repos/acme/widgets/issues/4"]);
        expect(github.backend.length).toBe(backendBefore);
        expect(writes()).toBe(writesBefore);
        expect(reads.requests.every((r) => r.to !== "backend" && (r.method ?? "GET") === "GET" && r.body === undefined)).toBe(true);
    });

    it("closes on Escape and on the close control and returns focus to the reference that opened it (219:G16)", async () => {
        await open();
        const opener: HTMLAnchorElement = ref(4);
        await click(opener);
        expect(issueSheet()).not.toBeNull();
        await key("Escape");
        expect(issueSheet()).toBeNull();
        expect(root.contains(document.activeElement) || document.activeElement === opener).toBe(true);
        expect(document.activeElement).toBe(opener);
        await click(crumbRef(2));
        expect(issueSheet()).not.toBeNull();
        await click($<HTMLElement>(".rd-issue-sheet__close")!);
        expect(issueSheet()).toBeNull();
        expect(document.activeElement).toBe(crumbRef(2));
    });

    it("replaces the sheet's content on a click on another reference and returns focus to the last one (219:G12, 219:G16)", async () => {
        await open();
        await click(ref(4));
        await click(crumbRef(2));
        expect($$(".rd-issue-sheet")).toHaveLength(1);
        expect(headLink().getAttribute("aria-label")).toContain("acme/planning#2");
        await key("Escape");
        expect(document.activeElement).toBe(crumbRef(2));
    });

    it("leaves the bands and the unplanned side sheet as they were after the sheet closes (219:G17)", async () => {
        await open();
        const scrollers: HTMLElement[] = $$<HTMLElement>(".rd-bands-scroll, .rd-sheet__pane");
        scrollers.forEach((el, i) => (el.scrollTop = 10 * (i + 1)));
        const before: string = $<HTMLElement>(".rd-groom__body")!.innerHTML;
        const tops: number[] = scrollers.map((el) => el.scrollTop);
        await click(ref(4));
        // Opening changes nothing inside the bands or the unplanned side sheet.
        const others = (): string => Array.from($<HTMLElement>(".rd-groom__body")!.children).filter((c) => !c.classList.contains("rd-issue-sheet")).map((c) => c.outerHTML).join("");
        expect(others()).toBe(before);
        expect(issueSheet()!.parentElement).toBe($<HTMLElement>(".rd-groom__body"));
        await key("Escape");
        expect($<HTMLElement>(".rd-groom__body")!.innerHTML).toBe(before);
        expect($$<HTMLElement>(".rd-bands-scroll, .rd-sheet__pane").map((el) => el.scrollTop)).toEqual(tops);
        expect($$(".rd-lb-row").map((r) => (r as HTMLElement).dataset.num)).toEqual(["1", "3", "4"]);
    });

    it("takes the unplanned side sheet's place at wide widths, at the sheet's own width and flush with its right edge (219:G17)", async () => {
        await open();
        const side: HTMLElement = $<HTMLElement>(".rd-sheet")!;
        side.getBoundingClientRect = () => ({ left: 700, top: 120, width: 380, height: 500, right: 1080, bottom: 620, x: 700, y: 120, toJSON: () => ({}) }) as DOMRect;
        const width: number = window.innerWidth;
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
        try {
            await click(ref(4));
            const s: CSSStyleDeclaration = issueSheet()!.style;
            expect([s.left, s.top, s.width, s.height]).toEqual(["560px", "120px", "520px", "500px"]);
        } finally {
            Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
        }
    });

    it("covers the window below 760px instead of taking the side sheet's slot (219:G17)", async () => {
        await open();
        const width: number = window.innerWidth;
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 600 });
        try {
            await click(ref(4));
            // Below 760px the sheet sits at the window's edge at the fitted width, and keeps its handle.
            expect(issueSheet()!.style.width).toBe("520px");
            expect(issueSheet()!.style.left).toBe("");
            expect(issueSheet()!.querySelector('[role="separator"]')).not.toBeNull();
        } finally {
            Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
        }
    });

    it("does not open the sheet when a drag starts on a reference, and the reference is not itself draggable (219:G18)", async () => {
        await open({ mayEdit: true });
        const a: HTMLAnchorElement = ref(4);
        expect(a.getAttribute("draggable")).toBe("false");
        const dt: Transfer = new Transfer();
        const rowEl: HTMLElement = $<HTMLElement>('.rd-lb-row[data-num="4"]')!;
        expect(rowEl.getAttribute("draggable")).toBe("true");
        await act(async () => void fire(a, "dragstart", dt));
        await act(async () => void fire(a, "dragend", dt));
        expect(issueSheet()).toBeNull();
        expect(dt.set.length).toBeGreaterThan(0);
        expect(reads.paths).toEqual([]);
    });

    it("does not let a click on a reference reach the page's own handlers, plain or modified (219:G19)", async () => {
        await open();
        const seen: MouseEvent[] = [];
        const listener = (e: Event): void => void seen.push(e as MouseEvent);
        document.addEventListener("click", listener);
        root.parentElement!.addEventListener("click", listener);
        try {
            await click(ref(4));
            await click(ref(4), { ctrlKey: true });
            await click(crumbRef(2));
        } finally {
            document.removeEventListener("click", listener);
            root.parentElement!.removeEventListener("click", listener);
        }
        expect(seen).toEqual([]);
    });

    it("lets only editors drag rows, and leaves the keyboard moves as they were (219:G20)", async () => {
        await open({ mayEdit: false });
        expect($<HTMLElement>('.rd-lb-row[data-num="4"]')!.hasAttribute("draggable")).toBe(false);
        unmount?.();
        unmount = undefined;
        root.innerHTML = "";
        await open({ mayEdit: true });
        expect($<HTMLElement>('.rd-lb-row[data-num="4"]')!.getAttribute("draggable")).toBe("true");
        const before: string[] = $$(".rd-sheet .rd-lb-row").map((r) => (r as HTMLElement).dataset.num!);
        const row: HTMLElement = $<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        const event: KeyboardEvent = new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true });
        await act(async () => void ref(3).dispatchEvent(event));
        await settle();
        expect(event.defaultPrevented).toBe(true);
        expect(row).not.toBeNull();
        expect($$(".rd-sheet .rd-lb-row").map((r) => (r as HTMLElement).dataset.num!).sort()).toEqual([...before].sort());
        expect(issueSheet()).toBeNull();
    });

    it("renders the body cleaned: no script, handler or form from the body appears or runs (219:G8, 219:G9)", async () => {
        (window as unknown as { pwned?: number }).pwned = 0;
        reads.answer = () =>
            issueBody(
                "Hostile",
                `<p>safe</p><script>window.pwned = 1</script><img src="x" onerror="window.pwned = 2"><form action="https://evil.example"><input name="q"></form>` +
                    `<a href="javascript:window.pwned=3">j</a><ul><li><input type="checkbox" checked disabled> done</li></ul><table><tr><td>cell</td></tr></table><pre>code</pre>`,
            );
        await open();
        await click(ref(4));
        const body: HTMLElement = $<HTMLElement>(".rd-issue-sheet__body")!;
        expect(body.textContent).toContain("safe");
        expect(body.querySelector("script, form, [onerror], a[href^='javascript']")).toBeNull();
        expect(body.querySelector("li input[type=checkbox][disabled]")).not.toBeNull();
        expect(body.querySelector("table td")).not.toBeNull();
        expect(body.querySelector("pre")).not.toBeNull();
        expect((window as unknown as { pwned: number }).pwned).toBe(0);
    });

    it("opens links in the body in a new tab with no handle back (219:G10)", async () => {
        reads.answer = () => issueBody("L", `<p><a href="https://example.com/x" target="_self">x</a></p>`);
        await open();
        await click(ref(4));
        const a: HTMLAnchorElement = $<HTMLAnchorElement>(".rd-issue-sheet__body a")!;
        expect(a.getAttribute("target")).toBe("_blank");
        expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    });
});
