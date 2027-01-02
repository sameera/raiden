// @vitest-environment jsdom
// Story #273 (epic #264): the Timeline page loads what Grooming loads and shows milestones on a
// sprint axis. The page only reads.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeSync } from "./testing/fakegraph.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import { MESSAGES } from "./livebacklog.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const spr = (n: number, start: string, end: string) => ({ id: `F#s${n}`, field: "F", iteration: `s${n}`, name: `Sprint ${n}`, start, end, origin: "github" });
const mile = (n: number, due: string | null, extra: Record<string, unknown> = {}) => ({
    id: `MI_${n}`, number: n, title: `Milestone ${n}`, due: due === null ? "" : `${due}T08:00:00Z`, description: `About ${n}`, state: "OPEN", origin: "github", ...extra,
});
// Today is 2026-11-20. Sprint 2 is the current sprint.
const SPRINTS = [spr(1, "2026-11-02", "2026-11-15"), spr(2, "2026-11-16", "2026-11-29"), spr(3, "2026-11-30", "2026-12-13"), spr(4, "2026-12-14", "2026-12-27")];

let root: HTMLElement;
let unmount: (() => void) | undefined;
const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const text = (): string => root.textContent ?? "";
const click = (label: string) => act(() => void [...root.querySelectorAll("button")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());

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
    vi.useRealTimers();
});

async function openTimeline(gateway: FakeGitHub, repo: RepoStore = createRepoStore(WIDGETS)): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
            gateway,
            repo,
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
const withSync = (sync: FakeSync) => fakeGitHub({ issues: [], sync: { source: { project: "P", field: "F" }, ...sync } });
const syncCount = (g: FakeGitHub): number => g.backend.filter((r) => r.path === SYNC_PATH).length;

describe("the Timeline load (264:G1, 264:G2, 264:G3)", () => {
    it("sends exactly one Grooming load when it opens, and nothing else (264:G1)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-01")] });
        await openTimeline(g);
        // Grooming ran its own load first, because it is the page the app opens on.
        const before = syncCount(g);
        expect(before).toBeGreaterThanOrEqual(1);
        expect(root.querySelector(".rd-timeline")).not.toBeNull();
        const timelineLoads = g.backend.slice(-1)[0]!;
        expect(timelineLoads).toEqual({ to: "backend", path: SYNC_PATH, method: "POST", body: { owner: "acme", name: "widgets" } });
    });

    it("sends one more load on Try again and none otherwise (264:G1)", async () => {
        let fail = true;
        const g = fakeGitHub({ issues: [], sync: () => (fail ? { ok: false, kind: "rate-limit" } : { ok: true, status: 200, body: { source: null, sprints: [], milestones: [] } }) });
        await openTimeline(g);
        const first = syncCount(g);
        fail = false;
        await click("Try again");
        await flush();
        expect(syncCount(g)).toBe(first + 1);
        await flush();
        expect(syncCount(g)).toBe(first + 1);
        expect(g.backend.every((r) => r.path === SYNC_PATH)).toBe(true);
    });

    it("sends one load when the repository changes and never shows the earlier repository's answer (264:G1, 264:G2)", async () => {
        const repo = createRepoStore(WIDGETS);
        let release: (r: GitHubResult) => void = () => undefined;
        let slow = false;
        const g = fakeGitHub({
            issues: [],
            sync: (req) => {
                const body = req.body as { name: string };
                if (slow && body.name === "widgets") {
                    return new Promise<GitHubResult>((r) => (release = r));
                }
                const title = body.name === "widgets" ? 1 : 2;
                return { ok: true, status: 200, body: { source: null, sprints: SPRINTS, milestones: [mile(title, "2026-12-01")] } };
            },
        });
        await openTimeline(g, repo);
        expect(text()).toContain("Milestone 1");
        // Reload widgets slowly, then switch to gadgets before it answers.
        slow = true;
        await click("Grooming");
        await click("Timeline");
        const before = syncCount(g);
        await act(() => repo.set(GADGETS));
        for (let i = 0; i < 4; i++) {
            await flush();
        }
        expect(text()).toContain("Milestone 2");
        expect(syncCount(g)).toBeGreaterThan(before);
        await act(async () => release({ ok: true, status: 200, body: { source: null, sprints: SPRINTS, milestones: [mile(1, "2026-12-01")] } }));
        await flush();
        expect(text()).toContain("Milestone 2");
        expect(text()).not.toContain("Milestone 1");
    });

    it("shows Grooming's message for each failure cause, with Try again (264:G3)", async () => {
        const causes: [GitHubResult, keyof typeof MESSAGES][] = [
            [{ ok: false, kind: "sign-in-needed" }, "signed-out"],
            [{ ok: false, kind: "permission" }, "cannot-read"],
            [{ ok: false, kind: "permission", reason: "project-unreadable" }, "cannot-read-project"],
            [{ ok: false, kind: "rate-limit" }, "rate-limit"],
            [{ ok: false, kind: "network" }, "backend-unavailable"],
            [{ ok: true, status: 200, body: { nonsense: true } }, "other"],
        ];
        for (const [answer, cause] of causes) {
            const g = fakeGitHub({ issues: [], sync: () => answer });
            await openTimeline(g);
            if (cause === "signed-out") {
                // A signed-out answer drops the person to the sign-in page, as it does for Grooming.
                unmount?.();
                root.replaceChildren();
                continue;
            }
            expect(root.querySelector(".rd-timeline")!.textContent, cause).toContain(MESSAGES[cause]);
            expect([...root.querySelectorAll(".rd-timeline button")].map((b) => b.textContent)).toContain("Try again");
            unmount?.();
            root.replaceChildren();
        }
    });
});

