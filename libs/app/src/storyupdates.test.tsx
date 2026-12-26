// @vitest-environment jsdom
// Stories under an epic no longer ask for an update (epic #408, story #410). The worlds come from a
// fixed seed, so a failure repeats.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveList, stale } from "./activelist.tsx";
import { headingsAndIssues } from "./activesprint.tsx";
import type { LiveIssue } from "./backlogload.ts";
import type { Sprint } from "./groomingsync.ts";
import { dayList, weekdays, type HistoryUpdate } from "./history.ts";
import { HistoryPanel } from "./historytab.tsx";
import type { Repo } from "./repo.tsx";
import { NOT_SHOWN, type IssueUpdates, type SprintUpdates } from "./updatesread.ts";

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return Math.floor((state / 2147483648) * below);
    };
}

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const NOW: Date = new Date(2026, 10, 20, 12, 0, 0); // A Friday.
const HOUR: number = 60 * 60 * 1000;
const SEEDS: number[] = Array.from({ length: 40 }, (_, i) => i + 1);

let root: HTMLElement;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    render(null, root);
    root.remove();
    vi.useRealTimers();
});

const live = (number: number, extra: Partial<LiveIssue> = {}): LiveIssue => ({ id: `I_${number}`, number, title: `Issue ${number}`, issueType: null, labels: [], state: "OPEN", repo: "acme/widgets", parentId: null, inQuery: true, ...extra });

interface World {
    issues: LiveIssue[];
    above: LiveIssue[];
    // Rows of an epic's group.
    under: LiveIssue[];
    // Issues with no epic above them.
    loose: LiveIssue[];
    // Initiatives in the sprint, and those above an epic but outside the sprint.
    initiatives: LiveIssue[];
    outsideInitiatives: LiveIssue[];
}

// Epics in and out of the sprint with rows of several types, issues with no epic, and initiatives
// in and out of the sprint above some of the epics.
function sprintWorld(random: Random): World {
    const world: World = { issues: [], above: [], under: [], loose: [], initiatives: [], outsideInitiatives: [] };
    const state = (): "OPEN" | "CLOSED" => (random(3) === 0 ? "CLOSED" : "OPEN");
    const types: (string | null)[] = [null, "Story", "Bug", "Task"];
    const epics: number = 1 + random(4);
    for (let at = 1; at <= epics; at++) {
        let parentId: string | null = null;
        if (random(2) === 0) {
            const initiative: LiveIssue = live(at * 100 + 90, { issueType: "Initiative", state: state() });
            const inSprint: boolean = random(2) === 0;
            (inSprint ? world.issues : world.above).push(initiative);
            (inSprint ? world.initiatives : world.outsideInitiatives).push(initiative);
            parentId = initiative.id;
        }
        const epic: LiveIssue = live(at * 100, { issueType: "Epic", state: state(), parentId });
        (random(2) === 0 ? world.issues : world.above).push(epic);
        const rows: number = 1 + random(4);
        for (let n = 1; n <= rows; n++) {
            const row: LiveIssue = live(at * 100 + n, { parentId: epic.id, issueType: types[random(types.length)]!, state: state() });
            world.issues.push(row);
            world.under.push(row);
        }
    }
    const loose: number = 1 + random(3);
    for (let n = 1; n <= loose; n++) {
        const issue: LiveIssue = live(n, { state: state() });
        world.issues.push(issue);
        world.loose.push(issue);
    }
    return world;
}

const savedAt = (ago: number): string => new Date(NOW.getTime() - ago).toISOString();
const update = (words: string, ago: number, noChange: boolean = false): IssueUpdates => ({ day: "2026-11-19", entries: [{ login: "ada", words, blocked: false, noChange, savedAt: savedAt(ago) }] });
const label = (ago: number): string => new Date(savedAt(ago)).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function show(world: World, updates: SprintUpdates): void {
    render(<ActiveList issues={world.issues} above={world.above} updates={updates} pulls={new Map()} current={WIDGETS} />, root);
}
const rowOf = (issue: LiveIssue): HTMLElement => root.querySelector<HTMLElement>(`.rd-lb-row[data-num="${issue.number}"]`)!;
const rowText = (issue: LiveIssue): string => rowOf(issue).querySelector(".rd-active__update")?.textContent ?? "";
// Every initiative here is above an epic, so it shows as that epic group's header.
const headerOf = (initiative: LiveIssue): HTMLElement =>
    [...root.querySelectorAll<HTMLElement>(".rd-lb-head")].find((h) => h.querySelector(".rd-lb-crumb")!.textContent!.includes(`#${initiative.number}`))!;
