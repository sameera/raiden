// @vitest-environment jsdom
// Epic #324, story #325: the carry-over band lists the open issues of ended sprints (D1, D2, D8).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { BAND_FILTERS, mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const SOURCE = { project: "P", field: "F" };
const sprint = (id: string, start: string, end: string) => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const milestone = (n: number, title: string, due: string, state = "OPEN") => ({ id: `M_${n}`, number: n, title, due, description: "", state, origin: "github" });
// Today is Nov 20, 2026. "old" and "past" ended; "edge" ends today; "now" is current; "next" is ahead.
const SPRINTS = [
    sprint("old", "2026-10-19", "2026-11-01"),
    sprint("past", "2026-11-02", "2026-11-15"),
    sprint("edge", "2026-11-06", "2026-11-20"),
    sprint("now", "2026-11-16", "2026-11-29"),
    sprint("next", "2026-11-30", "2026-12-13"),
];
const MILESTONES = [milestone(1, "Alpha", "2026-11-15T00:00:00Z"), milestone(2, "Beta", "2026-12-31T00:00:00Z")];
const at = (id: string): [string, string, string] => ["P", "F", id];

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

function live(issues: FakeIssue[], milestones = MILESTONES, sprints = SPRINTS): FakeGitHub {
    return fakeGitHub({ issues, sync: { source: SOURCE, sprints, milestones, mayEdit: true } });
}
async function open(gateway: FakeGitHub, hideCompleted: boolean): Promise<void> {
    stored[BAND_FILTERS] = { hideCompleted, hideEmpty: false };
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

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const carry = (): HTMLElement | null => $<HTMLElement>(".rd-carry");
const carryRows = (sprintId: string): string[] =>
    $$<HTMLElement>(`.rd-carry .rd-carry__sprint[data-sprint="F#${sprintId}"] .rd-lb-row`).map((r) => r.dataset.num!);
const bandRows = (sprintId: string): string[] => $$<HTMLElement>(`.rd-band[data-sprint="F#${sprintId}"] .rd-lb-row`).map((r) => r.dataset.num!);
const bandIds = (): string[] => $$<HTMLElement>(".rd-band[data-sprint]").map((b) => b.dataset.sprint!);
const writes = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
const targets = (g: FakeGitHub): (string | null)[] => writes(g).map((r) => (r.body as { sprint: string | null }).sprint);

class Transfer {
    data: Map<string, string> = new Map();
    effectAllowed: string = "";
    dropEffect: string = "";
    get types(): string[] {
        return [...this.data.keys()];
    }
    setData(type: string, value: string): void {
        this.data.set(type, value);
    }
    getData(type: string): string {
        return this.data.get(type) ?? "";
    }
}
function fire(el: Element, type: string, dt: Transfer): Event {
    const event: Event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: dt });
    el.dispatchEvent(event);
    return event;
}
async function dragOnto(from: Element, onto: Element): Promise<Event> {
    const dt = new Transfer();
    let over: Event | undefined;
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(onto, "dragenter", dt);
        over = fire(onto, "dragover", dt);
        fire(onto, "drop", dt);
        fire(from, "dragend", dt);
    });
    await settle();
    return over!;
}
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
async function press(n: number, key: "ArrowUp" | "ArrowDown"): Promise<void> {
    const el: HTMLElement = row(n).querySelector<HTMLElement>(".rd-ref")!;
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}

const ISSUES: FakeIssue[] = [
    { n: 1, title: "Carried", sprints: [at("past")] },
    { n: 2, title: "Also carried", sprints: [at("old")] },
    { n: 3, title: "Current", sprints: [at("now")] },
    { n: 4, title: "Unplanned" },
];

