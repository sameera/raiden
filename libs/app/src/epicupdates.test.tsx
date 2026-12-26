// @vitest-environment jsdom
// Every epic heading on Active Sprint shows the epic's latest update (epic #408, story #409). The
// worlds come from a fixed seed, so a failure repeats.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { groupByEpic } from "./activegroups.ts";
import { ActiveList, stale } from "./activelist.tsx";
import { headingsAndIssues, refusedRepos } from "./activesprint.tsx";
import type { LiveIssue } from "./backlogload.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";
import { loadUpdates, NOT_SHOWN, type IssueUpdates, type SprintUpdates } from "./updatesread.ts";

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return Math.floor((state / 2147483648) * below);
    };
}

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW_SPRINT = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const NOW: Date = new Date(2026, 10, 20, 12, 0, 0); // A Friday.
const HOUR: number = 60 * 60 * 1000;

let root: HTMLElement;
let unmount: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    render(null, root);
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});

const live = (number: number, extra: Partial<LiveIssue> = {}): LiveIssue => ({ id: `I_${number}`, number, title: `Issue ${number}`, issueType: null, labels: [], state: "OPEN", repo: "acme/widgets", parentId: null, inQuery: true, ...extra });

interface World {
    issues: LiveIssue[];
    above: LiveIssue[];
    epics: LiveIssue[];
}

// Epics in and out of the sprint, open and closed, over several repositories, each with stories in
// the sprint. An epic outside the sprint may be in a repository that holds no sprint issue.
function sprintWorld(random: Random): World {
    const issues: LiveIssue[] = [];
    const above: LiveIssue[] = [];
    const epics: LiveIssue[] = [];
    const count: number = 1 + random(5);
    for (let at = 0; at < count; at++) {
        const inSprint: boolean = random(2) === 0;
        const epic: LiveIssue = live(at * 100, { issueType: "Epic", repo: `acme/e${random(3)}`, state: random(3) === 0 ? "CLOSED" : "OPEN" });
        (inSprint ? issues : above).push(epic);
        epics.push(epic);
        const stories: number = 1 + random(3);
        for (let n = 1; n <= stories; n++) {
            issues.push(live(at * 100 + n, { parentId: epic.id, repo: `acme/s${random(2)}` }));
        }
    }
    return { issues, above, epics };
}

const savedAt = (ago: number): string => new Date(NOW.getTime() - ago).toISOString();
const update = (words: string, ago: number): IssueUpdates => ({ day: "2026-11-19", entries: [{ login: "ada", words, blocked: false, noChange: false, savedAt: savedAt(ago) }] });

function show(world: World, updates: SprintUpdates | null): void {
    render(<ActiveList issues={world.issues} above={world.above} updates={updates} pulls={new Map()} current={WIDGETS} />, root);
}
const headingUpdate = (epic: LiveIssue): HTMLElement | null => root.querySelector<HTMLElement>(`.rd-active__group[data-epic="${epic.number}"] > .rd-active__own`);