describe("the Timeline only reads (264:G4, 264:G5)", () => {
    it("sends no write and shows no issue (264:G4, 264:G5)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-01")], goals: { "F#s2": "Ship it" } });
        g.requests.length = 0;
        await openTimeline(g);
        expect(g.backend.every((r) => r.path === SYNC_PATH && r.method === "POST")).toBe(true);
        // GitHub's API is read only for the backlog Grooming opened on; the Timeline adds none.
        const seen = g.requests.length;
        await flush();
        expect(g.requests.length).toBe(seen);
        expect(root.querySelector(".rd-timeline [data-issue], .rd-timeline .rd-row")).toBeNull();
    });
});

describe("the axis (264:G13, 264:G14)", () => {
    it("shows one column per sprint with its name and dates, and a line at today (264:G13, 264:G14)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-01")] }));
        const cols = [...root.querySelectorAll(".rd-timeline .rd-tl__tick")];
        expect(cols.map((c) => c.querySelector(".rd-rm-tick__name")!.textContent)).toEqual(["Sprint 1", "Sprint 2", "Sprint 3", "Sprint 4"]);
        expect(cols[1]!.textContent).toContain("Nov 16");
        expect(cols[1]!.classList.contains("rd-tl__tick--current")).toBe(true);
        const line = root.querySelector<HTMLElement>(".rd-tl__today")!;
        // Nov 20 is the fifth of Sprint 2's fourteen days: 4/14 into the second of four columns.
        expect(parseFloat(line.style.left)).toBeCloseTo(((1 + 4 / 14) / 4) * 100, 3);
    });

    it("scrolls the line into view when it opens and on the Today button (264:G14)", async () => {
        const scroll = vi.fn();
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = scroll;
        try {
            await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-01")] }));
            expect(scroll).toHaveBeenCalled();
            expect(scroll.mock.contexts.every((c) => (c as HTMLElement).classList.contains("rd-tl__today"))).toBe(true);
            scroll.mockClear();
            await click("Today");
            expect(scroll).toHaveBeenCalledTimes(1);
            expect((scroll.mock.contexts[0] as HTMLElement).classList.contains("rd-tl__today")).toBe(true);
        } finally {
            Element.prototype.scrollIntoView = original;
        }
    });
});

