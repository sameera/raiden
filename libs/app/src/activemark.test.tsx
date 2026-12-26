// @vitest-environment jsdom
// The "Carried over from" mark on the Active Sprint page and the sprint its issue sheet names
// (epic #414, story #416). The property test generates worlds from a fixed seed, so a failure repeats.
import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeSprintGitHub, sprintName, type FakeIssue, type FakeSprint, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW: FakeSprint = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST: FakeSprint = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const MINE: FakeSprint = { number: 3, start: "2026-10-19", end: "2026-11-01", origin: "raiden", name: "Hardening" };
const issue = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => ({ number, iteration: 1, ...extra });
const old = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => issue(number, { iteration: 2, ...extra });
const world = (issues: FakeIssue[], extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [NOW, PAST, MINE], issues, ...extra });

const CSS_TEXT: string = readFileSync(fileURLToPath(new NodeURL("./app.css", import.meta.url)), "utf8");

let root: HTMLElement;
let unmount: (() => void) | undefined;
let stored: Record<string, unknown>;
const prefs: PreferenceStore = { get: async (key) => stored[key], set: async (key, value) => void (stored[key] = value) };

beforeEach(() => {
    stored = {};
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
const close = (): void => {
    unmount?.();
    unmount = undefined;
    localStorage.clear();
};
afterEach(() => {
    close();
    root.remove();
    vi.useRealTimers();
});

const settle = async (): Promise<void> => {
    for (let i = 0; i < 16; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};
const signedIn = (): SignInController => createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });

async function open(gateway: FakeSprintGitHub): Promise<void> {
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn: signedIn(), gateway, repo: createRepoStore(WIDGETS) });
    });
    await settle();
    await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === "Active Sprint")!.click());
    await settle();
}

const group = (epic: number | "none"): HTMLElement => root.querySelector<HTMLElement>(`.rd-active__group[data-epic="${epic}"]`)!;
const row = (num: number): HTMLElement => root.querySelector<HTMLElement>(`.rd-active .rd-lb-row[data-num="${num}"]`)!;
const head = (epic: number): HTMLElement => group(epic).querySelector<HTMLElement>(".rd-active__head")!;
const header = (epic: number): HTMLElement => group(epic).querySelector<HTMLElement>(".rd-lb-head")!;
const mark = (at: Element): string | null => at.querySelector(".rd-active__carried")?.textContent ?? null;
const marks = (): number => root.querySelectorAll(".rd-active__carried").length;

async function sprintInSheet(from: Element): Promise<string> {
    await act(() => void from.querySelector<HTMLAnchorElement>("a.rd-ref")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 })));
    await settle();
    await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-issue-sheet [role=\"tab\"]")].find((t) => t.textContent!.startsWith("Planning"))!.click());
    return root.querySelector(".rd-issue-sheet")!.textContent!;
}

describe("a carried issue's row", () => {
    it("says it is carried over and names its sprint, from a project sprint or a Raiden one (414:G15)", async () => {
        await open(fakeSprintGitHub(world([old(11), issue(21, { iteration: null })], { assignments: [[21, 3]] })));
        expect(mark(row(11))).toBe("Carried over from Sprint 2");
        expect(mark(row(21))).toBe("Carried over from Hardening");
    });

    it("says so under an epic too, beside the reference and not as a badge (414:G15)", async () => {
        await open(fakeSprintGitHub(world([issue(5, { iteration: null, issueType: "Epic" }), old(11, { parent: 5 })])));
        expect(mark(row(11))).toBe("Carried over from Sprint 2");
        expect(row(11).querySelectorAll(".rd-pill")).toHaveLength(1);
        expect(row(11).querySelector(".rd-active__carried")!.classList.contains("rd-pill")).toBe(false);
    });

    it("has no mark for an issue in the current sprint, open or closed (414:G17)", async () => {
        await open(fakeSprintGitHub(world([issue(11), issue(12, { state: "CLOSED" }), issue(13)], { assignments: [[13, 3]] })));
        expect(row(13)).not.toBeNull();
        expect(marks()).toBe(0);
    });
});

describe("a carried epic's or initiative's heading", () => {
    const epic = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => old(number, { issueType: "Epic", ...extra });
    const initiative = (number: number, extra: Partial<FakeIssue> = {}): FakeIssue => old(number, { issueType: "Initiative", ...extra });

    it("names the sprint of a carried epic with no rows (414:G16)", async () => {
        await open(fakeSprintGitHub(world([epic(2)])));
        expect(mark(head(2))).toBe("Carried over from Sprint 2");
        expect(marks()).toBe(1);
    });

    it("names the sprint of a carried epic whose rows are all current (414:G16, 414:G17)", async () => {
        await open(fakeSprintGitHub(world([epic(2), issue(3, { parent: 2 })])));
        expect(mark(head(2))).toBe("Carried over from Sprint 2");
        expect(mark(row(3))).toBeNull();
    });

    it("has no mark for an epic that is not itself carried, above carried rows (414:G16)", async () => {
        const outside: FakeIssue = issue(5, { iteration: null, issueType: "Epic" });
        const closed: FakeIssue = epic(6, { state: "CLOSED" });
        const current: FakeIssue = issue(7, { issueType: "Epic" });
        await open(fakeSprintGitHub(world([outside, closed, current, old(11, { parent: 5 }), old(12, { parent: 6 }), old(13, { parent: 7 })])));
        for (const [number, child] of [[5, 11], [6, 12], [7, 13]] as const) {
            expect(mark(head(number)), `epic ${number}`).toBeNull();
            expect(mark(row(child))).toBe("Carried over from Sprint 2");
        }
    });

    it("names the sprint of a carried initiative above an epic, and of one that stands alone (414:G16)", async () => {
        await open(fakeSprintGitHub(world([initiative(1), issue(2, { issueType: "Epic", parent: 1 }), initiative(8)])));
        expect(mark(header(2))).toBe("Carried over from Sprint 2");
        expect(mark(head(2))).toBeNull();
        expect(mark(head(8))).toBe("Carried over from Sprint 2");
    });

    it("has no mark for an initiative that is not itself carried, above a carried epic (414:G16)", async () => {
        await open(fakeSprintGitHub(world([issue(1, { iteration: null, issueType: "Initiative" }), epic(2, { parent: 1 })])));
        expect(mark(header(2))).toBeNull();
        expect(mark(head(2))).toBe("Carried over from Sprint 2");
    });
});