const collapseAll = async (): Promise<void> => {
    for (const toggle of root.querySelectorAll<HTMLElement>(".rd-lb-toggle[aria-expanded=\"true\"]")) {
        await act(() => toggle.click());
    }
};

describe("an issue under an epic", () => {
    it("says nothing about updates when none is saved (408:G6)", () => {
        for (const seed of SEEDS) {
            const world: World = sprintWorld(seeded(seed));
            show(world, new Map());
            for (const row of world.under) {
                expect(rowText(row), `seed ${seed}, issue ${row.number}`).toBe("");
                expect(rowOf(row).textContent).not.toMatch(/update/i);
            }
        }
    });

    it("shows an old update with its save time and neither No updates since nor Last update (408:G7)", () => {
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const ages: Map<string, number> = new Map(world.under.map((row) => [row.id, random(300) * HOUR]));
            show(world, new Map(world.under.map((row) => [row.id, update(`words of ${row.number}.`, ages.get(row.id)!)])));
            for (const row of world.under) {
                const shown: string = rowText(row);
                expect(shown, `seed ${seed}, issue ${row.number}`).toContain(`words of ${row.number}.`);
                expect(shown).toContain(label(ages.get(row.id)!));
                expect(shown).not.toContain("No updates since");
                expect(shown).not.toContain("Last update");
            }
        }
    });

    it("keeps Last change and No change has been reported, which describe a saved update (408:G7)", () => {
        const world: World = sprintWorld(seeded(1));
        const [first, second] = [world.under[0]!, world.loose[0]!];
        show(world, new Map([[first.id, update("", 100 * HOUR, true)], [second.id, update("", HOUR, true)]]));
        expect(rowText(first)).toContain("No change has been reported");
        show(world, new Map([[first.id, { ...(update("", 100 * HOUR, true) as IssueUpdates), lastChange: { day: "2026-11-10", entries: [{ login: "bob", words: "Built it", blocked: false, noChange: false }] } }]]));
        expect(rowText(first)).toContain("Last change");
        expect(rowText(first)).toContain("Built it");
    });

    it("says Updates are not shown when its repository refuses the lead (408:G8)", () => {
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const refused: Set<string> = new Set(world.under.filter(() => random(2) === 0).map((r) => r.id));
            show(world, new Map([...refused].map((id) => [id, NOT_SHOWN])));
            for (const row of world.under) {
                expect(rowText(row), `seed ${seed}, issue ${row.number}`).toBe(refused.has(row.id) ? "Updates are not shown" : "");
            }
        }
    });
});

describe("a collapsed epic group", () => {
    it("shows the epic's own update and says nothing about rows with no update (408:G9)", async () => {
        for (const seed of SEEDS) {
            const world: World = sprintWorld(seeded(seed));
            const own: SprintUpdates = new Map([...world.issues, ...world.above].filter((i) => i.issueType === "Epic").map((e) => [e.id, update(`own of ${e.number}.`, HOUR)]));
            render(null, root);
            show(world, own);
            await collapseAll();
            expect(root.querySelector(".rd-active__pick")?.textContent ?? "", `seed ${seed}`).toBe("");
            for (const group of root.querySelectorAll<HTMLElement>(".rd-active__group:not([data-epic=\"none\"])")) {
                if (group.querySelector(".rd-lb-toggle")) {
                    expect(group.querySelector(":scope > .rd-active__own")!.textContent).toContain(`own of ${group.dataset.epic}.`);
                    expect(group.querySelector(".rd-lb-row")).toBeNull();
                }
            }
        }
    });

    it("still says Updates are not shown when a row's updates are refused (408:G8)", async () => {
        const world: World = sprintWorld(seeded(3));
        show(world, new Map(world.under.map((row) => [row.id, NOT_SHOWN])));
        await collapseAll();
        const picks: string[] = [...root.querySelectorAll(".rd-active__pick")].map((p) => p.textContent!);
        expect(picks.length).toBeGreaterThan(0);
        expect(new Set(picks)).toEqual(new Set(["Updates are not shown"]));
    });
});

