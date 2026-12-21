// @vitest-environment jsdom
// Epic #265, story #283: an objective's owner shows beside it on Grooming, on the roadmap's sprint card
// and in the roadmap's narrow-window list. Test names carry the record's guarantees as 265:G<n>.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { peopleKey, type PeopleCopy, type PeopleEntry } from "./peoplecopy.ts";
import { shownHandle } from "./ownerdisplay.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub } from "./testing/fakegraph.ts";
import type { SavedCopyStore } from "./savedcopy.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (n: number, start: string, end: string) => ({ id: `F#s${n}`, field: "F", iteration: `s${n}`, name: `Sprint ${n}`, start, end, origin: "github" });
const SPRINTS = [sprint(1, "2026-11-02", "2026-11-15"), sprint(2, "2026-11-16", "2026-11-29")];
const ADA = { kind: "person", id: 11, handle: "ada", name: "Ada" } as const;
const CORE = { kind: "team", id: 22, handle: "acme/core", name: "Core" } as const;
const OBJECTIVES = {
    "F#s2": [
        { id: "o1", text: "First <b>goal</b>", owner: { kind: "person", id: 11, handle: "ada-old" } },
        { id: "o2", text: "Second", owner: { kind: "team", id: 22, handle: "acme/core" } },
        { id: "o3", text: "Third" },
    ],
};

let root: HTMLElement;
let unmount: (() => void) | undefined;
let people: Map<string, unknown>;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
};
const store = (): SavedCopyStore => ({
    build: "r1",
    get: async (k: string) => (people.has(k) ? structuredClone(people.get(k)) : undefined),
    put: async (k: string, v: unknown) => void people.set(k, structuredClone(v)),
    delete: async (k: string) => void people.delete(k),
    keys: async () => [...people.keys()],
    clear: async () => people.clear(),
});
function seed(entries: PeopleEntry[]): void {
    const key = peopleKey("ada", WIDGETS);
    people.set(key, { v: 1, login: "ada", repo: key, readAt: Date.now(), usedAt: Date.now(), teamsMissing: false, entries });
}
const world = (mayEdit: boolean): FakeGitHub => fakeGitHub({ issues: [{ n: 1, title: "One" }], sync: { sprints: SPRINTS, milestones: [{ id: "MI_1", number: 1, title: "M1", due: "2026-12-05T08:00:00Z", description: "", state: "OPEN", origin: "github" }], objectives: OBJECTIVES, mayEdit } });
async function open(g: FakeGitHub, page?: string): Promise<void> {
    const stored: Record<string, unknown> = showAllBands();
    const prefs: PreferenceStore = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn: createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) }), gateway: g, repo: createRepoStore(WIDGETS), people: store() });
    });
    await settle();
    if (page) {
        await act(async () => root.querySelector<HTMLButtonElement>(".rd-mobile-nav button")?.click());
        await act(async () => void [...root.querySelectorAll<HTMLElement>("button, a")].find((b) => b.textContent === page || b.getAttribute("aria-label") === page)!.click());
        await settle();
    }
}
const setWidth = (w: number): void => void Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
const owners = (scope: ParentNode): string[] => [...scope.querySelectorAll("[data-owner]")].map((e) => e.textContent ?? "");

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    people = new Map();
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

describe("which handle shows (265:G2, 265:G3)", () => {
    const copy = (entries: PeopleEntry[]): PeopleCopy => ({ v: 1, login: "ada", repo: "k", readAt: 0, usedAt: 0, teamsMissing: false, entries });
    it("shows the saved handle when the owner left the copy, or there is no copy (265:G2)", () => {
        const o = { kind: "person", id: 5, handle: "gone" } as const;
        expect(shownHandle(o, null)).toBe("gone");
        expect(shownHandle(o, copy([ADA, CORE]))).toBe("gone");
    });
    it("shows the copy's newer handle for the same kind and number (265:G3)", () => {
        expect(shownHandle({ kind: "person", id: 11, handle: "ada-old" }, copy([ADA]))).toBe("ada");
        // The same number under another kind is a different owner.
        expect(shownHandle({ kind: "team", id: 11, handle: "acme/old" }, copy([ADA]))).toBe("acme/old");
    });
    it("holds for any owner and copy: the copy's handle wins only on the same kind and number (265:G2, 265:G3)", () => {
        let seed = 7;
        const rnd = (n: number): number => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
        for (let i = 0; i < 300; i++) {
            const kinds = ["person", "team"] as const;
            const owner = { kind: kinds[rnd(2)]!, id: 1 + rnd(6), handle: `saved${rnd(50)}` };
            const entries: PeopleEntry[] = Array.from({ length: rnd(6) }, (_, j) => ({ kind: kinds[rnd(2)]!, id: 1 + rnd(6), handle: `h${rnd(50)}x${j}`, name: "" }));
            const hit = entries.find((e) => e.kind === owner.kind && e.id === owner.id);
            expect(shownHandle(owner, copy(entries))).toBe(hit ? hit.handle : owner.handle);
        }
    });
});

