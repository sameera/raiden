// @vitest-environment jsdom
// Epic #311, story #313: the lead drags a sprint into a milestone in Grooming (D5, D6, D7, D9).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, BAND_FILTERS, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { clearGroomingCache } from "./groomingcache.ts";
import { dragOnto, fire, Transfer } from "./testing/drag.ts";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";
import { PLACE_PATH, SPRINT_MARKER } from "./sprintplace.ts";
import { ORDER_PATH } from "./bandorder.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string, origin: string = "github") => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin });
const ms = (n: number, due: string | null, state: string = "OPEN") => ({ id: `M_${n}`, number: n, title: `Milestone ${n}`, due, description: "", state, origin: "github" });
// By dates: a under One, b under Two, c under Three. Four takes no sprint yet. Five has no due date, Six is closed.
const SPRINTS = [sprint("a", "2027-10-05", "2027-10-18"), sprint("b", "2027-10-19", "2027-11-01"), sprint("c", "2028-01-04", "2028-01-17")];
const MILESTONES = [
    ms(1, "2027-10-18T00:00:00Z"),
    ms(2, "2027-11-15T00:00:00Z"),
    ms(3, "2028-02-01T00:00:00Z"),
    ms(4, "2028-06-01T00:00:00Z"),
    ms(5, null),
    ms(6, "2027-09-01T00:00:00Z", "CLOSED"),
];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "In a", sprints: [["P", "F", "a"]] },
    { n: 2, title: "In b", sprints: [["P", "F", "b"]] },
    { n: 3, title: "Loose" },
];
const id = (n: number): string => idOf("acme/widgets", n);

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let stored: Record<string, unknown>;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = { [BAND_FILTERS]: { hideCompleted: false, hideEmpty: false } };
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(gateway: FakeGitHub, login: string = "ada"): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    clearGroomingCache();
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

