// @vitest-environment jsdom
// Story #316 (epic #311): the Timeline shows sprints under the milestones the lead assigned them to,
// on the wide axis and in the narrow list. The page still only reads.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeSync } from "./testing/fakegraph.ts";
import { SYNC_PATH } from "./groomingsync.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const spr = (n: number, start: string, end: string) => ({ id: `F#s${n}`, field: "F", iteration: `s${n}`, name: `Sprint ${n}`, start, end, origin: "github" });
const mile = (n: number, due: string | null, extra: Record<string, unknown> = {}) => ({
    id: `MI_${n}`, number: n, title: `Milestone ${n}`, due: due === null ? "" : `${due}T08:00:00Z`, description: `About ${n}`, state: "OPEN", origin: "github", ...extra,
});
// Today is 2026-11-20. Sprint 2 is the current sprint. By dates alone, sprints 1 to 3 sit under
// Milestone 1 (due Nov 30) and sprint 4 under Milestone 2 (due Dec 31).
const SPRINTS = [spr(1, "2026-11-02", "2026-11-15"), spr(2, "2026-11-16", "2026-11-29"), spr(3, "2026-11-30", "2026-12-13"), spr(4, "2026-12-14", "2026-12-27")];
const OPEN_MILESTONES = [mile(1, "2026-11-30"), mile(2, "2026-12-31")];

let root: HTMLElement;
let unmount: (() => void) | undefined;
const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const text = (): string => root.textContent ?? "";
const click = (label: string) => act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());
const setWidth = (w: number): void => void Object.defineProperty(window, "innerWidth", { configurable: true, value: w });

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    setWidth(1024);
    vi.useRealTimers();
});

async function openTimeline(gateway: FakeGitHub): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo: createRepoStore(WIDGETS),
        });
    });
    for (let i = 0; i < 6; i++) {
        await flush();
    }
    if (root.querySelector(".rd-mobile-nav")) await click("Navigation");
    await click("Timeline");
    for (let i = 0; i < 6; i++) {
        await flush();
    }
}
const withSync = (sync: FakeSync): FakeGitHub => fakeGitHub({ issues: [], sync: { source: { project: "P", field: "F" }, ...sync } });
const blocks = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".rd-rm-ms[data-milestone]")];
const title = (b: HTMLElement): string => b.querySelector(".rd-rm-ms__name")!.textContent!;
const span = (b: HTMLElement): string => b.style.gridColumn;
// Every milestone block's title with the columns it spans, left to right.
const lane = (): string[] => blocks().map((b) => `${title(b)} ${span(b)}`);