describe("the milestone lane (264:G8, 264:G16, 264:G18)", () => {
    it("spans a milestone over its sprints' columns with title, description, due date and status (264:G8, 264:G16)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-11-01"), mile(2, "2026-12-05"), mile(3, "2026-12-31")] }));
        const block = (n: number) => root.querySelector<HTMLElement>(`.rd-rm-ms[data-milestone="${n}"]`);
        expect(block(1)).toBeNull();
        expect(block(2)!.style.gridColumn).toBe("1 / 4");
        expect(block(2)!.textContent).toContain("Milestone 2");
        expect(block(2)!.textContent).toContain("About 2");
        expect(block(2)!.textContent).toContain("Dec 5");
        expect(block(2)!.textContent).toContain("In progress");
        expect(block(3)!.style.gridColumn).toBe("4 / 5");
        expect(block(3)!.textContent).toContain("Next");
    });

    it("lists an overdue milestone with no sprint in view below the axis with its status and due date (264:G16, 264:G18)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-11-01"), mile(2, "2026-12-05")] }));
        const item = root.querySelector<HTMLElement>('.rd-rm-chip[data-milestone="1"]')!;
        expect(item.textContent).toContain("Milestone 1");
        expect(item.textContent).toContain("Overdue by 19 days");
        expect(item.textContent).toContain("Nov 1");
        expect(root.querySelectorAll('[data-milestone="1"]')).toHaveLength(1);
    });

    it("hides closed milestones (264:G30)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-05", { state: "CLOSED" }), mile(2, "2026-12-05")] }));
        expect(root.querySelector('[data-milestone="1"]')).toBeNull();
        expect(root.querySelector('[data-milestone="2"]')).not.toBeNull();
    });
});

describe("milestones without a date and the empty state (264:G19, 264:G20)", () => {
    it("lists open milestones without a due date below the axis with a note (264:G19)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-05"), mile(2, null)] }));
        const undated = root.querySelector(".rd-rm-unsched")!;
        expect(undated.textContent).toContain("Milestone 2");
        expect(undated.textContent).toContain("Set a due date in GitHub");
        expect(root.querySelector(".rd-tl__axis")).not.toBeNull();
    });

    it("shows the empty state with Open Grooming when no open milestone has a due date (264:G20)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, null)] }));
        expect(root.querySelector(".rd-tl__axis")).toBeNull();
        expect(root.querySelector(".rd-rm-empty")).not.toBeNull();
        await click("Open Grooming");
        await flush();
        expect(root.querySelector(".rd-timeline")).toBeNull();
        expect(root.querySelector(".rd-nav-item[aria-current='page']")!.getAttribute("aria-label")).toBe("Grooming");
    });

    it("shows the empty state when the repository has no sprints (264:G20)", async () => {
        await openTimeline(withSync({ sprints: [], milestones: [mile(1, "2026-12-05")] }));
        expect(root.querySelector(".rd-tl__axis")).toBeNull();
        expect(text()).toContain("Open Grooming");
    });
});

