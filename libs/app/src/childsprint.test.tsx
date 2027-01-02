// @vitest-environment jsdom
// Epic #373, story #374: a child in a different sprint stays when its parent moves.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue, type FakeOptions } from "./testing/fakegraph.ts";
import { dragOnto } from "./testing/drag.ts";
import { MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string, origin: string = "github") => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin });
// On screen: a, b, c, then the side sheet ("none").
const SPRINTS = [sprint("a", "2099-01-05", "2099-01-18"), sprint("b", "2099-01-19", "2099-02-01"), sprint("c", "2099-02-02", "2099-02-15")];
const id = (n: number): string => idOf("acme/widgets", n);
const inSprint = (s: string): Pick<FakeIssue, "sprints"> => ({ sprints: [["P", "F", s]] });

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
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

interface Setup {
    move?: FakeOptions["move"];
    assignments?: Record<string, string | null>;
    onRaiden?: boolean;
}

async function open(issues: FakeIssue[], setup: Setup = {}): Promise<FakeGitHub> {
    const onRaiden: boolean = setup.onRaiden ?? false;
    const gateway = fakeGitHub({
        issues,
        move: setup.move,
        sync: {
            source: { project: "P", field: "F" },
            sprints: onRaiden ? SPRINTS.map((s) => ({ ...s, origin: "raiden" })) : SPRINTS,
            milestones: [],
            mayEdit: true,
            assignments: setup.assignments,
            onRaiden,
        },
    });
    await mount(gateway);
    return gateway;
}