describe("the issue sheet opened from a carried issue", () => {
    it("names the project sprint the row names (414:G18)", async () => {
        await open(fakeSprintGitHub(world([old(11), issue(12)])));
        const sheet: string = await sprintInSheet(row(11));
        expect(sheet).toContain("Sprint 2");
        expect(sheet).not.toContain("Sprint 1");
    });

    it("names the Raiden sprint the row names (414:G18)", async () => {
        await open(fakeSprintGitHub(world([issue(12), issue(21, { iteration: null })], { assignments: [[21, 3]] })));
        const sheet: string = await sprintInSheet(row(21));
        expect(sheet).toContain("Hardening");
        expect(sheet).not.toContain("Sprint 1");
    });

    it("names the sprint a carried epic's heading names (414:G18)", async () => {
        await open(fakeSprintGitHub(world([old(2, { issueType: "Epic" }), issue(3, { parent: 2 })])));
        const sheet: string = await sprintInSheet(head(2));
        expect(sheet).toContain("Sprint 2");
        expect(sheet).not.toContain("Sprint 1");
    });
});

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed * 2654435761;
    return (below: number): number => {
        state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
        return state % below;
    };
}

describe("the marks over generated worlds", () => {
    it("are on exactly the listed issues whose own sprint has ended, each naming it (414:G15, 414:G16, 414:G17)", async () => {
        let carried: number = 0;
        let unmarked: number = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const random: Random = seeded(seed);
            // One current sprint and two ended ones, from the project or from Raiden.
            const sprints: FakeSprint[] = [NOW, PAST, MINE].map((s) => ({ ...s, origin: random(2) === 0 ? "github" : "raiden" }));
            // Issue 1 is an initiative, 2 and 3 are epics below it or not, the rest sit below an epic or nothing.
            const sprintOfIssue: Map<number, FakeSprint> = new Map();
            const issues: FakeIssue[] = [];
            const assignments: [number, number][] = [];
            for (let number = 1; number <= 9; number++) {
                const sprint: FakeSprint | undefined = sprints[random(4)];
                const parent: number | undefined = number === 1 ? undefined : number <= 3 ? (random(2) === 0 ? 1 : undefined) : [2, 3, undefined][random(3)];
                const state: "OPEN" | "CLOSED" = random(4) === 0 ? "CLOSED" : "OPEN";
                issues.push({ number, state, parent, issueType: number === 1 ? "Initiative" : number <= 3 ? "Epic" : undefined, iteration: sprint?.origin === "github" ? sprint.number : null });
                if (sprint) {
                    sprintOfIssue.set(number, sprint);
                    if (sprint.origin === "raiden") {
                        assignments.push([number, sprint.number]);
                    }
                }
            }
            const expected = (number: number): string | null => {
                const sprint: FakeSprint | undefined = sprintOfIssue.get(number);
                const open: boolean = issues[number - 1]!.state === "OPEN";
                return sprint && sprint.number !== NOW.number && open ? `Carried over from ${sprintName(sprint)}` : null;
            };

            await open(fakeSprintGitHub({ linked: true, sprints, issues, assignments }));
            const check = (at: Element, number: number): void => {
                expect(mark(at), `seed ${seed}, issue ${number}`).toBe(expected(number));
                if (expected(number) === null) {
                    unmarked++;
                } else {
                    carried++;
                }
            };
            root.querySelectorAll<HTMLElement>(".rd-active .rd-lb-row").forEach((at) => check(at, Number(at.dataset.num)));
            root.querySelectorAll<HTMLElement>(".rd-active__group:not([data-epic=\"none\"])").forEach((at) => {
                check(at.querySelector(".rd-active__head")!, Number(at.dataset.epic));
                const above: HTMLElement | null = at.querySelector<HTMLElement>(".rd-lb-head");
                if (above) {
                    check(above, 1);
                }
            });
            close();
        }
        expect(carried).toBeGreaterThan(40);
        expect(unmarked).toBeGreaterThan(40);
    }, 60000);
});

describe("the mark's style", () => {
    it("takes its own line on a narrow screen, so the issue's title keeps its room", () => {
        const narrow: string | undefined = CSS_TEXT.match(/@media \(max-width: 759\.98px\) \{\n((?: {4}[^\n]*\n)*?[^\n]*rd-active__carried(?:[^\n]*\n)(?: {4}[^\n]*\n)*)\}/)?.[1];
        expect(narrow).toMatch(/\.rd-active__head, \.rd-active__row > \.rd-bl-row \{[^}]*flex-wrap: wrap/);
        expect(narrow).toMatch(/\.rd-bl-row > \.rd-active__carried \{[^}]*order: 1;[^}]*flex: 1 0 100%/);
    });
});