describe("Grooming and the design system (264:G30, 264:G32)", () => {
    it("still places sprints under open milestones only (264:G30)", async () => {
        const { placeSprints } = await import("./bands.tsx");
        const ms = [mile(1, "2026-12-05", { state: "CLOSED" }), mile(2, "2026-12-20")].map((m) => ({ id: m.id, number: m.number, title: m.title, due: m.due as string, description: "", state: m.state, synced: true }));
        const sprints = SPRINTS.map((s) => ({ ...s, synced: true }));
        const entries = placeSprints(sprints, ms, new Map());
        expect(entries.filter((e) => e.kind === "milestone").map((e) => e.milestone.number)).toEqual([2]);
    });

    it("styles the page with design-system tokens only and requests only through the gateway (264:G32)", () => {
        const css: string = readFileSync(resolve(import.meta.dirname, "app.css"), "utf8");
        const block = css.slice(css.indexOf("The Timeline page (epic")).replace(/\/\*[\s\S]*?\*\//g, "");
        expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(block).not.toMatch(/\brgba?\(/);
        const source: string = readFileSync(resolve(import.meta.dirname, "timeline.tsx"), "utf8");
        expect(source).not.toMatch(/\bfetch\(|XMLHttpRequest/);
    });
});

describe("the sprint lane (264:G15, 264:G21, 264:G22)", () => {
    const objs = (...t: string[]) => t.map((text, i) => ({ id: `o${i}`, text }));
    const lane = (g: FakeGitHub, id: string) => root.querySelector<HTMLElement>(`.rd-timeline .rd-rm-goal[data-sprint="${id}"]`)!;

    it("shows each sprint's name, goal and objectives in rank order (264:G21)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31")], goals: { "F#s2": "Ship checkout" }, objectives: { "F#s2": objs("First", "Second") } });
        await openTimeline(g);
        const b = lane(g, "F#s2");
        expect(root.querySelector('.rd-timeline .rd-tl__tick[data-sprint="F#s2"]')!.textContent).toContain("Sprint 2");
        expect(b.querySelector(".rd-rm-goal__text")!.textContent).toBe("Ship checkout");
        expect([...b.querySelectorAll(".rd-rm-obj")].map((o) => o.textContent)).toEqual(["First", "Second"]);
    });

    it("truncates to three objectives with a goal and four without, then 'N more' (264:G21)", async () => {
        const five = objs("A", "B", "C", "D", "E");
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31")], goals: { "F#s2": "Goal" }, objectives: { "F#s2": five, "F#s3": five } });
        await openTimeline(g);
        expect(lane(g, "F#s2").querySelectorAll(".rd-rm-obj").length).toBe(3);
        expect(lane(g, "F#s2").textContent).toContain("2 more");
        expect(lane(g, "F#s3").querySelectorAll(".rd-rm-obj").length).toBe(4);
        expect(lane(g, "F#s3").textContent).toContain("1 more");
    });

    it("reads 'No objectives set' for a sprint with neither goal nor objectives (264:G21)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31")], goals: { "F#s2": "Goal" } });
        await openTimeline(g);
        expect(lane(g, "F#s1").textContent).toContain("No objectives set");
        expect(lane(g, "F#s2").textContent).not.toContain("No objectives set");
    });

    it("shows goals and objectives as plain text (264:G22)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31", { title: "<b>bold</b>", description: "<i>x</i>" })], goals: { "F#s2": "<img src=x onerror=alert(1)>" }, objectives: { "F#s2": objs("<script>1</script>") } });
        await openTimeline(g);
        expect(lane(g, "F#s2").querySelector("img, script")).toBeNull();
        expect(lane(g, "F#s2").textContent).toContain("<img src=x onerror=alert(1)>");
        expect(lane(g, "F#s2").textContent).toContain("<script>1</script>");
        expect(root.querySelector(".rd-timeline b, .rd-timeline i")).toBeNull();
    });

    it("marks exactly the current sprint's column and block as now (264:G15)", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31")] });
        await openTimeline(g);
        expect([...root.querySelectorAll(".rd-timeline .rd-tl__tick--current, .rd-timeline .rd-rm-goal--current")].map((e) => e.closest("[data-sprint]")?.getAttribute("data-sprint"))).toEqual(["F#s2", "F#s2"]);
        expect(lane(g, "F#s2").classList.contains("rd-rm-goal--current")).toBe(true);
        expect(lane(g, "F#s2").textContent).toContain("Sprint 2 · now");
        expect(lane(g, "F#s1").textContent).not.toContain("now");
    });

    it("marks nothing as now when no sprint includes today (264:G15)", async () => {
        const g = withSync({ sprints: [spr(1, "2026-11-02", "2026-11-10"), spr(2, "2026-11-25", "2026-12-05")], milestones: [mile(1, "2026-12-31")] });
        await openTimeline(g);
        expect(root.querySelector(".rd-timeline .rd-tl__tick--current, .rd-timeline .rd-rm-goal--current")).toBeNull();
    });

    it("shows a 'No milestone' block over sprints that start after the last due date", async () => {
        const g = withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-05")] });
        await openTimeline(g);
        const block = root.querySelector<HTMLElement>(".rd-rm-ms--none")!;
        expect(block.querySelector(".rd-rm-ms__name")!.textContent).toBe("No milestone");
        expect(block.style.gridColumn).toBe("4 / 5");
    });

    it("shows no 'No milestone' block when a milestone takes every sprint", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-31")] }));
        expect(root.querySelector(".rd-rm-ms--none")).toBeNull();
    });
});

