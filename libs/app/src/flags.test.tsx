// @vitest-environment jsdom
// Story #115: Raiden's sprint wins and the row shows an unsynced-with-GitHub flag (D4, D5, D7, D11, D12).
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { MOVE_MARKER, MOVE_PATH } from "./moves.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
// The fixed test date, Aug 15, 2026, is before every sprint, so none has ended and no row is carried over (epic #324, D1).
// Epic #149, D4: a Raiden sprint made before the project was linked stays a band and a drop target.
const RAIDEN = { id: "raiden:r", field: "", iteration: "", name: "Old", start: "2026-10-01", end: "2026-10-14", origin: "raiden" };
const SPRINTS = [sprint("a", "2026-11-02", "2026-11-15"), sprint("b", "2026-11-16", "2026-11-29"), sprint("c", "2026-11-30", "2026-12-13"), RAIDEN];
const id = (n: number): string => idOf("acme/widgets", n);
const inSprint = (s: string): [string, string, string][] => [["P", "F", s]];

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
        await flush();
    }
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 7, 15, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.useRealTimers();
});

// Opens Grooming on GitHub's `issues` with Raiden's saved `assignments`.
async function open(issues: FakeIssue[], assignments: Record<string, string | null> = {}, mayEdit = true): Promise<FakeGitHub> {
    unmount?.();
    root.innerHTML = "";
    const gateway = fakeGitHub({ issues, sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, assignments, mayEdit } });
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
    return gateway;
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>('.rd-sheet')! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const flag = (n: number): string | null => row(n).querySelector(".rd-lb-flag")?.textContent ?? null;
const flagged = (): string[] => $$<HTMLElement>(".rd-lb-row").filter((r) => r.querySelector(".rd-lb-flag")).map((r) => r.dataset.num!).sort();
const moves = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === MOVE_PATH);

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
async function dragOnto(from: Element, onto: Element): Promise<void> {
    const dt = new Transfer();
    const fire = (el: Element, type: string): void => {
        const event: Event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "dataTransfer", { value: dt });
        el.dispatchEvent(event);
    };
    await act(async () => {
        fire(from, "dragstart");
        fire(onto, "dragover");
        fire(onto, "drop");
        fire(from, "dragend");
    });
    await settle();
    expect(dt.types).toEqual([MOVE_MARKER]);
}

