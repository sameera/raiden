// @vitest-environment jsdom
// Epic #229, stories #230 and #231: the Issue View sheet as a fourth column, and resizable (G1 to G9).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { columnMax, fitIssueWidth, isColumn } from "./issuesheet.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub } from "./testing/fakegraph.ts";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { showAllBands } from "./testing/prefs.ts";

const CSS_TEXT: string = readFileSync(fileURLToPath(new NodeURL("./app.css", import.meta.url)), "utf8");
const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SYNC = {
    source: { project: "P", field: "F" },
    sprints: [{ id: "F#a", field: "F", iteration: "a", name: "Sprint a", start: "2030-01-01", end: "2030-01-14", origin: "github" }],
};

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const room = { body: 2200 };
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
};

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    room.body = 2200;
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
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
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

async function open(): Promise<void> {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: room.body });
    const gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (/^\/repos\/[^/]+\/[^/]+\/issues\/\d+$/.test(request.path)) {
                return { ok: true, status: 200, body: { title: "Read", state: "open", state_reason: null, body_html: "<p>Body</p>", html_url: "x" } };
            }
            return github.request(request);
        },
    };
    const github = fakeGitHub({ issues: [{ n: 1, title: "Loose" }], sync: SYNC });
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
const handle = (): HTMLElement => $<HTMLElement>('.rd-issue-sheet [role="separator"]')!;
const width = (): number => Number(handle().getAttribute("aria-valuenow"));
async function openIssue(): Promise<void> {
    await act(async () => void $<HTMLElement>('.rd-lb-row[data-num="1"] a.rd-ref')!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, button: 0 })));
    await settle();
}
async function press(k: string, shiftKey: boolean = false): Promise<void> {
    await act(async () => void handle().dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true })));
    await settle();
}
async function resizeTo(body: number): Promise<void> {
    room.body = body;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: body });
    await act(async () => void window.dispatchEvent(new Event("resize")));
    await settle();
}

describe("the layout cut-off (G1, G5)", () => {
    it("is a column exactly when the room left after the side sheet, its divider and 520 is at least 800", () => {
        // 320 + 16 + 520 + 800 = 1656.
        expect(isColumn(1656, 320)).toBe(true);
        expect(isColumn(1655, 320)).toBe(false);
        expect(isColumn(1656 + 100, 420)).toBe(true);
        expect(isColumn(1656 + 99, 420)).toBe(false);
        expect(isColumn(0, 320)).toBe(false);
        expect(columnMax(1656, 320)).toBe(520);
    });
    it("fits the lead's width between 360 and the room, and uses 520 when none is set (G6)", () => {
        expect(fitIssueWidth(undefined, 900)).toBe(520);
        expect(fitIssueWidth(100, 900)).toBe(360);
        expect(fitIssueWidth(2000, 900)).toBe(900);
    });
    it("opens as a fourth grid track at 1656 and as an overlay at 1655 (G1, G2)", async () => {
        room.body = 1656;
        await open();
        await openIssue();
        expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(true);
        expect($(".rd-groom__body")!.classList.contains("rd-groom__body--issue")).toBe(true);
        expect(sheet()!.parentElement).toBe($(".rd-groom__body"));
        expect(sheet()!.style.position).toBe("");
        expect(sheet()!.style.left).toBe("");
        await resizeTo(1655);
        expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(false);
        expect(sheet()!.parentElement).toBe($(".rd-groom__body"));
        expect($(".rd-groom__body")!.classList.contains("rd-groom__body--issue")).toBe(false);
    });
    it("shows the overlay below the cut-off and takes the track back on close (G3)", async () => {
        room.body = 1500;
        await open();
        await openIssue();
        expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(false);
        await resizeTo(2200);
        expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(true);
        await act(async () => void $<HTMLElement>(".rd-issue-sheet__close")!.click());
        await settle();
        expect(sheet()).toBeNull();
        expect($(".rd-groom__body")!.classList.contains("rd-groom__body--issue")).toBe(false);
    });
    it("keeps the same sheet element, its issue and its scroll across the cut-off (G4)", async () => {
        room.body = 2200;
        await open();
        await openIssue();
        const before: HTMLElement = sheet()!;
        const content: HTMLElement = $<HTMLElement>(".rd-issue-sheet__content")!;
        content.scrollTop = 40;
        await resizeTo(1500);
        expect(sheet()).toBe(before);
        expect(before.isConnected).toBe(true);
        expect(before.parentElement).toBe($(".rd-groom__body"));
        expect($<HTMLElement>(".rd-issue-sheet__content")).toBe(content);
        expect(content.scrollTop).toBe(40);
        expect($(".rd-issue-sheet__title")!.textContent).toBe("Read");
        await resizeTo(2200);
        expect(sheet()).toBe(before);
        expect($(".rd-issue-sheet__title")!.textContent).toBe("Read");
    });
    it("never flips the layout when a width change is dragged or keyed (G5)", async () => {
        room.body = 1656;
        await open();
        await openIssue();
        stored["groomIssueWidth"] = 900;
        await press("ArrowLeft", true);
        await press("Home");
        await press("End");
        expect(sheet()!.classList.contains("rd-issue-sheet--column")).toBe(true);
    });
});