async function mount(gateway: FakeGitHub): Promise<void> {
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
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);
const saved = (g: FakeGitHub): string[] => moves(g).map((r) => (r.body as { issue: string }).issue);
const savedNums = (g: FakeGitHub): number[] => saved(g).map((x) => Number([...Array(200).keys()].find((n) => id(n) === x)));
const drag = (n: number, to: string): Promise<unknown> => dragOnto(row(n), band(to), settle);
async function press(n: number, key: "ArrowUp" | "ArrowDown"): Promise<void> {
    const el: HTMLElement = $<HTMLElement>(`.rd-lb-row[data-num="${n}"] .rd-ref`)!;
    await act(async () => {
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    await settle();
}

// An epic with no sprint: story 2 is picked into sprint a, stories 3 and 4 have no sprint.
const PICKED: FakeIssue[] = [
    { n: 1, title: "Epic" },
    { n: 2, title: "Picked", parent: 1, ...inSprint("a") },
    { n: 3, title: "Free", parent: 1 },
    { n: 4, title: "Free too", parent: 1 },
];
// A parent in a, with a child in step (2), one out of step (3) with a child of its own (4), and one
// with no sprint (5).
const MIXED: FakeIssue[] = [
    { n: 1, title: "Parent", ...inSprint("a") },
    { n: 2, title: "Same", parent: 1, ...inSprint("a") },
    { n: 3, title: "Other", parent: 1, ...inSprint("b") },
    { n: 4, title: "Under other", parent: 3, ...inSprint("b") },
    { n: 5, title: "None", parent: 1 },
];

describe("a child in a different sprint stays when its parent moves (story #374)", () => {
    it("takes a child in the parent's sprint along (374:AC1, 373:G1)", async () => {
        const gateway = await open(MIXED);
        await drag(1, "c");
        expect(rowsIn("c")).toContain("1");
        expect(rowsIn("c")).toContain("2");
        expect(saved(gateway)).toContain(id(2));
    });

    it("leaves a story picked into a sprint there, while the epic's other stories follow both moves (374:AC2, 373:G2, 373:G4)", async () => {
        const gateway = await open(PICKED);
        await drag(1, "b");
        expect(rowsIn("a")).toEqual(["2"]);
        expect(rowsIn("b")).toEqual(["1", "3", "4"]);
        await drag(1, "c");
        expect(rowsIn("a")).toEqual(["2"]);
        expect(rowsIn("c")).toEqual(["1", "3", "4"]);
        expect(saved(gateway)).not.toContain(id(2));
    });

    it("gives a child with no sprint the parent's new sprint (374:AC3, 373:G1)", async () => {
        const gateway = await open(MIXED);
        await drag(1, "c");
        expect(rowsIn("c")).toContain("5");
        expect(saved(gateway)).toContain(id(5));
    });

    it("clears the in-step child on a move to no sprint and keeps the other's sprint (374:AC4, 373:G1, 373:G2)", async () => {
        const gateway = await open(MIXED);
        await drag(1, "none");
        expect(rowsIn("none")).toEqual(["1", "2", "5"]);
        expect(rowsIn("b")).toEqual(["3", "4"]);
        expect(savedNums(gateway)).toEqual([1, 2]);
    });

    it("leaves an epic in another sprint and everything below it, a story with no sprint included (374:AC5, 373:G2)", async () => {
        const gateway = await open([
            { n: 10, title: "Initiative", ...inSprint("a") },
            { n: 11, title: "Epic", parent: 10, ...inSprint("b") },
            { n: 12, title: "Story in b", parent: 11, ...inSprint("b") },
            { n: 13, title: "Story with none", parent: 11 },
            { n: 14, title: "Story in a", parent: 11, ...inSprint("a") },
        ]);
        await drag(10, "c");
        expect(savedNums(gateway)).toEqual([10]);
        expect(rowsIn("b")).toEqual(["11", "12"]);
        expect(rowsIn("a")).toEqual(["14"]);
        expect(rowsIn("none")).toEqual(["13"]);
    });

    it("compares each child with its nearest open parent, not with the moved issue (373:G1, 373:G2)", async () => {
        const gateway = await open([
            { n: 1, title: "Initiative", ...inSprint("a") },
            { n: 2, title: "Epic with none", parent: 1 },
            { n: 3, title: "Story in a", parent: 2, ...inSprint("a") },
            { n: 4, title: "Story with none", parent: 2 },
        ]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 2, 4]);
        expect(rowsIn("a")).toEqual(["3"]);
    });

    it("never saves a closed issue, and an open one below it follows the open parent above (373:G3)", async () => {
        const gateway = await open([
            { n: 1, title: "Initiative", ...inSprint("a") },
            { n: 7, title: "Closed epic", parent: 1, state: "CLOSED", inQuery: false, ...inSprint("b") },
            { n: 8, title: "Same as initiative", parent: 7, ...inSprint("a") },
            { n: 9, title: "Different", parent: 7, ...inSprint("b") },
        ]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 8]);
        expect(rowsIn("b")).toEqual(["9"]);
    });

    it("counts an open parent the backlog did not list with the sprint saved for it, and saves it after the listed ones (373:G1, 373:G2)", async () => {
        const issues: FakeIssue[] = [
            { n: 1, title: "Top", ...inSprint("a") },
            { n: 2, title: "Unlisted", parent: 1, inQuery: false },
            { n: 3, title: "In a", parent: 2, ...inSprint("a") },
            { n: 4, title: "None", parent: 2 },
        ];
        // The unlisted issue has no sprint: it follows, and only the child with none is in step with it.
        const gateway = await open(issues);
        await drag(1, "c");
        // Story #375: the unlisted issue is in step too, so it is saved once GitHub has answered.
        expect(savedNums(gateway)).toEqual([1, 4, 2]);
    });

    it("stops at an open parent the backlog did not list whose saved sprint differs (373:G2)", async () => {
        const gateway = await open(
            [
                { n: 1, title: "Top" },
                { n: 2, title: "Unlisted", parent: 1, inQuery: false },
                { n: 4, title: "None", parent: 2 },
            ],
            { onRaiden: true, assignments: { [id(1)]: "a", [id(2)]: "b" } },
        );
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1]);
        expect(rowsIn("none")).toEqual(["4"]);
    });

    it("compares with the sprints shown, unsaved moves included, so a second move takes the same children (373:G4)", async () => {
        const waiting: ((r: GitHubResult | undefined) => void)[] = [];
        const gateway = await open(MIXED, { move: () => new Promise<GitHubResult | undefined>((resolve) => void waiting.push(resolve)) });
        await drag(1, "c");
        await drag(1, "b");
        // 3 and its child stayed in b through both moves; 2 and 5 went along twice.
        expect(rowsIn("b")).toEqual(expect.arrayContaining(["1", "2", "5", "3", "4"]));
        for (let i = 0; i < 12; i++) {
            waiting.shift()?.(undefined);
            await settle();
        }
        const last: Map<string, string | null> = new Map(moves(gateway).map((r) => [(r.body as { issue: string }).issue, (r.body as { sprint: string | null }).sprint]));
        expect([last.get(id(1)), last.get(id(2)), last.get(id(5))]).toEqual(["b", "b", "b"]);
        expect(last.has(id(3))).toBe(false);
    });

    it("moves the issues below a child whose save fails (373:G4, 373:G19)", async () => {
        const gateway = await open(
            [
                { n: 1, title: "Initiative", ...inSprint("a") },
                { n: 2, title: "Epic", parent: 1, ...inSprint("a") },
                { n: 3, title: "Story", parent: 2, ...inSprint("a") },
            ],
            { move: (r: GitHubRequest): GitHubResult | undefined => ((r.body as { issue: string }).issue === id(2) ? { ok: false, kind: "network" } : undefined) },
        );
        await drag(1, "c");
        expect(rowsIn("c")).toEqual(["1", "3"]);
        expect(rowsIn("a")).toEqual(["2"]);
        expect(savedNums(gateway)).toEqual([1, 2, 3]);
    });

    it("follows the same rule for a drop from the side sheet (373:G5)", async () => {
        const gateway = await open(PICKED);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 3, 4]);
    });

    it("follows the same rule for each Alt+Shift key press (373:G5)", async () => {
        const gateway = await open(MIXED);
        await press(1, "ArrowDown");
        // a to b: 2 and 5 follow, 3 is out of step before the press.
        expect(savedNums(gateway)).toEqual([1, 2, 5]);
        // The second press compares with what shows now: 3 is in step in b, so it is taken along.
        await press(1, "ArrowDown");
        expect(rowsIn("c")).toEqual(["1", "2", "3", "4", "5"]);
    });

    it("moves every row of a dropped header's group, and applies the rule below each (373:G5)", async () => {
        const gateway = await open([
            { n: 20, title: "Closed parent", state: "CLOSED", inQuery: false },
            { n: 21, title: "One", parent: 20, ...inSprint("a") },
            { n: 22, title: "Two", parent: 20, ...inSprint("a") },
            { n: 23, title: "Task in b", parent: 21, ...inSprint("b") },
            { n: 24, title: "Task with none", parent: 22 },
        ]);
        const head: HTMLElement = band("a").querySelector<HTMLElement>('.rd-lb-head[aria-label*="#20 "]')!;
        await dragOnto(head, band("c"), settle);
        expect(savedNums(gateway).sort()).toEqual([21, 22, 24]);
        expect(rowsIn("b")).toEqual(["23"]);
    });

    it("on a Raiden Project compares Raiden's own sprints and sends nothing to GitHub for the move (373:G15)", async () => {
        const gateway = await open(
            [
                { n: 1, title: "Parent", ...inSprint("c") },
                { n: 2, title: "Same", parent: 1 },
                { n: 3, title: "Other", parent: 1 },
            ],
            { onRaiden: true, assignments: { [id(1)]: "a", [id(2)]: "a", [id(3)]: "b" } },
        );
        const reads: number = gateway.requests.length;
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 2]);
        expect(gateway.requests.slice(reads)).toEqual([]);
    });

    it("shows a child already in the target band under its parent there (373:G20)", async () => {
        const gateway = await open([
            { n: 1, title: "Parent", ...inSprint("a") },
            { n: 2, title: "Already there", parent: 1, ...inSprint("c") },
            { n: 3, title: "Same", parent: 1, ...inSprint("a") },
            { n: 4, title: "Loose", ...inSprint("c") },
        ]);
        await drag(1, "c");
        expect(savedNums(gateway)).toEqual([1, 3]);
        const rows: string[] = rowsIn("c");
        expect(rows.slice(rows.indexOf("1"), rows.indexOf("1") + 3).sort()).toEqual(["1", "2", "3"]);
        const depth = (n: number): string => row(n).closest<HTMLElement>("[data-depth]")?.dataset.depth ?? row(n).style.getPropertyValue("--rd-depth");
        expect(depth(2)).toBe(depth(3));
    });
});
