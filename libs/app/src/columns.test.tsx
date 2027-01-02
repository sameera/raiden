// @vitest-environment jsdom
// Story #88: the band view's divider moves in the direction of the key, and the backlog column
// leaves the goal column 1/4 of the view by default (D16, D18, G33, G44, G45, G48).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SYNC = {
    source: { project: "P", field: "F" },
    sprints: [{ id: "F#a", field: "F", iteration: "a", name: "Sprint a", start: "2030-01-01", end: "2030-01-14", origin: "github" }],
};

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const space = { w: 1600 };
const bodySpace = { w: 1400 };
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = {};
    space.w = 1600;
    bodySpace.w = 1400;
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const width = this.classList.contains("rd-bands") ? space.w : this.classList.contains("rd-groom__body") ? bodySpace.w : null;
        return width === null ? original.call(this) : ({ width, left: 0, right: width, top: 0, bottom: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect);
    });
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

async function open(): Promise<void> {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway: fakeGitHub({ issues: [{ n: 1 }], sync: SYNC }),
            repo: createRepoStore(WIDGETS),
        });
    });
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

const divider = (): HTMLElement => root.querySelector<HTMLElement>(".rd-divider")!;
const width = (): number => Number(divider().getAttribute("aria-valuenow"));
const shown = (): number => parseInt(root.querySelector<HTMLElement>(".rd-bands")!.style.getPropertyValue("--rd-backlog-w"), 10);
async function key(k: string, extra: KeyboardEventInit = {}): Promise<void> {
    await act(() => {
        divider().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...extra }));
    });
}
async function drag(from: number, to: number): Promise<void> {
    const ev = (type: string, x: number): void => {
        const e: Event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(e, { clientX: x, pointerId: 1 });
        divider().dispatchEvent(e);
    };
    divider().setPointerCapture = vi.fn();
    divider().releasePointerCapture = vi.fn();
    await act(() => ev("pointerdown", from));
    await act(() => ev("pointermove", to));
    await act(() => ev("pointerup", to));
}

describe("the band view's divider (D16, D18)", () => {
    it("reports the backlog column's width, and the column is on the right of the divider (G45)", async () => {
        await open();
        expect(width()).toBe(shown());
        const head = Array.from(root.querySelectorAll(".rd-bands__head > *"), (el) => el.className.split(" ").find((c) => c.startsWith("rd-bands__col--") || c === "rd-divider"));
        expect(head).toEqual(["rd-bands__col--goals", "rd-bands__col--backlog"]);
        expect(divider().parentElement).toBe(root.querySelector(".rd-bands"));
    });

    it("leaves the goal column 1/4 of the view by default, fitted to both minimums (G48)", async () => {
        await open();
        // 1600 - 400 for the goal column - 16 for the divider.
        expect(shown()).toBe(1184);
        expect(stored["groomBacklogWidth"]).toBeUndefined();
        unmount?.();
        space.w = 1000;
        root.innerHTML = "";
        await open();
        // The goal column would take 250, but must keep its minimum: 1000 - 360 - 16.
        expect(shown()).toBe(624);
    });

    it("moves the divider in the direction of the key: Left widens the backlog, Right narrows it (G44)", async () => {
        await open();
        const start: number = width();
        await key("ArrowLeft");
        expect(width()).toBeGreaterThan(start);
        const wider: number = width();
        await key("ArrowRight");
        expect(width()).toBe(start);
        await key("ArrowLeft", { shiftKey: true });
        expect(width() - start).toBeGreaterThan(wider - start);
        await key("Home");
        expect(width()).toBe(Number(divider().getAttribute("aria-valuemin")));
        await key("End");
        expect(width()).toBe(Number(divider().getAttribute("aria-valuemax")));
    });

    it("widens the backlog on a drag to the left and narrows it on a drag to the right (G44)", async () => {
        await open();
        const start: number = width();
        await drag(500, 480);
        expect(width()).toBe(start + 20);
        expect(stored["groomBacklogWidth"]).toBe(start + 20);
        await drag(500, 530);
        expect(width()).toBe(start - 10);
    });

    it("resets to the default on double click and on Enter (G48)", async () => {
        await open();
        await key("ArrowLeft", { shiftKey: true });
        expect(width()).not.toBe(1184);
        await act(() => {
            divider().dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        });
        expect(width()).toBe(1184);
        await key("ArrowLeft", { shiftKey: true });
        await key("Enter");
        expect(width()).toBe(1184);
    });

    it("keeps one preferred width, fits it to the view and never overwrites it (G39, G45)", async () => {
        stored["groomBacklogWidth"] = 900;
        // 800 beside the side sheet keeps the columns side by side (story #137, G18).
        space.w = 800;
        await open();
        expect(shown()).toBe(424);
        expect(stored["groomBacklogWidth"]).toBe(900);
        space.w = 2000;
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(shown()).toBe(900);
    });
});

describe("the unplanned issues divider", () => {
    const sheetDivider = (): HTMLElement => root.querySelector<HTMLElement>('.rd-groom__body > .rd-divider')!;
    const sheetWidth = (): number => Number(sheetDivider().getAttribute("aria-valuenow"));

    it("keeps the backlog width when the unplanned pane takes space from the goals column", async () => {
        await open();
        const backlog = shown();
        const goals = space.w - backlog - 16;
        await act(() => { sheetDivider().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true })); });
        space.w -= 16;
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(sheetWidth()).toBe(336);
        expect(shown()).toBe(backlog);
        expect(space.w - shown() - 16).toBe(goals - 16);
        expect(stored["groomBacklogWidth"]).toBeUndefined();

        bodySpace.w += 100;
        space.w += 100;
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(shown()).toBe(Math.round(space.w * (1 - 0.25)) - 16);
    });

    it("resizes with the keyboard and drag, then restores the saved width", async () => {
        await open();
        expect(sheetWidth()).toBe(320);
        expect(sheetDivider().getAttribute("aria-label")).toBe("Resize unplanned issues");
        await act(() => { sheetDivider().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true })); });
        expect(sheetWidth()).toBe(336);
        expect(stored["groomSheetWidth"]).toBe(336);
        const el = sheetDivider();
        el.setPointerCapture = vi.fn();
        el.releasePointerCapture = vi.fn();
        const pointer = (type: string, x: number): void => {
            const e = new Event(type, { bubbles: true });
            Object.assign(e, { clientX: x, pointerId: 1 });
            el.dispatchEvent(e);
        };
        await act(() => pointer("pointerdown", 500));
        await act(() => pointer("pointermove", 530));
        await act(() => pointer("pointerup", 530));
        expect(sheetWidth()).toBe(306);
        expect(stored["groomSheetWidth"]).toBe(306);
        unmount?.();
        root.innerHTML = "";
        await open();
        expect(sheetWidth()).toBe(306);
        expect(root.querySelector<HTMLElement>(".rd-groom__body")!.style.getPropertyValue("--rd-sheet-w")).toBe("306px");
    });

    it("fits a saved width without overwriting it and resets on double click", async () => {
        stored["groomSheetWidth"] = 700;
        bodySpace.w = 1000;
        await open();
        expect(sheetWidth()).toBe(624);
        expect(stored["groomSheetWidth"]).toBe(700);
        bodySpace.w = 1400;
        await act(() => void window.dispatchEvent(new Event("resize")));
        expect(sheetWidth()).toBe(700);
        await act(() => { sheetDivider().dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); });
        expect(sheetWidth()).toBe(320);
        expect(stored["groomSheetWidth"]).toBe(320);
    });
});