describe("cards, keyboard and links (264:G22, 264:G24, 264:G25, 264:G26)", () => {
    const objs = (...t: string[]) => t.map((text, i) => ({ id: `o${i}`, text }));
    const WORLD = () =>
        withSync({
            sprints: SPRINTS,
            milestones: [mile(2, "2026-12-05"), mile(3, "2026-12-31")],
            goals: { "F#s2": "Ship <b>checkout</b>" },
            objectives: { "F#s2": objs("A", "B", "C", "D", "E"), "F#s3": objs("Third first", "Third second") },
        });
    const sprintBlockEl = (n: number) => root.querySelector<HTMLElement>(`.rd-timeline .rd-rm-goal[data-sprint="F#s${n}"]`)!;
    const milestoneEl = (n: number) => root.querySelector<HTMLElement>(`.rd-timeline .rd-rm-ms[data-milestone="${n}"]`)!;
    const card = () => root.querySelector<HTMLElement>(".rd-rm-card");
    const fire = (el: Element, type: string, init: object = {}) => act(() => void el.dispatchEvent(new MouseEvent(type, { bubbles: false, ...init })));
    const focus = (el: HTMLElement) => act(() => void el.focus());

    it("opens a sprint card on hover with every objective and its milestone, and closes when the pointer leaves (264:G24)", async () => {
        await openTimeline(WORLD());
        await fire(sprintBlockEl(2), "mouseenter");
        const c = card()!;
        expect(c.textContent).toContain("Sprint 2");
        expect(c.textContent).toContain("Nov 16");
        for (const o of ["A", "B", "C", "D", "E"]) {
            expect(c.textContent).toContain(o);
        }
        expect(c.textContent).toContain("Milestone 2");
        expect(c.textContent).toContain("Dec 5");
        expect(sprintBlockEl(2).getAttribute("aria-describedby")).toBe(c.id);
        await fire(sprintBlockEl(2), "mouseleave", { relatedTarget: document.body });
        expect(card()).toBeNull();
    });

    it("reads 'No milestone' on the card of a sprint under none (264:G24)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(2, "2026-12-05")] }));
        await fire(sprintBlockEl(4), "mouseenter");
        expect(card()!.textContent).toContain("no milestone");
    });

    it("opens a milestone card on focus with description, due date, status, sprint count and each sprint's goal or first objective (264:G24)", async () => {
        await openTimeline(WORLD());
        await focus(milestoneEl(2));
        const t = card()!.textContent!;
        expect(t).toContain("About 2");
        expect(t).toContain("Dec 5");
        expect(t).toContain("In progress");
        expect(t).toContain("3 sprints");
        expect(t).toContain("Sprint 2");
        expect(t).toContain("Ship <b>checkout</b>");
        expect(t).toContain("Third first");
    });

    it("shows goals, objectives and descriptions on a card as plain text (264:G22)", async () => {
        await openTimeline(WORLD());
        await fire(sprintBlockEl(2), "mouseenter");
        expect(card()!.querySelector("b")).toBeNull();
        expect(card()!.textContent).toContain("Ship <b>checkout</b>");
    });

    it("never takes focus and stays open while the pointer moves from the block onto the card (264:G24)", async () => {
        await openTimeline(WORLD());
        await fire(sprintBlockEl(2), "mouseenter");
        expect(card()!.matches("[tabindex]")).toBe(false);
        expect(card()!.querySelector("a, button, input, [tabindex]")).toBeNull();
        await fire(sprintBlockEl(2), "mouseleave", { relatedTarget: card() });
        expect(card()).not.toBeNull();
        await fire(card()!, "mouseleave", { relatedTarget: document.body });
        expect(card()).toBeNull();
    });

    it("closes on Escape, when focus leaves the block, and when the axis scrolls (264:G24)", async () => {
        await openTimeline(WORLD());
        await focus(sprintBlockEl(2));
        expect(card()).not.toBeNull();
        await act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
        expect(card()).toBeNull();
        await focus(sprintBlockEl(2));
        await act(() => void sprintBlockEl(2).blur());
        expect(card()).toBeNull();
        await focus(sprintBlockEl(3));
        await act(() => void root.querySelector(".rd-rm-tl")!.dispatchEvent(new Event("scroll")));
        expect(card()).toBeNull();
    });

    it("links a milestone block to its GitHub page in a new tab, as Grooming's links do (264:G26)", async () => {
        await openTimeline(WORLD());
        const a = milestoneEl(2).closest("a") ?? milestoneEl(2);
        expect(a.getAttribute("href")).toBe("https://github.com/acme/widgets/milestone/2");
        expect(a.getAttribute("target")).toBe("_blank");
        expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    });

    it("keeps a milestone block's click inside Raiden, as Grooming's ExternalLink does (264:G26)", async () => {
        await openTimeline(WORLD());
        const a = milestoneEl(2).closest("a")!;
        const seen = vi.fn();
        root.addEventListener("click", seen);
        await act(() => void a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
        root.removeEventListener("click", seen);
        expect(seen).not.toHaveBeenCalled();
    });

    it("stays open while the pointer moves from the block onto the card when the app is mounted in a shadow root (264:G24)", async () => {
        const host = document.createElement("div");
        document.body.appendChild(host);
        const inner = document.createElement("div");
        host.attachShadow({ mode: "open" }).appendChild(inner);
        const outer = root;
        root = inner;
        try {
            await openTimeline(WORLD());
            await fire(sprintBlockEl(2), "mouseenter");
            expect(card()).not.toBeNull();
            await fire(sprintBlockEl(2), "mouseleave", { relatedTarget: card() });
            expect(card()).not.toBeNull();
            await fire(card()!, "mouseleave", { relatedTarget: document.body });
            expect(card()).toBeNull();
        } finally {
            unmount?.();
            unmount = undefined;
            root = outer;
            host.remove();
        }
    });

    it("puts every milestone block and every shown sprint block in Tab order, each milestone before its sprints (264:G25)", async () => {
        await openTimeline(WORLD());
        const stops = [...root.querySelectorAll<HTMLElement>(".rd-timeline .rd-rm-tl [data-stop]")];
        expect(stops.every((e) => e.matches("a[href], [tabindex='0']"))).toBe(true);
        expect(stops.map((e) => e.getAttribute("data-stop"))).toEqual(["m:MI_2", "s:F#s1", "s:F#s2", "s:F#s3", "m:MI_3", "s:F#s4"]);
    });

    it("does not make the 'No milestone' block a Tab stop (264:G25)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(2, "2026-12-05")] }));
        expect(root.querySelector(".rd-rm-ms--none")!.matches("[tabindex], a, [data-stop]")).toBe(false);
        expect([...root.querySelectorAll("[data-stop]")].map((e) => e.getAttribute("data-stop"))).toEqual(["m:MI_2", "s:F#s1", "s:F#s2", "s:F#s3", "s:F#s4"]);
    });
});