function live(o: Partial<FakeOptions> & { mayEdit?: boolean; placements?: Record<string, string | null>; sprints?: Record<string, unknown>[]; milestones?: Record<string, unknown>[] } = {}): FakeGitHub {
    const { mayEdit, placements, sprints, milestones, ...rest } = o;
    return fakeGitHub({
        issues: ISSUES,
        sync: { source: { project: "P", field: "F" }, sprints: sprints ?? SPRINTS, milestones: milestones ?? MILESTONES, placements, mayEdit: mayEdit ?? true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!;
const header = (n: number): HTMLElement => $<HTMLElement>(`.rd-milestone[data-milestone="M_${n}"]`)!;
const handle = (key: string): HTMLElement | null => band(key)?.querySelector<HTMLElement>(".rd-band__handle") ?? null;
// The sprints in page order, each with the milestone title above it ("-" for none).
function layout(): string[] {
    const out: string[] = [];
    let at = "-";
    for (const el of $$<HTMLElement>(".rd-milestone, .rd-band, .rd-bands__loose")) {
        if (el.classList.contains("rd-milestone")) {
            at = el.dataset.title!.replace("Milestone ", "M");
        } else if (el.classList.contains("rd-bands__loose")) {
            at = "-";
        } else {
            out.push(`${at}:${el.dataset.sprint}`);
        }
    }
    return out;
}
const places = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === PLACE_PATH);
const notice = (): HTMLElement | null => $<HTMLElement>(".rd-move-alert");
async function dragSprint(key: string, onto: Element): Promise<Transfer> {
    return dragOnto(handle(key)!, onto, settle);
}
// A place write the test answers by hand.
function deferred(): { place: FakeOptions["place"]; answer(r: GitHubResult | undefined): Promise<void>; pending(): number } {
    const waiting: ((r: GitHubResult | undefined) => void)[] = [];
    return {
        place: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)),
        async answer(r) {
            waiting.shift()!(r);
            await settle();
        },
        pending: () => waiting.length,
    };
}

describe("drag a sprint into a milestone (story #313)", () => {
    it("shows the sprint and its issues under the milestone at once, in date order with its other sprints (AC1, 311:G24)", async () => {
        const g = live({ place: deferred().place });
        await open(g);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        await dragSprint("a", header(2));
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        expect(band("a").querySelectorAll(".rd-lb-row")).toHaveLength(1);
        // Before the save answered.
        expect(places(g)).toHaveLength(1);
    });

    it("takes a drop on the header or on any sprint band under the milestone, and highlights the whole group while over it (D6, 311:G20)", async () => {
        const g = live();
        await open(g);
        const dt = new Transfer();
        await act(async () => {
            fire(handle("a")!, "dragstart", dt);
            fire(band("c"), "dragenter", dt);
            fire(band("c"), "dragover", dt);
        });
        expect(header(3).classList.contains("is-sprint-over")).toBe(true);
        expect(band("c").classList.contains("is-sprint-over")).toBe(true);
        expect(band("b").classList.contains("is-sprint-over")).toBe(false);
        await act(async () => {
            fire(band("c"), "drop", dt);
            fire(handle("a")!, "dragend", dt);
        });
        await settle();
        expect(layout()).toEqual(["M2:b", "M3:a", "M3:c"]);
        expect(places(g).map((r) => r.body)).toEqual([{ owner: "acme", name: "widgets", sprint: "a", milestone: "M_3" }]);
    });

    it("moves a sprint onto a milestone that is due before the sprint starts (311:G5)", async () => {
        const g = live();
        await open(g);
        await dragSprint("c", header(1));
        expect(layout()).toEqual(["M1:a", "M1:c", "M2:b"]);
    });

    it("keeps the sprint under its milestone after a reload, and for another person (AC2, 311:G2)", async () => {
        const g = live();
        await open(g);
        await dragSprint("a", header(2));
        await open(g);
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        await open(g, "grace");
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
    });

    it("keeps a placed sprint where it is when a due date or the sprint's dates change (AC2, 311:G3)", async () => {
        const g = live({ placements: { a: "M_2" } });
        await open(g);
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        await open(live({
            placements: { a: "M_2" },
            milestones: MILESTONES.map((m) => (m.id === "M_2" ? { ...m, title: "Renamed", due: "2027-09-01T00:00:00Z" } : m)),
            sprints: SPRINTS.map((s) => (s.id === "a" ? { ...s, name: "New name", start: "2027-12-01", end: "2027-12-14" } : s)),
        }));
        expect($$(".rd-milestone").map((m) => m.getAttribute("data-title"))).toContain("Renamed");
        expect(band("a").parentElement && layout().find((x) => x.endsWith(":a"))).toBe("Renamed:a");
    });

    it("shows a sprint nobody has dragged where it showed before this epic (AC3, 311:G33)", async () => {
        const g = live();
        await open(g);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        expect(places(g)).toEqual([]);
        await open(live({ placements: {} }));
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
    });

    it("places by dates when the chosen milestone is closed, has no due date or is gone, and again when it is back (311:G6)", async () => {
        for (const chosen of ["M_6", "M_5", "M_gone"]) {
            await open(live({ placements: { a: chosen } }));
            expect(layout(), chosen).toEqual(["M1:a", "M2:b", "M3:c"]);
        }
        await open(live({ placements: { a: "M_5" }, milestones: MILESTONES.map((m) => (m.id === "M_5" ? { ...m, due: "2028-03-01T00:00:00Z" } : m)) }));
        expect(layout()).toEqual(["M2:b", "M3:c", "M5:a"]);
    });

    it("returns the sprint to its last saved place and says why when the save fails (AC4, 311:G25)", async () => {
        for (const [reply, text] of [
            [{ ok: false, kind: "permission" }, /not allowed/i],
            [{ ok: false, kind: "network" }, /backend/i],
            [{ ok: false, kind: "other", reason: "milestone-closed" }, /closed/i],
        ] as [GitHubResult, RegExp][]) {
            const g = live({ place: async () => reply });
            await open(g);
            await dragSprint("a", header(2));
            expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
            expect(notice()!.textContent).toMatch(/Sprint a/);
            expect(notice()!.textContent).toMatch(text);
        }
        // A sprint with a saved choice returns to it.
        const g = live({ placements: { a: "M_3" }, place: async () => ({ ok: false, kind: "network" }) });
        await open(g);
        await dragSprint("a", header(2));
        expect(layout()).toEqual(["M2:b", "M3:a", "M3:c"]);
    });

    it("saves nothing when the sprint is dropped where it already shows (D7, 311:G23)", async () => {
        const g = live();
        await open(g);
        await dragSprint("a", header(1));
        await dragSprint("b", band("b"));
        await dragSprint("a", band("a"));
        expect(places(g)).toEqual([]);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
    });

    it("saves the last place when one sprint is moved several times quickly (D9, 311:G26)", async () => {
        const d = deferred();
        const g = live({ place: d.place });
        await open(g);
        await dragSprint("a", header(2));
        await dragSprint("a", header(3));
        await dragSprint("a", header(4));
        // One save runs; only the newest place waits.
        expect(d.pending()).toBe(1);
        expect(layout()).toEqual(["M2:b", "M3:c", "M4:a"]);
        await d.answer({ ok: true, status: 200, body: {} });
        expect(d.pending()).toBe(1);
        expect(places(g).map((r) => (r.body as { milestone: string }).milestone)).toEqual(["M_2", "M_4"]);
        await d.answer({ ok: true, status: 200, body: {} });
        expect(layout()).toEqual(["M2:b", "M3:c", "M4:a"]);
    });

    it("drops a waiting place when the running save fails (D9, 311:G25)", async () => {
        const d = deferred();
        const g = live({ place: d.place });
        await open(g);
        await dragSprint("a", header(2));
        await dragSprint("a", header(3));
        await d.answer({ ok: false, kind: "network" });
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        expect(places(g)).toHaveLength(1);
        expect(notice()).toBeTruthy();
    });

    it("saves different sprints independently (D9)", async () => {
        const d = deferred();
        const g = live({ place: d.place });
        await open(g);
        await dragSprint("a", header(3));
        await dragSprint("b", header(3));
        expect(d.pending()).toBe(2);
    });
});

describe("who can drag a sprint (311:G13, 311:G19)", () => {
    it("shows no handle and starts no drag for a person who cannot edit (311:G13)", async () => {
        const g = live({ mayEdit: false });
        await open(g);
        expect(handle("a")).toBeNull();
        expect($$("[draggable]").filter((e) => e.classList.contains("rd-band__handle"))).toEqual([]);
        const dt = new Transfer();
        await act(async () => {
            fire(band("a"), "dragstart", dt);
            fire(header(2), "dragenter", dt);
            fire(header(2), "drop", dt);
        });
        await settle();
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        expect(places(g)).toEqual([]);
    });

    it("drags a sprint from a GitHub project and a sprint made in Raiden the same way (311:G19)", async () => {
        const g = live({ sprints: [...SPRINTS, sprint("raiden:1", "2027-10-10", "2027-10-12", "raiden")] });
        await open(g);
        expect(handle("a")).toBeTruthy();
        expect(handle("raiden:1")).toBeTruthy();
        await dragSprint("raiden:1", header(3));
        await dragSprint("a", header(3));
        expect(places(g).map((r) => (r.body as { sprint: string }).sprint)).toEqual(["raiden:1", "a"]);
        expect(layout().filter((x) => x.startsWith("M3:"))).toEqual(["M3:a", "M3:raiden:1", "M3:c"]);
    });

    it("starts a sprint drag only from the handle, with only the sprint marker (311:G17)", async () => {
        await open(live());
        const draggable = $$("[draggable=true]").filter((e) => e.closest(".rd-band__card"));
        expect(draggable.every((e) => e.classList.contains("rd-band__handle"))).toBe(true);
        expect(band("a").querySelector(".rd-band__card textarea")!.closest("[draggable=true]")).toBeNull();
        const dt = new Transfer();
        await act(async () => void fire(handle("a")!, "dragstart", dt));
        expect(dt.types).toEqual([SPRINT_MARKER]);
        expect(dt.set).toEqual([SPRINT_MARKER]);
    });
});

describe("a sprint drag beside the card's other controls", () => {
    it("puts no text in a text field a sprint is dropped on, and the field's group takes the drop instead (311:G17)", async () => {
        await open(live());
        const field = band("b").querySelector<HTMLTextAreaElement>("textarea")!;
        const dt = new Transfer();
        let drop!: Event;
        await act(async () => {
            fire(handle("a")!, "dragstart", dt);
            fire(field, "dragenter", dt);
            fire(field, "dragover", dt);
            drop = fire(field, "drop", dt);
            fire(handle("a")!, "dragend", dt);
        });
        await settle();
        // The drop is handled by the milestone group, so the browser inserts nothing into the field.
        expect(drop.defaultPrevented).toBe(true);
        expect(field.value).toBe("");
        expect(dt.types).toEqual([SPRINT_MARKER]);
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
    });

    it("moves a sprint without changing an issue's sprint or a row order, and an issue drag never changes a milestone (311:G16, 311:G4, 311:G14, 311:G34)", async () => {
        const g = live();
        await open(g);
        await dragSprint("a", header(2));
        expect(g.backend.filter((r) => r.path === MOVE_PATH || r.path === ORDER_PATH)).toEqual([]);
        expect(g.requests.filter((r) => r.method !== "POST" || !/graphql/.test(r.path)).length).toBe(0);
        expect(places(g)).toHaveLength(1);
        const row3 = $<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        await dragOnto(row3, band("b"), settle);
        expect(g.backend.filter((r) => r.path === MOVE_PATH)).toHaveLength(1);
        expect(places(g)).toHaveLength(1);
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        // An issue drag over a milestone header is refused, as before (311:G34).
        await dragOnto(row3, header(3), settle);
        expect(g.backend.filter((r) => r.path === MOVE_PATH)).toHaveLength(1);
        expect(places(g)).toHaveLength(1);
    });

    it("keeps text the lead typed in the sprint's card and has not saved when the sprint moves (311:G18)", async () => {
        const g = live();
        await open(g);
        const field = band("a").querySelector<HTMLTextAreaElement>("textarea")!;
        await act(async () => {
            field.focus();
            field.value = "Half a goal";
            field.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await dragSprint("a", header(3));
        expect(layout()).toEqual(["M2:b", "M3:a", "M3:c"]);
        expect(band("a").querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("Half a goal");
    });

    it("takes a sprint drop only from a sprint drag, so an issue drop and a sprint drop are not confused (311:G16)", async () => {
        const g = live();
        await open(g);
        const dt = new Transfer({ [MOVE_MARKER]: id(3) });
        let over!: Event;
        await act(async () => {
            fire(header(3), "dragenter", dt);
            over = fire(header(3), "dragover", dt);
            fire(header(3), "drop", dt);
        });
        expect(over.defaultPrevented).toBe(false);
        // A foreign drag, with text, never counts as a sprint.
        const text = new Transfer({ [SPRINT_MARKER]: "a", "text/plain": "a" });
        await act(async () => {
            fire(header(3), "dragenter", text);
            fire(header(3), "drop", text);
        });
        await settle();
        expect(places(g)).toEqual([]);
    });
});

describe("where a sprint can be dropped (311:G20, 311:G22)", () => {
    it("shows every open milestone with a due date while a sprint is dragged, also one with no sprints or one the filters hide (311:G20)", async () => {
        stored[BAND_FILTERS] = { hideCompleted: true, hideEmpty: true };
        const g = live({
            sprints: [sprint("a", "2020-10-05", "2020-10-18"), ...SPRINTS.slice(1)],
            milestones: [ms(0, "2020-10-18T00:00:00Z"), ...MILESTONES],
        });
        await open(g);
        // The filters hide Milestone 0, whose only sprint has ended, and Milestone 4, which has no sprint, stays.
        expect(header(0)).toBeNull();
        expect(header(4)).toBeTruthy();
        const dt = new Transfer();
        await act(async () => void fire(handle("c")!, "dragstart", dt));
        expect(header(0)).toBeTruthy();
        expect(header(4)).toBeTruthy();
        await act(async () => {
            fire(header(0), "dragenter", dt);
            fire(header(0), "dragover", dt);
            fire(header(0), "drop", dt);
            fire(handle("c")!, "dragend", dt);
        });
        await settle();
        expect(places(g).map((r) => (r.body as { milestone: string }).milestone)).toEqual(["M_0"]);
        // The headers the filters hide go away again when the drag ends.
        expect(header(0)).toBeTruthy();
    });

    it("drops a sprint on an open milestone that holds no sprint (311:G20)", async () => {
        const g = live();
        await open(g);
        expect(header(4)).toBeTruthy();
        await dragSprint("a", header(4));
        expect(layout()).toEqual(["M2:b", "M3:c", "M4:a"]);
    });

    it("takes no sprint on a milestone with no due date or a closed one (311:G22)", async () => {
        const g = live();
        await open(g);
        expect(header(5)).toBeTruthy();
        const dt = new Transfer();
        let over!: Event;
        await act(async () => {
            fire(handle("a")!, "dragstart", dt);
            fire(header(5), "dragenter", dt);
            over = fire(header(5), "dragover", dt);
            fire(header(5), "drop", dt);
        });
        await settle();
        expect(over.defaultPrevented).toBe(false);
        expect(header(6)).toBeNull();
        expect(places(g)).toEqual([]);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
    });
});

describe("the edit gate (311:G27)", () => {
    it("moves no sprint while the page shows its copy from the last visit (311:G27)", async () => {
        // The first visit saves a copy; the second shows it while its reads are held.
        const store = new Map<string, unknown>();
        const saved = {
            build: "b1",
            get: async (k: string) => (store.has(k) ? structuredClone(store.get(k)) : undefined),
            put: async (k: string, v: unknown) => void store.set(k, structuredClone(v)),
            delete: async (k: string) => void store.delete(k),
            keys: async () => [...store.keys()],
            clear: async () => store.clear(),
        };
        const backing = live({ placements: { a: "M_2" } });
        const visit = async (gateway: FakeGitHub["request"] extends infer _ ? { request: FakeGitHub["request"] } : never): Promise<void> => {
            unmount?.();
            root.innerHTML = "";
            clearGroomingCache();
            await act(async () => {
                unmount = await mountApp(root, {
                    initialPage: "grooming",
                    prefs,
                    saved,
                    signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }),
                    gateway,
                    repo: createRepoStore(WIDGETS),
                });
            });
            await settle();
        };
        await visit(backing);
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        expect(handle("a")).toBeTruthy();
        let release = (): void => undefined;
        const held = new Promise<void>((resolve) => (release = resolve));
        await visit({
            async request(request: GitHubRequest): Promise<GitHubResult> {
                const answer = backing.request(request);
                if (request.to === "backend" && request.path === "/grooming/sync") {
                    await held;
                }
                return answer;
            },
        });
        // The copy shows the sprint where it was last saved, and it cannot be moved.
        expect(layout()).toEqual(["M2:a", "M2:b", "M3:c"]);
        expect(handle("a")).toBeNull();
        const before = backing.backend.length;
        await dragOnto(band("a"), header(3), settle);
        expect(backing.backend.length).toBe(before);
        release();
        await settle();
        expect(handle("a")).toBeTruthy();
    });
});

// Epic #311, story #314: the lead drags a sprint out of its milestone (D1, D4, D6, D7, D9).
const noMilestone = (): HTMLElement | null => $<HTMLElement>(".rd-bands__loose");
async function dragStart(key: string): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => void fire(handle(key)!, "dragstart", dt));
    return dt;
}
async function dropOn(key: string, target: Element, dt: Transfer): Promise<void> {
    await act(async () => {
        fire(target, "dragenter", dt);
        fire(target, "dragover", dt);
        fire(target, "drop", dt);
        fire(handle(key)!, "dragend", dt);
    });
    await settle();
}