describe("epic headings", () => {
    it("shows the latest update of every heading epic, in the sprint or out of it (408:G1)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const world: World = sprintWorld(seeded(seed));
            show(world, new Map(world.epics.map((epic) => [epic.id, update(`words of ${epic.number}.`, HOUR)])));
            for (const epic of world.epics) {
                expect(headingUpdate(epic)?.textContent, `seed ${seed}, epic ${epic.number}`).toContain(`words of ${epic.number}.`);
                expect(headingUpdate(epic)?.textContent).toContain("ada");
            }
        }
    });

    it("says No updates since with the save time on an open epic after 26 weekday hours, in or out of the sprint (408:G2, 408:G15)", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const ages: Map<string, number> = new Map(world.epics.map((epic) => [epic.id, random(100) * HOUR]));
            show(world, new Map(world.epics.map((epic) => [epic.id, update("words", ages.get(epic.id)!)])));
            for (const epic of world.epics) {
                const late: boolean = epic.state === "OPEN" && stale(NOW.getTime() - ages.get(epic.id)!, NOW.getTime());
                const when: string = new Date(savedAt(ages.get(epic.id)!)).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
                const shown: string = headingUpdate(epic)!.textContent!;
                expect(shown.includes(`No updates since ${when}`), `seed ${seed}, epic ${epic.number}`).toBe(late);
                expect(shown.includes("No updates since")).toBe(late);
            }
        }
    });

    it("says No updates yet on an epic with no saved update, in or out of the sprint (408:G3)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const saved: Set<string> = new Set(world.epics.filter(() => random(2) === 0).map((e) => e.id));
            show(world, new Map([...saved].map((id) => [id, update("words", HOUR)])));
            for (const epic of world.epics) {
                expect(headingUpdate(epic)!.textContent === "No updates yet", `seed ${seed}, epic ${epic.number}`).toBe(!saved.has(epic.id));
            }
        }
    });

    it("says nothing of late or missing updates while they load or after their read failed (408:G16)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const world: World = sprintWorld(seeded(seed));
            show(world, null);
            expect(root.querySelector(".rd-active__own"), `seed ${seed}`).toBeNull();
            expect(root.textContent).not.toContain("No updates");
        }
    });

    it("adds the same picked update of its rows to a collapsed group, whatever the epic's own says (408:G14)", async () => {
        for (let seed = 1; seed <= 50; seed++) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const rows: [string, IssueUpdates][] = world.issues.filter((i) => i.issueType !== "Epic").map((i) => [i.id, update(`row ${i.number}.`, random(48) * HOUR)]);
            const own: [string, IssueUpdates][] = world.epics.map((e) => [e.id, update("the epic's own", HOUR)]);
            const picks = async (updates: SprintUpdates): Promise<string[]> => {
                render(null, root);
                show(world, updates);
                for (const toggle of root.querySelectorAll<HTMLElement>(".rd-lb-toggle")) {
                    await act(() => toggle.click());
                }
                return [...root.querySelectorAll(".rd-active__pick")].map((p) => p.textContent!);
            };
            const without: string[] = await picks(new Map(rows));
            const withOwn: string[] = await picks(new Map([...rows, ...own]));
            expect(without.length, `seed ${seed}`).toBe(world.epics.length);
            expect(withOwn).toEqual(without);
            expect(root.querySelectorAll(".rd-active__own")).toHaveLength(world.epics.length);
        }
    });
});

const NOT_MEMBER: GitHubResult = { ok: false, kind: "permission", reason: "not-a-member" };
const answered = (request: GitHubRequest): GitHubResult => {
    const ids: string[] = (request.body as { issues: string[] }).issues;
    return { ok: true, status: 200, body: { issues: ids.map((id) => ({ issue: id, day: "2026-11-19", entries: [{ login: "ada", words: id, blocked: false, noChange: false }] })) } };
};
const repoOf = (request: GitHubRequest): string => {
    const { owner, name } = request.body as { owner: string; name: string };
    return `${owner}/${name}`;
};

describe("the updates read of a sprint and its outside epics", () => {
    it("asks for the sprint's issues and each heading epic once, and for no other issue (408:G1)", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const world: World = sprintWorld(seeded(seed));
            const unrelated: LiveIssue = live(9999, { issueType: "Initiative" });
            const asked: string[] = headingsAndIssues(world.issues, [...world.above, unrelated]).map((i) => i.id);
            expect([...asked].sort(), `seed ${seed}`).toEqual([...world.issues, ...world.above].map((i) => i.id).sort());
            expect(groupByEpic(world.issues, world.above).every((g) => asked.includes(g.epic!.id))).toBe(true);
        }
    });

    it("marks an epic of a refused repository and names that repository, with or without a sprint issue in it (408:G4)", async () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const read: LiveIssue[] = headingsAndIssues(world.issues, world.above);
            const refused: Set<string> = new Set([...new Set(read.map((i) => i.repo))].filter(() => random(2) === 0));
            const got: SprintUpdates | null = await loadUpdates({ request: async (r) => (refused.has(repoOf(r)) ? NOT_MEMBER : answered(r)) }, read, "2026-11-20");
            expect(refusedRepos(read, got).sort(), `seed ${seed}`).toEqual([...refused].sort());
            show(world, got);
            for (const epic of world.epics) {
                expect(headingUpdate(epic)!.textContent === "Updates are not shown", `seed ${seed}, epic ${epic.number}`).toBe(refused.has(epic.repo));
                expect(got!.get(epic.id) === NOT_SHOWN).toBe(refused.has(epic.repo));
            }
        }
    });

    it("answers no update when the read of an epic's repository fails for another reason (408:G5)", async () => {
        const failures: GitHubResult[] = [{ ok: false, kind: "network" }, { ok: false, kind: "rate-limit" }, { ok: false, kind: "permission" }, { ok: true, status: 200, body: {} }];
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const read: LiveIssue[] = headingsAndIssues(world.issues, world.above);
            const broken: string = world.epics[random(world.epics.length)]!.repo;
            const failure: GitHubResult = failures[random(failures.length)]!;
            const got: SprintUpdates | null = await loadUpdates({ request: async (r) => (repoOf(r) === broken ? failure : answered(r)) }, read, "2026-11-20");
            expect(got, `seed ${seed}`).toBeNull();
        }
    });
});