describe("the delivered milestones switch (264:G11, 264:G12, 264:G17)", () => {
    const sync = () => withSync({ sprints: SPRINTS, milestones: [mile(5, "2026-11-10", { state: "CLOSED", closed: "2026-11-09T12:00:00Z" }), mile(6, "2026-12-20")] });
    const sprintBlocks = (): string[] => [...root.querySelectorAll(".rd-rm-goal")].map((e) => e.getAttribute("data-sprint")!);
    const milestoneTitles = (): string[] => [...root.querySelectorAll(".rd-rm-ms[data-milestone] .rd-rm-ms__name")].map((e) => e.textContent!);
    const switchEl = (): HTMLInputElement => [...root.querySelectorAll<HTMLInputElement>("input.rd-switch__input")].find((i) => i.parentElement!.textContent!.includes("Show delivered milestones"))!;

    it("hides closed milestones and the sprint blocks under them while the switch is off, and keeps every column (264:G11)", async () => {
        await openTimeline(sync());
        expect(switchEl().checked).toBe(false);
        expect(milestoneTitles()).toEqual(["Milestone 6"]);
        expect(sprintBlocks()).toEqual(["F#s2", "F#s3", "F#s4"]);
        expect(root.querySelectorAll(".rd-tl__tick")).toHaveLength(4);
    });

    it("shows a closed milestone as Delivered with its close date and the days before its due date when on (264:G17)", async () => {
        await openTimeline(sync());
        await act(() => void switchEl().click());
        await flush();
        expect(milestoneTitles()).toEqual(["Milestone 5", "Milestone 6"]);
        expect(sprintBlocks()).toEqual(["F#s1", "F#s2", "F#s3", "F#s4"]);
        const delivered = root.querySelector("[data-milestone='5']")!;
        expect(delivered.textContent).toContain("Delivered Nov 9 · due Nov 10");
        await act(() => void (delivered as HTMLElement).focus());
        expect(root.querySelector(".rd-rm-card")!.textContent).toContain("Delivered Nov 9, 1 day before its due date");
        expect(root.querySelectorAll(".rd-tl__tick")).toHaveLength(4);
    });

    it("moves no sprint when the switch changes (264:G11)", async () => {
        await openTimeline(sync());
        const span = (n: number): string => (root.querySelector(`[data-milestone='${n}']`) as HTMLElement).style.gridColumn;
        const before = span(6);
        await act(() => void switchEl().click());
        await flush();
        expect(span(6)).toBe(before);
        expect(span(5)).toBe("1 / 2");
        await act(() => void switchEl().click());
        await flush();
        expect(span(6)).toBe(before);
    });

    it("is off each time the Timeline opens and stores nothing (264:G12)", async () => {
        const g = sync();
        await openTimeline(g);
        await act(() => void switchEl().click());
        await flush();
        expect(switchEl().checked).toBe(true);
        await click("Grooming");
        await flush();
        await click("Timeline");
        for (let i = 0; i < 6; i++) {
            await flush();
        }
        expect(switchEl().checked).toBe(false);
        expect(milestoneTitles()).toEqual(["Milestone 6"]);
        expect(g.backend.filter((r) => r.path !== SYNC_PATH && r.method !== "GET")).toEqual([]);
    });

    it("does not let a closed milestone keep the empty state away (264:G20)", async () => {
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(5, "2026-11-10", { state: "CLOSED", closed: "2026-11-09T12:00:00Z" })] }));
        expect(root.querySelector(".rd-tl__axis")).toBeNull();
        expect(text()).toContain("Open Grooming");
    });
});

