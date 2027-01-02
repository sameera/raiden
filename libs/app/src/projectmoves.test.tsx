// @vitest-environment jsdom
// Epic #149, story #151: a move in a repository with a linked project sets the issue's iteration
// in GitHub, and GitHub's iteration decides the band on load (D3, D4, D5, D6).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";
import { shownBands } from "./bandrows.tsx";
import type { Sprint } from "./groomingsync.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const raidenSprint = { id: "raiden:1", field: "", iteration: "", name: "Old", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01"), raidenSprint];
const ISSUES: FakeIssue[] = [
    { n: 1, title: "In a", sprints: [["P", "F", "a"]] },
    { n: 3, title: "Loose" },
    { n: 4, title: "In b", sprints: [["P", "F", "b"]] },
];
const id = (n: number): string => idOf("acme/widgets", n);

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let repos: RepoStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

async function open(gateway: FakeGitHub, login = "ada", banner?: { icon: string }): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    repos = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: repos,
            banner,
        });
    });
    await settle();
}

function live(o: Partial<FakeOptions> & { assignments?: Record<string, string | null> } = {}): FakeGitHub {
    const { assignments, ...rest } = o;
    return fakeGitHub({
        issues: ISSUES.map((i) => ({ ...i })),
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], assignments, mayEdit: true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>('.rd-sheet')! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
const notice = (): HTMLElement | null => $<HTMLElement>(".rd-bands__notice");

// A DataTransfer as the browser gives it: the data set at dragstart, readable on drop.
class Transfer {
    data: Map<string, string> = new Map();
    set: string[] = [];
    effectAllowed: string = "";
    dropEffect: string = "";
    constructor(init: Record<string, string> = {}) {
        for (const [k, v] of Object.entries(init)) {
            this.data.set(k, v);
        }
    }
    get types(): string[] {
        return [...this.data.keys()];
    }
    setData(type: string, value: string): void {
        this.set.push(type);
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
// A whole drag from one element onto a drop target, as the browser runs it.
async function dragOnto(from: Element, onto: Element): Promise<Transfer> {
    const dt = new Transfer();
    await act(async () => {
        fire(from, "dragstart", dt);
        fire(onto, "dragenter", dt);
        fire(onto, "dragover", dt);
        fire(onto, "drop", dt);
        fire(from, "dragend", dt);
    });
    await settle();
    return dt;
}

// A move write the test answers by hand.
function deferred(): { move: FakeOptions["move"]; answer(r: GitHubResult | undefined): Promise<void>; pending(): number } {
    const waiting: ((r: GitHubResult | undefined) => void)[] = [];
    return {
        move: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)),
        async answer(r) {
            waiting.shift()!(r);
            await settle();
        },
        pending: () => waiting.length,
    };
}

const flagOf = (n: number): string | null => row(n).querySelector(".rd-lb-flag")?.textContent ?? null;
void MOVE_MARKER;

it("shows a warning when sprint moves are saved only in Raiden", async () => {
    const gateway = live({ sync: { source: null, sprints: [raidenSprint], milestones: [], mayEdit: true } });
    await open(gateway);
    await dragOnto(row(3), band("raiden:1"));
    expect(rowsIn("raiden:1")).toContain("3");
    const warning = $(".rd-bands__sync-warning[role=status]");
    expect(warning?.textContent).toContain("GitHub iteration updates are unavailable.");
    expect(warning?.textContent).toContain("cannot access personal projects");
});

describe("a move with a linked project (story #151)", () => {
    it("moves into a project sprint, and after a reload the row shows in the band GitHub's iteration names (149:G9, 149:G11)", async () => {
        const gateway = live();
        await open(gateway);
        expect($(".rd-bands__sync-warning")).toBeNull();
        await dragOnto(row(3), band("a"));
        expect(rowsIn("a")).toEqual(["3", "1"]);
        expect(moves(gateway)[0]!.body).toEqual({ owner: "acme", name: "widgets", issue: id(3), sprint: "a" });
        await open(gateway);
        expect(rowsIn("a")).toContain("3");
    });

    it("ignores a sprint Raiden saved before this epic for an issue whose iteration names a project sprint (149:G9)", async () => {
        const gateway = live({ assignments: { [id(1)]: "b", [id(4)]: "raiden:1" } });
        await open(gateway);
        expect(rowsIn("a")).toEqual(["1"]);
        expect(rowsIn("b")).toEqual(["4"]);
        expect(rowsIn("raiden:1")).toEqual([]);
    });

    it("moves into a Raiden sprint, which clears GitHub's iteration and keeps the row there after a reload (149:G12)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(4), band("raiden:1"));
        expect(rowsIn("raiden:1")).toEqual(["4"]);
        await open(gateway);
        expect(rowsIn("raiden:1")).toEqual(["4"]);
        expect(rowsIn("b")).toEqual([]);
    });

    it("moves into the no-sprint band and keeps it there after a reload (149:G3, 149:G9)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(1), band("none"));
        await open(gateway);
        expect(rowsIn("none")).toContain("1");
        expect(rowsIn("a")).toEqual([]);
    });

    it("rolls a refused write back and shows one fixed message naming both causes, never GitHub's text (149:G13, 149:G14)", async () => {
        const gateway = live({ move: () => ({ ok: false, kind: "permission", status: 403, reason: "project-write-refused", message: "Resource not accessible SECRET" }) as unknown as GitHubResult });
        await open(gateway, "ada", { icon: "raiden.png" });
        await dragOnto(row(3), band("a"));
        expect(rowsIn("a")).toEqual(["1"]);
        expect(rowsIn("none")).toContain("3");
        const text: string = notice()?.textContent ?? "";
        expect($(".rd-frame__alerts > [role=alert]")).toBe(notice());
        expect($(".rd-frame")?.firstElementChild).toBe(notice()?.parentElement);
        expect($(".rd-bands__tools .rd-bands__notice")).toBeNull();
        expect(text).toBe(
            "The move of #3 was not saved. Ask your team to grant Raiden permission to change project items, or ask for write access to the project.",
        );
        expect(text).not.toContain("SECRET");
        const close = notice()!.querySelector<HTMLButtonElement>('button[aria-label="Dismiss error"]')!;
        await act(async () => close.click());
        expect(notice()).toBeNull();
        expect($(".rd-frame__alerts")?.childElementCount).toBe(0);

        await dragOnto(row(3), band("a"));
        expect(notice()?.textContent).toContain("The move of #3 was not saved.");
    });

    it("rolls back when Raiden's store refuses after the clear (149:G13)", async () => {
        const gateway = live({ move: () => ({ ok: false, kind: "other", status: 503, reason: "store-unavailable" }) as unknown as GitHubResult });
        await open(gateway);
        await dragOnto(row(4), band("raiden:1"));
        expect(rowsIn("b")).toEqual(["4"]);
        expect(notice()?.textContent).toContain("The move of #4 was not saved.");
    });

    it("flags no row as out of sync after a move into a project sprint succeeds (149:G15)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(3), band("b"));
        expect(rowsIn("b")).toContain("3");
        expect(flagOf(3)).toBeNull();
        await dragOnto(row(1), band("b"));
        expect(flagOf(1)).toBeNull();
    });

    it("keeps one move in flight per row, the newest target waiting behind it (149:G23)", async () => {
        const waiting: ((r: GitHubResult | undefined) => void)[] = [];
        const gateway = live({ move: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)) });
        await open(gateway);
        await dragOnto(row(3), band("a"));
        await dragOnto(row(3), band("b"));
        expect(moves(gateway).length).toBe(1);
        waiting.shift()!(undefined);
        await settle();
        expect(moves(gateway).length).toBe(2);
        expect(moves(gateway)[1]!.body).toMatchObject({ issue: id(3), sprint: "b" });
        waiting.shift()!(undefined);
        await settle();
        expect(rowsIn("b")).toContain("3");
    });

    it("lands a dropped row at the top of its new band (149:G26)", async () => {
        const gateway = live();
        await open(gateway);
        await dragOnto(row(3), band("b"));
        expect(rowsIn("b")).toEqual(["3", "4"]);
    });
});