// The page, with a story in this repository under an open epic of another one, outside the sprint.
describe("the page with an epic outside the sprint", () => {
    const EPIC: FakeIssue = { number: 5, iteration: null, issueType: "Epic", repo: "acme/gadgets" };
    const world = (extra: Partial<FakeWorld> = {}): FakeWorld => ({ linked: true, sprints: [NOW_SPRINT], issues: [EPIC, { number: 11, iteration: 1, parent: 5 }], ...extra });
    const said: FakeUpdates = { day: "2026-11-19", entries: [{ login: "ada", words: "epic words", savedAt: new Date(2026, 10, 18, 9, 15).toISOString() }] };

    const settle = async (): Promise<void> => {
        for (let i = 0; i < 16; i++) {
            await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
        }
    };
    const click = async (label: string): Promise<void> => {
        await act(() => [...root.querySelectorAll<HTMLElement>("button, .rd-nav-item")].find((b) => b.textContent === label || b.getAttribute("aria-label") === label)!.click());
        await settle();
    };
    async function open(gateway: FakeSprintGitHub): Promise<void> {
        const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };
        const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
        await act(async () => {
            unmount = await mountApp(root, { prefs, signIn, gateway, repo: createRepoStore(WIDGETS) });
        });
        await settle();
        await click("Active Sprint");
    }
    const own = (): string => root.querySelector(".rd-active__group[data-epic=\"5\"] > .rd-active__own")?.textContent ?? "";
    const notes = (): string[] => [...root.querySelectorAll(".rd-active [role=\"note\"]")].map((n) => n.textContent!);

    it("shows its late update with the save time (408:G1, 408:G2)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 5: said } })));
        expect(own()).toContain("epic words");
        expect(own()).toContain("No updates since Nov 18, 9:15 AM");
    });

    it("says No updates yet after a successful read (408:G3)", async () => {
        await open(fakeSprintGitHub(world()));
        expect(own()).toBe("No updates yet");
    });

    it("says Updates are not shown and names its repository, which holds no sprint issue (408:G4)", async () => {
        await open(fakeSprintGitHub(world({ updates: { 5: said }, notMemberOf: ["acme/gadgets"] })));
        expect(own()).toBe("Updates are not shown");
        expect(notes()).toEqual([`Updates from acme/gadgets are not shown. ${NOT_A_MEMBER}`]);
    });

    it("shows no update or message anywhere when its repository's read fails, and Try again reads them again (408:G5, 408:G16)", async () => {
        let broken: boolean = true;
        await open(fakeSprintGitHub(world({ updates: { 5: said }, fail: (r, operation) => (broken && operation === "/updates/read" && repoOf(r) === "acme/gadgets" ? { ok: false, kind: "network" } : undefined) })));
        expect(root.textContent).toContain("The updates are missing");
        expect(root.textContent).not.toContain("No updates");
        expect(root.querySelector(".rd-active__own")).toBeNull();
        broken = false;
        await click("Try again");
        expect(own()).toContain("epic words");
    });
});
