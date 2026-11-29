// @vitest-environment jsdom
// Story #139: the side sheet scrolls on its own, becomes a drawer below 760 pixels, and a held drag
// near an edge scrolls the backlog (D4, D5, D9).
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { fire, Transfer } from "./testing/drag.ts";
import { EDGE_HOLD_MS, EDGE_ZONE } from "./edgescroll.ts";

const CSS_TEXT: string = readFileSync(fileURLToPath(new NodeURL("./app.css", import.meta.url)), "utf8");
const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Alpha", sprints: [["P", "F", "a"]] },
    { n: 2, title: "Beta", sprints: [["P", "F", "b"]] },
    { n: 3, title: "Gamma" },
    { n: 4, title: "Delta" },
    { n: 5, title: "Epsilon" },
];
const WINDOW_H: number = 800;

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let scrolled: MockInstance;
// Boxes the test gives elements, by class; jsdom lays nothing out.
let boxes: Map<string, Partial<DOMRect>>;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

function setWindow(width: number): void {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: WINDOW_H });
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    setWindow(1200);
    boxes = new Map();
    scrolled = vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        for (const [cls, box] of boxes) {
            if (this.classList.contains(cls) || this.matches(cls)) {
                const top: number = box.top ?? 0;
                const height: number = box.height ?? 0;
                return { top, bottom: top + height, height, left: box.left ?? 0, right: box.right ?? 0, width: box.width ?? 0, x: box.left ?? 0, y: top, toJSON() {} } as DOMRect;
            }
        }
        return original.call(this);
    });
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

async function open(gateway: FakeGitHub = live(), login = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    await act(async () => {
        unmount = await mountApp(root, {
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
}

function live(mayEdit = true): FakeGitHub {
    return fakeGitHub({ issues: ISSUES, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit } });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const sheet = (): HTMLElement => $<HTMLElement>(".rd-sheet")!;
const pane = (): HTMLElement => $<HTMLElement>(".rd-sheet__pane")!;
const body = (): HTMLElement => $<HTMLElement>(".rd-groom__body")!;
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const link = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
const nums = (el: Element | null): string[] => Array.from(el?.querySelectorAll<HTMLElement>(".rd-lb-row") ?? [], (r) => r.dataset.num!);
async function resize(width: number): Promise<void> {
    setWindow(width);
    await act(async () => void window.dispatchEvent(new Event("resize")));
    await settle();
}
const scrolls = (): number[] => scrolled.mock.calls.map((c) => (typeof c[0] === "object" ? (c[0] as ScrollToOptions).top! : (c[1] as number)));

describe("the side sheet scrolls on its own (story #139, D4)", () => {
    it("scrolls inside itself, panel and drawer alike, without moving the backlog (AC1, G19)", async () => {
        await open();
        expect(CSS_TEXT).toMatch(/\.rd-sheet__pane\s*\{[^}]*overflow-y:\s*auto[^}]*overscroll-behavior:\s*contain/);
        expect(pane().closest(".rd-sheet")).toBe(sheet());
        expect(pane().contains(row(3))).toBe(true);
    });

    it("stays in view below the host's header while the page scrolls, as a sticky pane bounded to the window (AC2, G20)", async () => {
        await open();
        expect(CSS_TEXT).toMatch(/\.rd-sheet__pane\s*\{[^}]*position:\s*sticky[^}]*top:\s*var\(--rd-sheet-top, 0px\)[^}]*max-height:\s*calc\(100vh - var\(--rd-sheet-top, 0px\)\)/);
    });

    it("keeps its own scroll position across re-renders and drops: its scrolling pane is never rebuilt (AC2, G20)", async () => {
        await open();
        const before: HTMLElement = pane();
        const dt = new Transfer();
        await act(async () => {
            fire(row(2), "dragstart", dt);
            fire(sheet(), "dragover", dt);
            fire(sheet(), "drop", dt);
            fire(row(2), "dragend", dt);
        });
        await settle();
        expect(nums(sheet())).toContain("2");
        expect(pane()).toBe(before);
    });

    it("places the sticky pane below the host's fixed header", async () => {
        const header: HTMLElement = document.createElement("header");
        header.style.position = "fixed";
        document.body.appendChild(header);
        boxes.set("header", { top: 0, height: 64 });
        const at = vi.fn(() => header);
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: at });
        await open();
        expect(body().style.getPropertyValue("--rd-sheet-top")).toBe("64px");
        header.remove();
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: undefined });
    });
});

