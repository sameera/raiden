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
let scrolled: ReturnType<typeof vi.fn<(x?: number | ScrollToOptions, y?: number) => void>>;
let pageScrolled: MockInstance;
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
    pageScrolled = vi.spyOn(window, "scrollBy").mockImplementation(() => undefined);
    scrolled = vi.fn();
    boxes.set("rd-bands-scroll", { height: WINDOW_H, width: 800, right: 800 });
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
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    await settle();
    panel().scrollBy = scrolled;
}

function live(mayEdit = true): FakeGitHub {
    return fakeGitHub({ issues: ISSUES, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], mayEdit } });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const sheet = (): HTMLElement => $<HTMLElement>(".rd-sheet")!;
const pane = (): HTMLElement => $<HTMLElement>(".rd-sheet__pane")!;
const panel = (): HTMLElement => $<HTMLElement>(".rd-bands-scroll")!;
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
    it("scrolls inside itself on desktop, without moving the backlog (AC1, G19)", async () => {
        await open();
        expect(CSS_TEXT).toMatch(/\.rd-bands-scroll, \.rd-sheet__pane\s*\{[^}]*overflow-y:\s*auto[^}]*overscroll-behavior:\s*contain/);
        expect(pane().closest(".rd-sheet")).toBe(sheet());
        expect(pane().contains(row(3))).toBe(true);
    });

    it("bounds Grooming to the viewport and keeps the scroll panes separate", async () => {
        await open();
        expect(CSS_TEXT).toMatch(/\.rd-app:has\(\.rd-groom--bands\)\s*\{[^}]*position:\s*relative[^}]*height:\s*100dvh[^}]*overflow:\s*clip/);
        expect(CSS_TEXT).toMatch(/\.rd-groom--bands > \.rd-milestone-form\s*\{[^}]*max-height:\s*60%[^}]*overflow-y:\s*auto[^}]*overscroll-behavior:\s*contain/);
        expect(panel().contains(row(1))).toBe(true);
        expect(panel().contains(pane())).toBe(false);
        expect(panel().querySelector(".rd-bands")?.firstElementChild?.className).toBe("rd-bands__head");
        expect(pane().firstElementChild?.className).toBe("rd-sheet__head");
        expect(CSS_TEXT).toMatch(/\.rd-bands__head, \.rd-sheet__head\s*\{[^}]*position:\s*sticky[^}]*top:\s*0/);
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

});

describe("the drawer below 760 pixels (story #139, D9)", () => {
    it("places the sheet in a separate full-width row below the backlog", async () => {
        setWindow(500);
        await open();
        expect(sheet().classList.contains("rd-sheet--drawer")).toBe(true);
        expect(body().classList.contains("rd-groom__body--drawer")).toBe(true);
        expect(panel().nextElementSibling).toBe(sheet());
        expect(CSS_TEXT).toMatch(/\.rd-groom__body--drawer\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)[^}]*grid-template-rows: auto auto/);
        expect($(".rd-bands")!.classList.contains("rd-bands--stacked")).toBe(true);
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
        expect(pageScrolled).not.toHaveBeenCalled();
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

    it("starts the top zone at the backlog panel's top edge", async () => {
        boxes.set("rd-bands-scroll", { top: 64, height: 700, width: 800, right: 800 });
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        const drag = await dragFrom(1);
        await drag.over(10);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()).toEqual([]);
        await drag.over(70);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls().length).toBeGreaterThan(0);
        expect(scrolls().every((d) => d < 0)).toBe(true);
        await drag.end();
    });

    it("scrolls the document at the viewport edge on mobile", async () => {
        setWindow(500);
        boxes.set("rd-bands-scroll", { height: 480, width: 500, right: 500 });
        await open();
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
        scrolled.mockClear();
        const drag = await dragFrom(1);
        await drag.over(600);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()).toEqual([]);
        expect(pageScrolled).not.toHaveBeenCalled();
        await drag.over(WINDOW_H - 10);
        await wait(EDGE_HOLD_MS + 100);
        expect(scrolls()).toEqual([]);
        expect(pageScrolled).toHaveBeenCalledWith(0, expect.any(Number));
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