describe("the narrow-window list (story #277, 264:G22, 264:G27, 264:G28, 264:G29)", () => {
    const objs = (...t: string[]) => t.map((text, i) => ({ id: `o${i}`, text }));
    const setWidth = (w: number): void => void Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
    const resize = (w: number) =>
        act(() => {
            setWidth(w);
            window.dispatchEvent(new Event("resize"));
        });
    afterEach(() => setWidth(1024));
    const SYNC = {
        sprints: SPRINTS,
        milestones: [mile(1, "2026-11-10", { description: "Past due" }), mile(2, "2026-12-13", { description: "Second" }), mile(3, null, { title: "Someday" })],
        goals: { "F#s2": "Ship <b>it</b>" },
        objectives: { "F#s2": objs("One", "Two", "Three", "Four", "Five") },
    };

    it("lists open milestones without a due date with the note beside the empty state in a narrow window too (264:G19, 264:G20)", async () => {
        setWidth(700);
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(3, null, { title: "Someday" })] }));
        expect(root.querySelector(".rd-rm-empty")).not.toBeNull();
        const undated = root.querySelector(".rd-rm-unsched")!;
        expect(undated.textContent).toContain("Someday");
        expect(undated.textContent).toContain("Set a due date in GitHub");
    });

    it("shows a list in place of the axis below 760 pixels, and the axis from 760 up (264:G27)", async () => {
        setWidth(759);
        await openTimeline(withSync(SYNC));
        expect(root.querySelector(".rd-rm-list")).not.toBeNull();
        expect(root.querySelector(".rd-tl__axis")).toBeNull();
        unmount?.();
        root.replaceChildren();
        setWidth(1024);
        await openTimeline(withSync(SYNC));
        expect(root.querySelector(".rd-rm-list")).toBeNull();
        expect(root.querySelector(".rd-tl__axis")).not.toBeNull();
    });

    it("swaps the axis and the list as the window crosses 760 pixels, with no reload and no new load (264:G27)", async () => {
        const g = withSync(SYNC);
        await openTimeline(g);
        const loads = syncCount(g);
        await resize(700);
        expect(root.querySelector(".rd-rm-list")).not.toBeNull();
        expect(root.querySelector(".rd-tl__axis")).toBeNull();
        await resize(760);
        expect(root.querySelector(".rd-rm-list")).toBeNull();
        expect(root.querySelector(".rd-tl__axis")).not.toBeNull();
        await resize(500);
        await flush();
        expect(syncCount(g)).toBe(loads);
    });

    it("lists the open dated milestones in due order with title, status, description, due date and sprints, then No milestone, then the undated (264:G28)", async () => {
        setWidth(600);
        await openTimeline(withSync(SYNC));
        const items = [...root.querySelectorAll<HTMLElement>(".rd-rm-list > [data-milestone], .rd-rm-list > [data-group]")];
        expect(items.map((e) => e.getAttribute("data-milestone") ?? e.getAttribute("data-group"))).toEqual(["1", "2", "none", "undated"]);
        const first = items[0]!.textContent!;
        expect(first).toContain("Milestone 1");
        expect(first).toContain("10 days overdue");
        expect(first).toContain("Past due");
        expect(first).toContain("Due");
        expect(first).toContain("Sprint 1");
        expect(items[1]!.textContent).toContain("Sprint 2");
        expect(items[1]!.textContent).toContain("Sprint 3");
        expect(items[2]!.textContent).toContain("No milestone");
        expect(items[2]!.textContent).toContain("Sprint 4");
        expect(items[3]!.textContent).toContain("Someday");
        expect(items[3]!.textContent).toContain("Set a due date in GitHub");
    });

    it("shows each sprint's goal and every objective in rank order, or No objectives set, as plain text (264:G29, 264:G22)", async () => {
        setWidth(600);
        await openTimeline(withSync(SYNC));
        const s2 = root.querySelector<HTMLElement>('.rd-rm-list [data-sprint="F#s2"]')!;
        expect(s2.textContent).toContain("Ship <b>it</b>");
        expect(s2.querySelector("b")).toBeNull();
        expect([...s2.querySelectorAll("li")].map((l) => l.textContent)).toEqual(["One", "Two", "Three", "Four", "Five"]);
        expect(root.querySelector('.rd-rm-list [data-sprint="F#s1"]')!.textContent).toContain("No objectives set");
    });

    it("highlights the current sprint and marks an overdue milestone (264:G28)", async () => {
        setWidth(600);
        await openTimeline(withSync(SYNC));
        expect([...root.querySelectorAll(".rd-rm-list .is-current")].map((e) => e.getAttribute("data-sprint"))).toEqual(["F#s2"]);
        expect(root.querySelector('.rd-rm-list [data-milestone="1"]')!.classList.contains("rd-rm-ms--late")).toBe(true);
        expect(root.querySelector('.rd-rm-list [data-milestone="2"]')!.classList.contains("rd-rm-ms--late")).toBe(false);
    });

    it("keeps an open dated milestone with no sprint in range in the list, and shows the empty state as the axis does (264:G28)", async () => {
        setWidth(600);
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(9, "2025-01-01")] }));
        expect(root.querySelector('.rd-rm-list [data-milestone="9"]')).not.toBeNull();
        unmount?.();
        root.replaceChildren();
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(3, null)] }));
        expect(text()).toContain("Open Grooming");
    });

    it("hides closed milestones in the list (264:G28)", async () => {
        setWidth(600);
        await openTimeline(withSync({ sprints: SPRINTS, milestones: [mile(1, "2026-12-13"), mile(2, "2026-11-10", { state: "CLOSED", closed: "2026-11-09T08:00:00Z" })] }));
        expect(root.querySelector('.rd-rm-list [data-milestone="2"]')).toBeNull();
        expect(root.querySelector(".rd-rm-list")!.textContent).not.toContain("Delivered");
    });
});