describe("the width handle (G6 to G9)", () => {
    it("works below 760px at the fitted width, up to the window width (F1, F2)", async () => {
        room.body = 600;
        await open();
        await openIssue();
        expect(handle()).not.toBeNull();
        expect(width()).toBe(520);
        await press("ArrowLeft", true);
        expect(width()).toBe(584);
        await press("End");
        expect(width()).toBe(600);
        expect(sheet()!.style.width).toBe("600px");
        await press("Home");
        expect(sheet()!.style.width).toBe("360px");
        expect(stored["groomIssueWidth"]).toBe(360);
    });
    it("sits inside the sheet in column layout, so it does not overlap the side sheet (F3)", async () => {
        room.body = 2200;
        await open();
        await openIssue();
        expect(handle().closest(".rd-issue-sheet")).toBe(sheet());
        expect(CSS_TEXT).toMatch(/\.rd-issue-sheet--column \.rd-issue-sheet__handle\s*\{[^}]*inset-inline-start:\s*0/);
        expect(CSS_TEXT).not.toMatch(/759px\)\s*\{\s*\.rd-issue-sheet/);
    });
    it("is a focusable separator that reports the width, 520 by default, in both layouts (G7)", async () => {
        room.body = 2200;
        await open();
        await openIssue();
        expect(handle().getAttribute("role")).toBe("separator");
        expect(handle().tabIndex).toBe(0);
        expect(width()).toBe(520);
        expect(handle().getAttribute("aria-valuemin")).toBe("360");
        await resizeTo(1500);
        expect(handle().getAttribute("role")).toBe("separator");
        expect(width()).toBe(520);
    });
    it("Left widens and Right narrows by 16, or 64 with Shift (G7)", async () => {
        await open();
        await openIssue();
        await press("ArrowLeft");
        expect(width()).toBe(536);
        await press("ArrowLeft", true);
        expect(width()).toBe(600);
        await press("ArrowRight");
        expect(width()).toBe(584);
        await press("ArrowRight", true);
        expect(width()).toBe(520);
    });
    it("stops at 360 and at the column room, and a column's room leaves the bands 800 (G6)", async () => {
        room.body = 1800;
        await open();
        await openIssue();
        await press("Home");
        expect(width()).toBe(360);
        await press("ArrowRight", true);
        expect(width()).toBe(360);
        await press("End");
        // 1800 - 320 - 16 - 800
        expect(width()).toBe(664);
        expect(handle().getAttribute("aria-valuemax")).toBe("664");
        await press("ArrowLeft", true);
        expect(width()).toBe(664);
    });
    it("stops at the window width in overlay layout (G6)", async () => {
        room.body = 1500;
        await open();
        await openIssue();
        await press("End");
        expect(width()).toBe(1500);
        expect(sheet()!.style.width).toBe("1500px");
    });
    it("stores the width under its own key, and reopens at it after closing (G8)", async () => {
        await open();
        await openIssue();
        await press("ArrowLeft", true);
        expect(stored["groomIssueWidth"]).toBe(584);
        expect(stored["groomSheetWidth"]).toBeUndefined();
        expect(stored["groomBacklogWidth"]).toBeUndefined();
        await act(async () => void $<HTMLElement>(".rd-issue-sheet__close")!.click());
        await settle();
        await openIssue();
        expect(width()).toBe(584);
    });
    it("reads the stored width before the first render, after a reload (G8)", async () => {
        stored["groomIssueWidth"] = 600;
        await open();
        await openIssue();
        expect(width()).toBe(600);
    });
    it("fits the shown width without overwriting the stored one (G9)", async () => {
        stored["groomIssueWidth"] = 2000;
        room.body = 1800;
        await open();
        await openIssue();
        expect(width()).toBe(664);
        await resizeTo(1500);
        expect(width()).toBe(1500);
        expect(stored["groomIssueWidth"]).toBe(2000);
    });
    it("shows a stored width under 360 as 360 and leaves it stored (G6, G9)", async () => {
        stored["groomIssueWidth"] = 300;
        await open();
        await openIssue();
        expect(width()).toBe(360);
        expect(stored["groomIssueWidth"]).toBe(300);
    });
    it("reads the width at its stored value after a fit narrowed it", async () => {
        stored["groomIssueWidth"] = 2000;
        await open();
        await openIssue();
        expect(stored["groomIssueWidth"]).toBe(2000);
        await resizeTo(1500);
        expect(stored["groomIssueWidth"]).toBe(2000);
    });
});