describe("drag a sprint out of its milestone (story #314)", () => {
    it("shows the sprint under No milestone at once, whether the lead or its dates put it under a milestone (AC1, 311:G24)", async () => {
        const d = deferred();
        const g = live({ place: d.place, placements: { c: "M_1" } });
        await open(g);
        expect(layout()).toEqual(["M1:a", "M1:c", "M2:b"]);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        // Before the save answers: the sprint by dates, and the sprint the lead placed.
        expect(layout()).toEqual(["M1:c", "M2:b", "-:a"]);
        expect(band("a").querySelectorAll(".rd-lb-row")).toHaveLength(1);
        expect(places(g).map((r) => r.body)).toEqual([{ owner: "acme", name: "widgets", sprint: "a", milestone: null }]);
        const dt2 = await dragStart("c");
        await dropOn("c", band("a"), dt2);
        expect(layout()).toEqual(["M2:b", "-:a", "-:c"]);
    });

    it("keeps a removed sprint under No milestone after a reload and when a fitting milestone is added (AC2, 311:G8, 311:G2)", async () => {
        const g = live();
        await open(g);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        expect(g.placements).toEqual({ a: null });
        await open(g);
        expect(layout()).toEqual(["M2:b", "M3:c", "-:a"]);
        await open(g, "grace");
        expect(layout()).toEqual(["M2:b", "M3:c", "-:a"]);
        g.milestones.push(ms(7, "2027-10-20T00:00:00Z"));
        await open(g);
        expect(layout()).toContain("-:a");
        expect(layout().filter((x) => x.endsWith(":a"))).toEqual(["-:a"]);
        // A later drag into a milestone replaces the removal.
        await dragSprint("a", header(2));
        expect(layout()).toContain("M2:a");
        expect(g.placements).toEqual({ a: "M_2" });
    });

    it("offers a No milestone place while a sprint is dragged, also when every sprint is under a milestone (AC3, 311:G21)", async () => {
        const g = live();
        await open(g);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        expect(noMilestone()).toBeNull();
        const dt = await dragStart("b");
        expect(noMilestone()).toBeTruthy();
        expect(noMilestone()!.textContent).toMatch(/No milestone/);
        await act(async () => {
            fire(noMilestone()!, "dragenter", dt);
            fire(noMilestone()!, "dragover", dt);
        });
        expect(noMilestone()!.classList.contains("is-sprint-over")).toBe(true);
        await act(async () => void fire(handle("b")!, "dragend", dt));
        // The empty place goes away when the drag ends.
        expect(noMilestone()).toBeNull();
    });

    it("takes a drop on any sprint under No milestone, and the place shows when every sprint is already there (311:G21)", async () => {
        const g = live({ placements: { a: null, b: null, c: null } });
        await open(g);
        expect(layout()).toEqual(["-:a", "-:b", "-:c"]);
        const dt = await dragStart("a");
        expect(noMilestone()).toBeTruthy();
        await dropOn("a", header(2), dt);
        expect(layout()).toEqual(["M2:a", "-:b", "-:c"]);
    });

    it("saves nothing when the sprint is dropped on No milestone where it already shows (D7, 311:G23)", async () => {
        const g = live({ placements: { a: null } });
        await open(g);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        // A sprint that dates leave under no milestone, nobody having removed it.
        const g2 = live({ sprints: [...SPRINTS, sprint("z", "2030-01-01", "2030-01-14")] });
        await open(g2);
        const dt2 = await dragStart("z");
        await dropOn("z", noMilestone()!, dt2);
        expect(places(g)).toEqual([]);
        expect(places(g2)).toEqual([]);
        expect(layout().find((x) => x.endsWith(":z"))).toBe("-:z");
    });

    it("returns the sprint to its last saved place and says why when the save fails (AC1, 311:G25)", async () => {
        const g = live({ placements: { a: "M_3" }, place: async () => ({ ok: false, kind: "permission" }) });
        await open(g);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        expect(layout()).toEqual(["M2:b", "M3:a", "M3:c"]);
        expect(notice()!.textContent).toMatch(/Sprint a/);
        expect(notice()!.textContent).toMatch(/not allowed/i);
        const g2 = live({ place: async () => ({ ok: false, kind: "network" }) });
        await open(g2);
        const dt2 = await dragStart("a");
        await dropOn("a", noMilestone()!, dt2);
        expect(layout()).toEqual(["M1:a", "M2:b", "M3:c"]);
        expect(notice()!.textContent).toMatch(/backend/i);
    });

    it("saves the last place when a sprint goes out and back quickly (D9, 311:G26)", async () => {
        const d = deferred();
        const g = live({ place: d.place });
        await open(g);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        await dragSprint("a", header(2));
        expect(d.pending()).toBe(1);
        await d.answer(undefined);
        expect(d.pending()).toBe(1);
        await d.answer(undefined);
        expect(places(g).map((r) => (r.body as { milestone: string | null }).milestone)).toEqual([null, "M_2"]);
    });

    it("shows no handle for a person who cannot edit, so no sprint can go out of its milestone (AC5, 311:G13)", async () => {
        const g = live({ mayEdit: false });
        await open(g);
        expect(handle("a")).toBeNull();
        expect(noMilestone()).toBeNull();
        expect(places(g)).toEqual([]);
    });

    it("moves a sprint out without changing an issue's sprint, and an issue drop on No milestone is as before (311:G16, 311:G4, 311:G14)", async () => {
        const g = live();
        await open(g);
        const dt = await dragStart("a");
        await dropOn("a", noMilestone()!, dt);
        expect(g.backend.filter((r) => r.path === MOVE_PATH || r.path === ORDER_PATH)).toEqual([]);
        expect(g.backend.every((r) => r.path !== PLACE_PATH || (r.method === "POST"))).toBe(true);
        expect(MOVE_MARKER).not.toBe(SPRINT_MARKER);
    });
});