describe("the Timeline groups sprints as the lead assigned them (AC1 to AC4)", () => {
    it("shows a sprint assigned to an open milestone under it, and the milestone's status counts it (AC1, 311:G5, 311:G30)", async () => {
        // Sprint 2 is the current sprint, so Milestone 2 is in progress once sprint 2 is assigned to it.
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2" } }));
        expect(lane()).toEqual(["Milestone 1 1 / 2", "Milestone 2 2 / 3", "Milestone 1 3 / 4", "Milestone 2 4 / 5"]);
        const two = blocks().filter((b) => title(b) === "Milestone 2");
        expect(two).toHaveLength(2);
        for (const b of two) {
            expect(b.querySelector(".rd-pill")!.textContent).toBe("In progress");
        }
        expect(blocks().filter((b) => title(b) === "Milestone 1").map((b) => b.querySelector(".rd-pill")!.textContent)).toEqual(["Next", "Next"]);
    });

    it("gives every block of one milestone the same status and the same sprint count, counting the sprints the lead placed (311:G30)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2" } }));
        const when = (name: string): string[] => blocks().filter((b) => title(b) === name).map((b) => b.querySelector(".rd-rm-ms__when")!.textContent!.replace(/, from .*/, ""));
        expect(when("Milestone 1")).toEqual(["Due Nov 30 · 2 sprints", "Due Nov 30 · 2 sprints"]);
        expect(when("Milestone 2")).toEqual(["Due Dec 31 · 2 sprints", "Due Dec 31 · 2 sprints"]);
        // Milestone 1 has one due-date flag for its two blocks. Milestone 2 is due after the axis ends.
        expect(root.querySelectorAll(".rd-rm-due")).toHaveLength(1);
    });

    it("shows a sprint the lead removed under No milestone, on the axis and in the list (AC2, 311:G8)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s1": null } }));
        expect(lane()).toEqual(["Milestone 1 2 / 4", "Milestone 2 4 / 5"]);
        expect(root.querySelector<HTMLElement>(".rd-rm-ms--none")!.style.gridColumn).toBe("1 / 2");
        expect(root.querySelector(".rd-rm-ms--none .rd-rm-ms__name")!.textContent).toBe("No milestone");
        unmount?.();
        root.innerHTML = "";
        setWidth(600);
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s1": null } }));
        const none = root.querySelector(".rd-rm-list [data-group='none']")!;
        expect(none.textContent).toContain("Sprint 1");
        expect(none.textContent).not.toContain("Sprint 2");
    });

    it("keeps a removed sprint under No milestone when a milestone that fits its dates is added (AC2, 311:G8)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [...OPEN_MILESTONES, mile(3, "2026-11-10")], placements: { "F#s1": null } }));
        expect(root.querySelector<HTMLElement>(".rd-rm-ms--none")!.style.gridColumn).toBe("1 / 2");
        expect(blocks().find((b) => title(b) === "Milestone 3")).toBeUndefined();
    });

    it("shows every sprint under the title of its own milestone when a milestone's sprints are not next to each other, on the axis and in the narrow list (AC3, 311:G28, 311:G29)", async () => {
        const sync: FakeSync = { sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2" } };
        await openTimeline(withSync(sync));
        const own: Record<string, string> = {};
        for (const b of blocks()) {
            const [from, to] = span(b).split(" / ").map(Number) as [number, number];
            for (let c = from; c < to; c++) {
                own[`Sprint ${c}`] = title(b);
            }
        }
        expect(own).toEqual({ "Sprint 1": "Milestone 1", "Sprint 2": "Milestone 2", "Sprint 3": "Milestone 1", "Sprint 4": "Milestone 2" });
        unmount?.();
        root.innerHTML = "";
        setWidth(600);
        await openTimeline(withSync(sync));
        const groups = [...root.querySelectorAll<HTMLElement>(".rd-rm-list > [data-milestone]")];
        expect(groups.map((g) => g.getAttribute("data-milestone"))).toEqual(["1", "2"]);
        expect(groups[0]!.textContent).toContain("Sprint 1");
        expect(groups[0]!.textContent).toContain("Sprint 3");
        expect(groups[0]!.textContent).not.toContain("Sprint 2");
        expect(groups[1]!.textContent).toContain("Sprint 2");
        expect(groups[1]!.textContent).toContain("Sprint 4");
    });

    it("shows a sprint assigned to a milestone that has since closed under it when delivered milestones are shown and the sprint started by the day it closed, and hides it otherwise (AC4, 311:G7)", async () => {
        // Milestone 5 closed on Nov 17 and was due Nov 10. Sprint 1 goes there by its dates, and sprint 2 by choice.
        const closed = mile(5, "2026-11-10", { state: "CLOSED", closed: "2026-11-17T12:00:00Z" });
        const sync: FakeSync = { sprints: SPRINTS, milestones: [closed, ...OPEN_MILESTONES], placements: { "F#s2": "MI_5", "F#s3": "MI_5" } };
        await openTimeline(withSync(sync));
        const sw = (): HTMLInputElement => [...root.querySelectorAll<HTMLInputElement>("input.rd-switch__input")].find((i) => i.parentElement!.textContent!.includes("Show delivered milestones"))!;
        // Hidden while delivered milestones are hidden: its columns stay, with no block.
        expect(blocks().map(title)).not.toContain("Milestone 5");
        expect(root.querySelectorAll(".rd-tl__tick")).toHaveLength(4);
        await act(() => void sw().click());
        await flush();
        // Sprint 2 started by the day it closed and stays; sprint 3 started after it and goes by its dates.
        const five = blocks().filter((b) => title(b) === "Milestone 5");
        expect(five.map(span)).toEqual(["1 / 3"]);
        expect(five[0]!.textContent).toContain("Delivered");
        expect(blocks().filter((b) => title(b) === "Milestone 1").map(span)).toEqual(["3 / 4"]);
    });

    it("keeps the Tab order of each milestone block before the sprint blocks under it, for every block of a split milestone (311:G38)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2" } }));
        const stops = [...root.querySelectorAll<HTMLElement>(".rd-timeline .rd-rm-tl [data-stop]")].map((e) => e.getAttribute("data-stop")!);
        expect(stops).toHaveLength(8);
        expect(stops.map((s) => s.slice(0, 2))).toEqual(["m:", "s:", "m:", "s:", "m:", "s:", "m:", "s:"]);
        expect(stops.filter((s) => s.startsWith("s:"))).toEqual(["s:F#s1", "s:F#s2", "s:F#s3", "s:F#s4"]);
        expect(new Set(stops).size).toBe(8);
        expect(root.querySelector(".rd-rm-ms--none")).toBeNull();
    });

    it("opens a milestone block's card with all of that milestone's sprints, whichever block opens it (311:G30)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2" } }));
        const one = blocks().filter((b) => title(b) === "Milestone 1");
        await act(() => void one[1]!.focus());
        const card = root.querySelector(".rd-rm-card")!;
        expect(card.textContent).toContain("2 sprints");
        expect(card.textContent).toContain("Sprint 1");
        expect(card.textContent).toContain("Sprint 3");
    });
});

describe("the Timeline's No milestone text and the out-of-view list (311:G32)", () => {
    it("never says the sprints under No milestone start after the last due date, on the axis or in the list (311:G32)", async () => {
        const sync: FakeSync = { sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s1": null } };
        await openTimeline(withSync(sync));
        expect(root.querySelector(".rd-rm-ms--none")).not.toBeNull();
        expect(text()).not.toContain("Sprints after the last due date");
        unmount?.();
        root.innerHTML = "";
        setWidth(600);
        await openTimeline(withSync(sync));
        expect(root.querySelector("[data-group='none']")).not.toBeNull();
        expect(text()).not.toContain("Sprints after the last due date");
    });

    it("introduces a milestone with no sprint in view as 'No sprint in view:' (311:G29, 311:G32)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-11-01"), mile(2, "2026-12-05")] }));
        expect(text()).toContain("No sprint in view:");
        expect(text()).not.toContain("Due outside the sprints shown");
    });
});

describe("the Timeline stays read-only (311:G37)", () => {
    it("writes nothing and sends one sync on opening, whatever the lead assigned (311:G37)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: OPEN_MILESTONES, placements: { "F#s2": "MI_2", "F#s1": null } });
        await openTimeline(g);
        const before = g.backend.filter((r) => r.path === SYNC_PATH).length;
        expect(g.backend.slice(-1)[0]).toEqual({ to: "backend", path: SYNC_PATH, method: "POST", body: { owner: "acme", name: "widgets" } });
        await flush();
        expect(g.backend.filter((r) => r.path === SYNC_PATH).length).toBe(before);
        expect(g.backend.filter((r) => r.path !== SYNC_PATH)).toEqual([]);
        expect(root.querySelectorAll("[draggable='true']")).toHaveLength(0);
    });
});