describe("the carry-over band lists open issues from ended sprints (story #325)", () => {
    it("shows the issues of an ended sprint under its name with the switch on (324:G1)", async () => {
        await open(live(ISSUES), true);
        expect(carry()).not.toBeNull();
        expect(carryRows("past")).toEqual(["1"]);
        expect(carryRows("old")).toEqual(["2"]);
        expect($(`.rd-carry__sprint[data-sprint="F#past"] .rd-carry__name`)!.textContent).toContain("Sprint past");
        expect(bandIds()).not.toContain("F#past");
    });

    it("shows the issues with the switch off and gives the sprint no band of its own, so each issue shows once (324:G1, 324:G2)", async () => {
        await open(live(ISSUES), false);
        expect(carryRows("past")).toEqual(["1"]);
        expect(bandIds()).not.toContain("F#past");
        expect(bandIds()).not.toContain("F#old");
        for (const n of [1, 2, 3, 4]) {
            expect($$(`.rd-lb-row[data-num="${n}"]`).length, `issue ${n}`).toBe(1);
        }
    });

    it("draws no band and no empty header when no ended sprint holds an issue (324:G3)", async () => {
        await open(live([{ n: 3, sprints: [at("now")] }, { n: 4 }]), true);
        expect(carry()).toBeNull();
        await open(live([{ n: 3, sprints: [at("now")] }, { n: 4 }]), false);
        expect(carry()).toBeNull();
    });

    it("keeps an ended sprint with no issue under the switch exactly as before (324:G4)", async () => {
        const gateway = live([{ n: 3, sprints: [at("now")] }]);
        await open(gateway, true);
        expect(bandIds()).not.toContain("F#past");
        await open(gateway, false);
        expect(bandIds()).toEqual(expect.arrayContaining(["F#old", "F#past", "F#edge", "F#now", "F#next"]));
    });

    it("never takes a sprint that ends today (324:G5)", async () => {
        await open(live([{ n: 5, sprints: [at("edge")] }]), true);
        expect(carry()).toBeNull();
        expect(bandRows("edge")).toEqual(["5"]);
    });

    it("draws the band above every milestone header, the No milestone break and every sprint band, with no goal card (324:G6)", async () => {
        await open(live(ISSUES), false);
        const first: Element = $(".rd-milestone, .rd-band[data-sprint], .rd-bands__loose, .rd-carry")!;
        expect(first).toBe(carry());
        const later: Element[] = $$(".rd-milestone, .rd-band[data-sprint], .rd-bands__loose");
        expect(later.length).toBeGreaterThan(0);
        for (const el of later) {
            expect(carry()!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
        expect(carry()!.querySelector(".rd-band__goal, .rd-band__goal-edit, textarea")).toBeNull();
    });

    it("groups the issues under the milestone of their sprint (324:G7)", async () => {
        await open(live(ISSUES), true);
        expect($$(".rd-carry__milestone").map((h) => h.textContent)).toEqual(["Alpha"]);
        expect($$(".rd-carry__group[data-milestone='M_1'] .rd-carry__sprint").map((e) => e.getAttribute("data-sprint"))).toEqual(["F#old", "F#past"]);
    });

    it("keeps the sprints of a closed milestone under its name (324:G7)", async () => {
        const closed = { ...milestone(1, "Alpha", "2026-11-15T00:00:00Z", "CLOSED"), closed: "2026-11-16T12:00:00Z" };
        await open(live(ISSUES, [closed, MILESTONES[1]!]), true);
        expect($$(".rd-carry__milestone").map((h) => h.textContent)).toEqual(["Alpha"]);
        expect(carryRows("past")).toEqual(["1"]);
        expect($$<HTMLElement>(".rd-milestone").map((h) => h.dataset.title)).not.toContain("Alpha");
    });

    it("shows a not-yet-due milestone's ended sprint under its name in the band and keeps its main header above its current sprints (324:G8)", async () => {
        const sprints = [sprint("late", "2026-11-16", "2026-11-19"), sprint("now", "2026-11-16", "2026-11-29")];
        const milestones = [milestone(2, "Beta", "2026-12-31T00:00:00Z")];
        await open(live([{ n: 1, sprints: [at("late")] }, { n: 3, sprints: [at("now")] }], milestones, sprints), true);
        expect($$(".rd-carry__milestone").map((h) => h.textContent)).toEqual(["Beta"]);
        expect(carryRows("late")).toEqual(["1"]);
        const header: Element = $(`.rd-milestone[data-milestone="M_2"]`)!;
        expect(header).not.toBeNull();
        const now: Element = $(`.rd-band[data-sprint="F#now"]`)!;
        expect(header.compareDocumentPosition(now) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(carry()!.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("draws no group for a milestone whose sprints hold no open issue, and puts sprints with no milestone last (324:G9)", async () => {
        await open(live([{ n: 1, sprints: [at("old")] }, { n: 2, sprints: [at("now")] }]), true);
        // Alpha holds "old"; Beta's sprints hold nothing that ended.
        expect($$<HTMLElement>(".rd-carry__group").map((g) => g.dataset.milestone)).toEqual(["M_1"]);
        const gateway = live([{ n: 1, sprints: [at("old")] }, { n: 2, sprints: [at("now")] }], [], SPRINTS);
        await open(gateway, true);
        expect($$(".rd-carry__milestone").map((h) => h.textContent)).toEqual(["No milestone"]);
    });
});

describe("the carry-over band is a drag source, not a drop target (story #325, D8)", () => {
    it("moves a carried issue to a sprint band by drag and writes the move (324:G16, 324:G14)", async () => {
        const gateway = live(ISSUES);
        await open(gateway, true);
        await dragOnto(row(1), $(`.rd-band[data-sprint="F#now"]`)!);
        expect(bandRows("now")).toContain("1");
        expect(carryRows("past")).toEqual([]);
        expect(targets(gateway)).toEqual(["F#now"]);
        expect(carryRows("old")).toEqual(["2"]);
        await dragOnto(row(2), $(".rd-sheet")!);
        expect(targets(gateway)).toEqual(["F#now", null]);
        // The emptied sprint, group and band disappear.
        expect(carry()).toBeNull();
    });

    it("moves a carried issue by keyboard to the first shown sprint band, and never up (324:G16)", async () => {
        const gateway = live(ISSUES);
        await open(gateway, false);
        await press(1, "ArrowUp");
        expect(targets(gateway)).toEqual([]);
        await press(1, "ArrowDown");
        // "edge" ends today, so it is the first sprint band that takes a move.
        expect(targets(gateway)).toEqual(["F#edge"]);
        expect(bandRows("edge")).toContain("1");
        expect(carryRows("past")).toEqual([]);
    });

    it("refuses a drop from outside the band and onto any ended sprint but the row's own (324:G17)", async () => {
        const gateway = live([...ISSUES, { n: 6, sprints: [at("edge")] }, { n: 7, sprints: [at("now")] }]);
        await open(gateway, false);
        // From the side sheet into the band, and from the current sprint into the band.
        expect((await dragOnto(row(4), $(`.rd-carry__sprint[data-sprint="F#past"]`)!)).defaultPrevented).toBe(false);
        expect((await dragOnto(row(7), $(`.rd-carry__sprint[data-sprint="F#past"]`)!)).defaultPrevented).toBe(false);
        // From one carried sprint onto another.
        expect((await dragOnto(row(1), $(`.rd-carry__sprint[data-sprint="F#old"]`)!)).defaultPrevented).toBe(false);
        expect(targets(gateway)).toEqual([]);
        expect(carryRows("past")).toEqual(["1"]);
        expect(carryRows("old")).toEqual(["2"]);
        expect(bandRows("now")).toEqual(["3", "7"]);
    });

    it("still takes a drop into the current sprint and a sprint that has not ended (324:G17)", async () => {
        const gateway = live(ISSUES);
        await open(gateway, false);
        expect((await dragOnto(row(4), $(`.rd-band[data-sprint="F#next"]`)!)).defaultPrevented).toBe(true);
        expect(targets(gateway)).toEqual(["F#next"]);
    });
});
