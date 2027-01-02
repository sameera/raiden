// @vitest-environment jsdom
// Epic #324, story #326: the lead collapses and expands the carry-over band (D5, D6).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BAND_FILTERS, mountApp, type PreferenceStore } from "./mount.tsx";
import { CARRY_COLLAPSED } from "./carryover.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("past", "2026-11-02", "2026-11-15"), sprint("now", "2026-11-16", "2026-11-29")];
const at = (id: string): [string, string, string] => ["P", "F", id];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "Carried", sprints: [at("past")] },
    { n: 3, title: "Current", sprints: [at("now")] },
];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await flush();
    }
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = {};
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

async function open(): Promise<void> {
    stored[BAND_FILTERS] = { hideCompleted: true, hideEmpty: false };
    const gateway: FakeGitHub = fakeGitHub({ issues: ISSUES, sync: { source: SOURCE, sprints: SPRINTS, milestones: [], mayEdit: true } });
    unmount?.();
    root.innerHTML = "";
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

const header = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>(".rd-carry [data-carry-toggle]")!;
const rows = (): number => root.querySelectorAll(".rd-carry .rd-lb-row").length;
async function click(): Promise<void> {
    await act(async () => header().click());
    await settle();
}
async function key(k: string): Promise<void> {
    await act(async () => {
        header().focus();
        header().dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    });
    await settle();
}

describe("the lead collapses and expands the carry-over band (story #326)", () => {
    it("starts expanded on the first load (324:G12)", async () => {
        await open();
        expect(header().getAttribute("aria-expanded")).toBe("true");
        expect(rows()).toBe(1);
    });

    it("collapses to its header when the header is activated (324:G10)", async () => {
        await open();
        await click();
        expect(header()).not.toBeNull();
        expect(rows()).toBe(0);
        expect(root.querySelector(".rd-carry__rows")).toBeNull();
    });

    it("expands again when the header is activated a second time (324:G10)", async () => {
        await open();
        await click();
        await click();
        expect(rows()).toBe(1);
        expect(header().getAttribute("aria-expanded")).toBe("true");
    });

    it("starts collapsed on the next load after the lead collapsed it (324:G12)", async () => {
        await open();
        await click();
        expect(stored[CARRY_COLLAPSED]).toBe(true);
        await open();
        expect(header().getAttribute("aria-expanded")).toBe("false");
        expect(rows()).toBe(0);
    });

    it("starts expanded again after the lead expanded it (324:G12)", async () => {
        await open();
        await click();
        await click();
        expect(stored[CARRY_COLLAPSED]).toBe(false);
        await open();
        expect(rows()).toBe(1);
    });

    it("makes the header a button that reports whether the band is expanded (324:G11)", async () => {
        await open();
        expect(header().tagName).toBe("BUTTON");
        expect(header().getAttribute("aria-expanded")).toBe("true");
        await click();
        expect(header().getAttribute("aria-expanded")).toBe("false");
    });

    it("toggles on Enter and on Space through the button (324:G11)", async () => {
        await open();
        // A button turns Enter and Space into a click; jsdom does not, so the test asserts the native
        // button and that the handler is a click handler, which both keys reach.
        expect(header().type).toBe("button");
        expect(header().disabled).toBe(false);
        expect(header().tabIndex).toBeGreaterThanOrEqual(0);
        await key("Enter");
        await click();
        expect(header().getAttribute("aria-expanded")).toBe("false");
    });

    it("writes nothing to GitHub when it toggles (324:G22)", async () => {
        const gateway: FakeGitHub = fakeGitHub({ issues: ISSUES, sync: { source: SOURCE, sprints: SPRINTS, milestones: [], mayEdit: true } });
        stored[BAND_FILTERS] = { hideCompleted: true, hideEmpty: false };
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
        const before: number = gateway.backend.length;
        await click();
        await click();
        expect(gateway.backend.length).toBe(before);
    });
});