describe("Raiden's sprint wins, with an unsynced-with-GitHub flag (story #115)", () => {
    it("shows a row in Raiden's sprint with a flag naming its GitHub sprint, or saying it has none, and flags no other row (AC1, G9, D4)", async () => {
        await open(
            [
                { n: 1, sprints: inSprint("b") },
                { n: 2 },
                { n: 3, sprints: inSprint("a") },
                { n: 4, sprints: inSprint("a") },
                { n: 5, sprints: inSprint("c") },
            ],
            { [id(1)]: "c", [id(2)]: "raiden:r", [id(3)]: null, [id(4)]: "a" },
        );
        // Epic #149, D3: a project-sprint iteration decides; only a Raiden sprint can differ from GitHub.
        expect(rowsIn("c")).toEqual(["5"]);
        expect(rowsIn("b")).toEqual(["1"]);
        expect(rowsIn("raiden:r")).toEqual(["2"]);
        expect(flag(2)).toBe("In GitHub: no sprint");
        expect(rowsIn("a")).toEqual(["3", "4"]);
        expect(flagged()).toEqual(["2"]);
    });

    it("keeps the row in Raiden's sprint when GitHub moves it to a third sprint, and the flag names the new one (AC2, G10, D5)", async () => {
        // Epic #149, D3: GitHub's iteration now wins over a Raiden sprint once GitHub sets one.
        const saved = { [id(1)]: "raiden:r" };
        await open([{ n: 1 }], saved);
        expect(rowsIn("raiden:r")).toEqual(["1"]);
        expect(flag(1)).toBe("In GitHub: no sprint");
        await open([{ n: 1, sprints: inSprint("a") }], saved);
        expect(rowsIn("a")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
    });

    it("drops the flag once GitHub's sprint equals Raiden's, and keeps Raiden's sprint when GitHub changes again (AC3, G11)", async () => {
        const saved = { [id(1)]: "c" };
        await open([{ n: 1, sprints: inSprint("c") }], saved);
        expect(rowsIn("c")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
        // Epic #149, D3: when GitHub changes again, the row follows GitHub with no flag.
        await open([{ n: 1, sprints: inSprint("b") }], saved);
        expect(rowsIn("b")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
    });

    it("stores a move back to the GitHub sprint, drops the flag, and keeps that sprint when GitHub later changes (AC3, G11, D5)", async () => {
        // Epic #149, D3: the move writes GitHub's iteration, and GitHub decides after that.
        const gateway = await open([{ n: 1 }], { [id(1)]: "raiden:r" });
        expect(flag(1)).toBe("In GitHub: no sprint");
        await dragOnto(row(1), band("b"));
        expect(rowsIn("b")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
        expect(moves(gateway).map((r) => (r.body as { sprint: string }).sprint)).toEqual(["b"]);
        await open([{ n: 1, sprints: inSprint("b") }], gateway.assignments);
        expect(rowsIn("b")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
        await open([{ n: 1, sprints: inSprint("a") }], gateway.assignments);
        expect(rowsIn("a")).toEqual(["1"]);
        expect(flag(1)).toBeNull();
    });

    it("flags a row as soon as the lead moves it away from its GitHub sprint (G9)", async () => {
        await open([{ n: 1, sprints: inSprint("b") }, { n: 2, sprints: inSprint("a") }]);
        expect(flagged()).toEqual([]);
        // Epic #149, D4, D6: a move into a Raiden sprint clears GitHub's iteration, so the flag says
        // GitHub has none; a move into a project sprint is written to GitHub and carries no flag.
        await dragOnto(row(1), band("raiden:r"));
        expect(flag(1)).toBe("In GitHub: no sprint");
        await dragOnto(row(2), band("c"));
        expect(flag(2)).toBeNull();
        expect(flagged()).toEqual(["1"]);
    });

    it("shows an issue Raiden holds no sprint assignment for in its GitHub sprint's band with no flag (AC4, G12, D11)", async () => {
        await open([{ n: 1, sprints: inSprint("b") }, { n: 2 }], {});
        expect(rowsIn("b")).toEqual(["1"]);
        expect(rowsIn("none")).toEqual(["2"]);
        expect(flagged()).toEqual([]);
    });

    it("lets a row whose saved sprint no longer exists follow GitHub with no flag (G13, D7)", async () => {
        await open([{ n: 1, sprints: inSprint("b") }, { n: 2 }], { [id(1)]: "gone", [id(2)]: "F#deleted" });
        expect(rowsIn("b")).toEqual(["1"]);
        expect(rowsIn("none")).toEqual(["2"]);
        expect(flagged()).toEqual([]);
    });

    it("makes the flag worded text that is not a control, and gives rows no edit control on the issue's own data (G14)", async () => {
        for (const mayEdit of [true, false]) {
            // Epic #149, D3: only a Raiden sprint shows a flag with a linked project.
            await open([{ n: 1, title: "Flagged" }], { [id(1)]: "raiden:r" }, mayEdit);
            const f: HTMLElement = row(1).querySelector<HTMLElement>(".rd-lb-flag")!;
            expect(f.tagName).toBe("SPAN");
            expect(f.textContent).toBe("In GitHub: no sprint");
            expect(f.hasAttribute("tabindex")).toBe(false);
            expect(f.getAttribute("role")).toBeNull();
            expect(f.closest("a, button")).toBeNull();
            expect(row(1).querySelectorAll("input, textarea, select, button, [contenteditable]")).toHaveLength(0);
        }
    });

    it("says the side sheet holds issues with no sprint, without 'in GitHub' (G15)", async () => {
        await open([{ n: 1 }]);
        const card: HTMLElement = band("none").querySelector<HTMLElement>(".rd-sheet__head")!;
        expect(card.textContent).toMatch(/no sprint/i);
        expect(card.textContent).not.toMatch(/in GitHub/i);
    });

    it("keeps counting the current sprint's issues in GitHub on its progress bar (G37, D12)", async () => {
        // Sprint b is the current sprint on Nov 20; the issue in ended sprint a shows in the carry-over band.
        vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
        const issues: FakeIssue[] = [
            { n: 1, sprints: inSprint("b"), state: "CLOSED" },
            { n: 2, sprints: inSprint("b") },
            { n: 3, sprints: inSprint("b") },
            { n: 4, sprints: inSprint("a") },
        ];
        await open(issues, { [id(2)]: "c", [id(4)]: "b" });
        // Epic #149, D3: saved assignments to project sprints are ignored; GitHub decides.
        expect(rowsIn("b")).toEqual(["2", "3"]);
        expect(band("b").querySelector(".rd-progress__legend")!.textContent).toContain("1 of 3 closed");
    });
});