describe("where the owner shows (265:G3, 265:G5, 265:G6, 265:G7)", () => {
    it("shows the owner as text beside the objective on Grooming for a person who cannot edit, with the copy's newer handle (265:G3, 265:G6)", async () => {
        seed([ADA, CORE]);
        await open(world(false), "Grooming");
        const items = [...root.querySelectorAll<HTMLElement>('.rd-band[data-sprint="F#s2"] .rd-band__objectives > li')];
        expect(items.map((li) => li.textContent)).toEqual(["First <b>goal</b>@ada", "Second@acme/core", "Third"]);
        expect(items[2]!.querySelector("[data-owner]")).toBeNull();
    });
    it("shows the saved handle on Grooming when the browser holds no copy (265:G2)", async () => {
        await open(world(false), "Grooming");
        expect(owners(root)).toEqual(["@ada-old", "@acme/core"]);
    });
    it("shows the owner token in the field of a goal editor, with the copy's newer handle (265:G3)", async () => {
        seed([ADA, CORE]);
        await open(world(true), "Grooming");
        const fields = [...root.querySelectorAll<HTMLInputElement>('.rd-band[data-sprint="F#s2"] .rd-band__objective-field')];
        expect(fields.map((f) => f.value).slice(0, 3)).toEqual(["@ada First <b>goal</b>", "@acme/core Second", "Third"]);
    });
    it("sends no save when a goal editor leaves a row whose owner shows a newer handle (265:G3)", async () => {
        seed([ADA, CORE]);
        const g = world(true);
        await open(g, "Grooming");
        const f = root.querySelector<HTMLInputElement>('.rd-band[data-sprint="F#s2"] .rd-band__objective-field')!;
        await act(async () => {
            f.focus();
            f.blur();
        });
        await settle();
        expect(g.backend.filter((r) => r.path === "/grooming/objective")).toEqual([]);
    });
    it("shows each owner beside its objective on the roadmap's sprint card, in rank order, as plain text (265:G5, 265:G7)", async () => {
        seed([ADA, CORE]);
        await open(world(false), "Timeline");
        const block = root.querySelector<HTMLElement>('.rd-timeline .rd-rm-goal[data-sprint="F#s2"]')!;
        expect(owners(block)).toEqual([]);
        await act(async () => void block.dispatchEvent(new MouseEvent("mouseenter")));
        const card = root.querySelector<HTMLElement>(".rd-rm-card")!;
        const items = [...card.querySelectorAll("li")];
        expect(items.map((li) => li.textContent)).toEqual(["First <b>goal</b>@ada", "Second@acme/core", "Third"]);
        expect(card.querySelector("b")).toBeNull();
    });
    it("shows each owner in the narrow-window list, in rank order, (265:G6, 265:G7)", async () => {
        setWidth(400);
        seed([ADA]);
        await open(world(false), "Timeline");
        window.dispatchEvent(new Event("resize"));
        await settle();
        const sprintItem = root.querySelector<HTMLElement>('.rd-rm-list [data-sprint="F#s2"]')!;
        expect([...sprintItem.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["@adaFirst <b>goal</b>", "@acme/coreSecond", "Third"]);
    });
    it("shows nothing in the owner's place for an objective with no owner, on every surface (265:G6)", async () => {
        const g = fakeGitHub({ issues: [], sync: { sprints: SPRINTS, objectives: { "F#s2": [{ id: "x", text: "Plain" }] }, mayEdit: false } });
        await open(g, "Grooming");
        expect(root.querySelector("[data-owner]")).toBeNull();
        expect(root.querySelector(".rd-band__objectives li")!.textContent).toBe("Plain");
    });
});

describe("showing an owner asks nobody (265:G4)", () => {
    it("sends no request to GitHub and none to the backend for the owners, on Grooming and on the roadmap (265:G4)", async () => {
        seed([ADA, CORE]);
        const g = world(false);
        await open(g, "Grooming");
        const gh = g.requests.length;
        const back = g.backend.length;
        const copy = JSON.stringify([...people.entries()]);
        expect(owners(root)).toEqual(["@ada", "@acme/core"]);
        // Opening the roadmap loads the sync once; the owners add nothing to it.
        await act(async () => void [...root.querySelectorAll<HTMLElement>("button, a")].find((b) => b.getAttribute("aria-label") === "Timeline" || b.textContent === "Timeline")!.click());
        await settle();
        expect(g.requests.length).toBe(gh);
        expect(g.backend.slice(back).map((r) => r.path)).toEqual(["/grooming/sync"]);
        expect(JSON.stringify([...people.entries()])).toBe(copy);
    });
});