describe("the drawer below 760 pixels (story #139, D9)", () => {
    it("is a drawer along the bottom of the window at 40% of its height, from the main area's left edge, and the bands take the full width (AC4, G32)", async () => {
        setWindow(500);
        boxes.set(".rd-main", { left: 56, width: 444 });
        await open();
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(true);
        expect(body().classList.contains("rd-groom__body--drawer")).toBe(true);
        expect(sheet().style.left).toBe("56px");
        expect(CSS_TEXT).toMatch(/\.rd-sheet--drawer\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*0[^}]*right:\s*0[^}]*height:\s*var\(--rd-drawer-h\)/);
        expect(CSS_TEXT).toMatch(/--rd-drawer-h:\s*40vh/);
        expect(CSS_TEXT).toMatch(/\.rd-groom__body--drawer\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
        expect($(".rd-bands")!.classList.contains("rd-bands--stacked")).toBe(true);
    });

    it("leaves the rail visible beside the drawer and lets the expanded sidebar cover it (G33)", async () => {
        setWindow(500);
        await open();
        const drawer: RegExpMatchArray = CSS_TEXT.match(/\.rd-sheet--drawer\s*\{[^}]*z-index:\s*(\d+)/)!;
        const nav: RegExpMatchArray = CSS_TEXT.match(/\.rd-app > \.rd-nav:not\(\.rd-nav--collapsed\)\s*\{[^}]*z-index:\s*(\d+)/)!;
        expect(Number(drawer[1])).toBeLessThan(Number(nav[1]));
    });

    it("keeps its rows, its filter result and the lead's order when the window crosses 760 pixels (G34)", async () => {
        await open();
        const before: HTMLElement = sheet();
        // Alt+Down moves #3 below #4 in the side sheet's in-page order.
        await act(async () => {
            link(3).focus();
            link(3).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        const input: HTMLInputElement = $<HTMLInputElement>('input[aria-label="Filter backlog"]')!;
        await act(async () => {
            input.value = "a";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await settle();
        const shown: string[] = nums(sheet());
        expect(shown).toEqual(["4", "3"]);
        await resize(500);
        expect(sheet()).toBe(before);
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(true);
        expect(nums(sheet())).toEqual(shown);
        await resize(1200);
        expect(sheet()).toBe(before);
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(false);
        expect(nums(sheet())).toEqual(shown);
    });

    it("leaves space after the last band equal to the drawer's height, so the last row scrolls above it (AC4, G35)", async () => {
        setWindow(500);
        await open();
        expect(CSS_TEXT).toMatch(/\.rd-groom__body--drawer > \.rd-bands\s*\{[^}]*padding-bottom:\s*var\(--rd-drawer-h\)/);
    });

    it("scrolls a band row that takes focus so it shows fully above the drawer (G36)", async () => {
        setWindow(500);
        boxes.set("rd-sheet", { top: 480, height: 320 });
        boxes.set(".rd-lb-row[data-num='1']", { top: 470, height: 24 });
        await open();
        scrolled.mockClear();
        await act(async () => link(1).focus());
        expect(scrolls().length).toBe(1);
        // The row's bottom at 494 must rise above the drawer's top at 480.
        expect(scrolls()[0]).toBeGreaterThanOrEqual(14);
        scrolled.mockClear();
        boxes.set(".rd-lb-row[data-num='1']", { top: 100, height: 24 });
        await act(async () => {
            link(2).focus();
            link(1).focus();
        });
        expect(scrolls()).toEqual([]);
    });

    it("does not scroll the page for focus in a panel-mode band row", async () => {
        boxes.set(".rd-lb-row[data-num='1']", { top: 790, height: 24 });
        await open();
        scrolled.mockClear();
        await act(async () => link(1).focus());
        expect(scrolls()).toEqual([]);
    });
});

describe("edge scroll during a drag (story #139, D5)", () => {
    async function dragFrom(n: number): Promise<{ dt: Transfer; over: (y: number) => Promise<void>; end: () => Promise<void> }> {
        const dt = new Transfer();
        const from: HTMLElement = row(n);
        await act(async () => void fire(from, "dragstart", dt));
        return {
            dt,
            over: async (y: number) => {
                await act(async () => void fire(document.body, "dragover", dt, { y }));
            },
            end: async () => {
                await act(async () => void fire(from, "dragend", dt));
            },
        };
    }
    const wait = async (ms: number): Promise<void> => {
        await act(async () => void vi.advanceTimersByTime(ms));
    };

    it("scrolls up after a hold near the top of the visible backlog, and down near the bottom, then stops on drag end (AC3, G21)", async () => {
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(1);
        await drag.over(5);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        expect(scrolls().every((d) => d < 0)).toBe(true);
        scrolled.mockClear();
        await drag.over(WINDOW_H - 5);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        expect(scrolls().every((d) => d > 0)).toBe(true);
        // Faster near the edge than at the zone's inner side.
        scrolled.mockClear();
        await drag.over(WINDOW_H - EDGE_ZONE + 2);
        await wait(EDGE_HOLD_MS + 100);
        const slow: number = scrolls()[scrolls().length - 1]!;
        scrolled.mockClear();
        await drag.over(WINDOW_H - 1);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()[scrolls().length - 1]!).toBeGreaterThan(slow);
        await drag.end();
        scrolled.mockClear();
        await wait(1000);
        expect(scrolls()).toEqual([]);
    });

    it("stops when the pointer leaves the zone, and works for a drag from the side sheet too (G21)", async () => {
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(3);
        await drag.over(WINDOW_H - 5);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        await drag.over(WINDOW_H / 2);
        scrolled.mockClear();
        await wait(1000);
        expect(scrolls()).toEqual([]);
        await drag.end();
    });

    it("does not scroll a drag that crosses a zone without a hold (G37)", async () => {
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(1);
        await drag.over(WINDOW_H - 5);
        await wait(EDGE_HOLD_MS / 2);
        await drag.over(WINDOW_H / 2);
        await wait(EDGE_HOLD_MS * 3);
        expect(scrolls()).toEqual([]);
        await drag.end();
    });

    it("starts the top zone below the host's header", async () => {
        const header: HTMLElement = document.createElement("header");
        header.style.position = "sticky";
        document.body.appendChild(header);
        boxes.set("header", { top: 0, height: 64 });
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => header });
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(1);
        await drag.over(10);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()).toEqual([]);
        await drag.over(70);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        expect(scrolls().every((d) => d < 0)).toBe(true);
        await drag.end();
        header.remove();
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: undefined });
    });

    it("puts the bottom zone just above the drawer, and never in the drawer (G21, G37)", async () => {
        setWindow(500);
        boxes.set("rd-sheet", { top: 480, height: 320 });
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(1);
        await drag.over(600);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()).toEqual([]);
        await drag.over(470);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        expect(scrolls().every((d) => d > 0)).toBe(true);
        await drag.end();
    });

    it("lets a drawer row drop into a band at the marked point, as a panel row does (G38)", async () => {
        setWindow(500);
        await open();
        const dt = new Transfer();
        await act(async () => {
            fire(row(3), "dragstart", dt);
            fire($(".rd-band[data-sprint='a'] .rd-band__card")!, "dragover", dt);
        });
        expect($(".rd-band[data-sprint='a'] .rd-drop-marker")).not.toBeNull();
        await act(async () => {
            fire($(".rd-band[data-sprint='a'] .rd-band__card")!, "drop", dt);
            fire(row(3), "dragend", dt);
        });
        await settle();
        expect(nums($(".rd-band[data-sprint='a']"))).toEqual(["3", "1"]);
    });

    it("lets a band row drop on the drawer and Alt+Shift move into and out of it, with focus following (G39)", async () => {
        setWindow(500);
        await open();
        const dt = new Transfer();
        await act(async () => {
            fire(row(1), "dragstart", dt);
            fire(sheet(), "dragover", dt);
            fire(sheet(), "drop", dt);
            fire(row(1), "dragend", dt);
        });
        await settle();
        expect(nums(sheet())[0]).toBe("1");
        await act(async () => {
            link(2).focus();
            link(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        expect(nums(sheet())[0]).toBe("2");
        expect(document.activeElement).toBe(link(2));
        await act(async () => {
            link(2).dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
        });
        await settle();
        expect(nums($(".rd-band[data-sprint='b']"))).toEqual(["2"]);
        expect(document.activeElement).toBe(link(2));
    });
});

// R1: the panel stays in place only while no box above it clips overflow, and the drawer only while
// no box above it uses a transform, a filter or containment. The github.com and web-view check found
// no such box in either host's page; this pins the same for Raiden's own boxes above the side sheet.
describe("nothing in Raiden above the side sheet moves the panel or the drawer (story #139, R1)", () => {
    const read = (path: string): string => readFileSync(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");
    const ABOVE_SHEET: RegExp = /(?:\.(?:rd-app|rd-main|rd-groom|rd-groom__body|rd-groom__body--drawer|rd-sheet)(?![\w-])|:host)/;
    const BREAKS: [string, string][] = [
        ["overflow", "visible"], ["overflow-x", "visible"], ["overflow-y", "visible"],
        ["transform", "none"], ["filter", "none"], ["backdrop-filter", "none"], ["perspective", "none"],
        ["contain", "none"], ["container-type", "normal"], ["will-change", "auto"],
    ];

    function rulesOf(list: CSSRuleList): CSSStyleRule[] {
        return Array.from(list).flatMap((rule: CSSRule): CSSStyleRule[] =>
            "selectorText" in rule ? [rule as CSSStyleRule] : "cssRules" in rule ? rulesOf((rule as CSSGroupingRule).cssRules) : [],
        );
    }

    it("gives no box above the sheet a style that clips the panel or captures the drawer", () => {
        const style: HTMLStyleElement = document.createElement("style");
        style.textContent = ["../../design-system/tokens.css", "../../design-system/components.css", "./app.css"].map(read).join("\n");
        document.head.append(style);
        const found: string[] = [];
        for (const rule of rulesOf(style.sheet!.cssRules)) {
            const targets: boolean = rule.selectorText
                .split(",")
                .some((selector: string) => ABOVE_SHEET.test(selector.trim().split(/\s*[\s>+~]\s*/).pop()!));
            if (!targets) {
                continue;
            }
            for (const [property, harmless] of BREAKS) {
                const value: string = rule.style.getPropertyValue(property).trim();
                if (value && value !== harmless) {
                    found.push(`${rule.selectorText} { ${property}: ${value} }`);
                }
            }
        }
        style.remove();
        expect(found).toEqual([]);
    });
});