// The late and missing messages of an issue that is still asked for updates.
function expectAsked(shown: string, issue: LiveIssue, ago: number | undefined, where: string): void {
    if (ago === undefined) {
        expect(shown, where).toContain("No updates yet");
        return;
    }
    const late: boolean = issue.state === "OPEN" && stale(NOW.getTime() - ago, NOW.getTime());
    expect(shown.includes(`No updates since ${label(ago)}`), where).toBe(late);
    expect(shown.includes("Last update"), where).toBe(late);
    expect(shown).not.toContain("No updates yet");
}

const someAges = (issues: LiveIssue[], random: Random): Map<string, number> => new Map(issues.filter(() => random(3) !== 0).map((i) => [i.id, random(300) * HOUR]));
const saidAt = (ages: Map<string, number>): SprintUpdates => new Map([...ages].map(([id, ago]) => [id, update("words", ago)]));

describe("an issue with no epic", () => {
    it("says No updates yet or No updates since as before, and never late once closed (408:G10, 408:G15)", () => {
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const ages: Map<string, number> = someAges(world.loose, random);
            show(world, saidAt(ages));
            for (const issue of world.loose) {
                expectAsked(rowText(issue), issue, ages.get(issue.id), `seed ${seed}, issue ${issue.number}`);
            }
        }
    });
});

describe("an initiative", () => {
    it("shows its updates and both messages when it is in the sprint (408:G11)", () => {
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const world: World = sprintWorld(random);
            const ages: Map<string, number> = someAges(world.initiatives, random);
            show(world, saidAt(ages));
            for (const initiative of world.initiatives) {
                expectAsked(headerOf(initiative).textContent!, initiative, ages.get(initiative.id), `seed ${seed}, initiative ${initiative.number}`);
            }
        }
    });

    it("outside the sprint is not read and shows no updates (408:G11)", () => {
        for (const seed of SEEDS) {
            const world: World = sprintWorld(seeded(seed));
            const read: string[] = headingsAndIssues(world.issues, world.above).map((i) => i.id);
            show(world, new Map(world.outsideInitiatives.map((i) => [i.id, update("unread words", HOUR)])));
            for (const initiative of world.outsideInitiatives) {
                expect(read, `seed ${seed}`).not.toContain(initiative.id);
                expect(headerOf(initiative).textContent).not.toMatch(/unread words|update/);
            }
        }
    });
});

describe("the History tab", () => {
    it("still lists No update days and says No updates yet for any story (408:G13)", () => {
        const sprint: Sprint = { id: "s1", field: "f", iteration: "i1", name: "Sprint 1", start: "2026-11-16", end: "2026-11-29", synced: true };
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const days: string[] = weekdays({ from: sprint.start, to: "2026-11-20" });
            const updates: HistoryUpdate[] = days.filter(() => random(3) === 0).map((day) => ({ day, engineer: 1, login: "ada", words: "words", nextStep: "", eta: "", blocked: false, noChange: false }));
            render(<HistoryPanel view={{ today: "2026-11-20", read: { ok: true, updates } }} closedOn={null} placement={{ answer: { status: "sprint", name: sprint.name }, band: sprint.id, sprints: [sprint] }} epic={false} onRetry={() => undefined} />, root);
            const quiet: number = [...root.querySelectorAll(".rd-history__note")].filter((n) => n.textContent === "No update").length;
            expect(quiet, `seed ${seed}`).toBe(days.length - updates.length);
            expect(root.querySelector(".rd-issue-sheet__empty")?.textContent === "No updates yet").toBe(updates.length === 0);
            expect(root.querySelectorAll(".rd-history__day")).toHaveLength(dayList(updates, "2026-11-20", { from: sprint.start, to: "2026-11-20" }).length);
        }
    });
});