// A small seeded generator, so the property runs the same cases on every run.
function rng(seed: number): () => number {
    let s: number = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 2 ** 32;
    };
}

describe("the band rule on load (story #151, D3, D4)", () => {
    const sprints: Sprint[] = [
        { id: "a", field: "F", iteration: "a", name: "A", start: "", end: "", synced: true } as Sprint,
        { id: "b", field: "F", iteration: "b", name: "B", start: "", end: "", synced: true } as Sprint,
        { id: "r", field: "", iteration: "", name: "R", start: "", end: "", synced: false } as Sprint,
    ];
    it("with a linked project, a project-sprint iteration wins, then a Raiden-sprint assignment, else no sprint (149:G9, 149:G12)", () => {
        const next = rng(149);
        const githubChoices: (string | null)[] = ["a", "b", null];
        const savedChoices: (string | null | undefined)[] = ["a", "b", "r", "gone", null, undefined];
        for (let run = 0; run < 300; run++) {
            const github: Map<string, string | null> = new Map();
            const saved: Map<string, string | null> = new Map();
            for (let i = 0; i < 6; i++) {
                github.set(`I${i}`, githubChoices[Math.floor(next() * githubChoices.length)]!);
                const s: string | null | undefined = savedChoices[Math.floor(next() * savedChoices.length)];
                if (s !== undefined) {
                    saved.set(`I${i}`, s);
                }
            }
            const shown: Map<string, string | null> = shownBands(github, sprints, saved, true);
            for (const [issue, theirs] of github) {
                const mine: string | null | undefined = saved.get(issue);
                const want: string | null = theirs !== null ? theirs : mine === "r" ? "r" : null;
                expect(shown.get(issue)).toBe(want);
            }
        }
    });

    it("with no linked project, a saved assignment to a known sprint or the no-sprint mark decides (149:G10)", () => {
        const next = rng(7);
        const savedChoices: (string | null | undefined)[] = ["r", "gone", null, undefined];
        for (let run = 0; run < 200; run++) {
            const github: Map<string, string | null> = new Map();
            const saved: Map<string, string | null> = new Map();
            for (let i = 0; i < 5; i++) {
                github.set(`I${i}`, null);
                const s: string | null | undefined = savedChoices[Math.floor(next() * savedChoices.length)];
                if (s !== undefined) {
                    saved.set(`I${i}`, s);
                }
            }
            const shown: Map<string, string | null> = shownBands(github, sprints, saved, false);
            for (const issue of github.keys()) {
                const mine: string | null | undefined = saved.get(issue);
                expect(shown.get(issue)).toBe(mine === "r" ? "r" : null);
            }
        }
    });
});
