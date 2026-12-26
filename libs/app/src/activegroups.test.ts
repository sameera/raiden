// The Active Sprint page's epic groups and the update a collapsed group shows (epic #363, story #385).
import { describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { groupByEpic, pickUpdate, type EpicGroup, type GroupPick } from "./activegroups.ts";
import { NOT_SHOWN, type IssueUpdates, type SprintUpdates, type UpdateEntry } from "./updatesread.ts";

// A small seeded generator, so a failing world can be read again.
function seeded(seed: number): (below: number) => number {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 1103515245 + 12345) % 2147483648;
        return Math.floor((state / 2147483648) * below);
    };
}

const issue = (number: number, extra: Partial<LiveIssue> = {}): LiveIssue => ({
    id: `I_${number}`,
    number,
    title: `Issue ${number}`,
    issueType: null,
    labels: [],
    state: "OPEN",
    repo: "acme/widgets",
    parentId: null,
    inQuery: true,
    ...extra,
});
const isEpic = (i: LiveIssue): boolean => i.issueType === "Epic" || (i.labels ?? []).includes("epic");

// A forest of issues: some are epics, some are in the sprint, and a parent may be of any kind.
function forest(random: (below: number) => number): { sprint: LiveIssue[]; above: LiveIssue[] } {
    const all: LiveIssue[] = [];
    const size: number = 1 + random(12);
    for (let n = 1; n <= size; n++) {
        const epic: boolean = random(3) === 0;
        all.push(issue(n, {
            issueType: epic && random(2) === 0 ? "Epic" : null,
            labels: epic ? ["epic"] : [],
            // A parent of any number, so loops happen too.
            parentId: random(3) === 0 ? null : `I_${1 + random(size)}`,
            state: random(4) === 0 ? "CLOSED" : "OPEN",
            repo: random(5) === 0 ? "acme/gadgets" : "acme/widgets",
        }));
    }
    const sprint: LiveIssue[] = all.filter(() => random(2) === 0);
    return { sprint, above: all.filter((i) => !sprint.includes(i)) };
}

// The first epic above the issue, walked the plain way.
function firstEpic(from: LiveIssue, all: LiveIssue[]): LiveIssue | null {
    const seen: Set<string> = new Set([from.id]);
    let at: LiveIssue | undefined = all.find((i) => i.id === from.parentId);
    while (at && !seen.has(at.id)) {
        if (isEpic(at)) {
            return at;
        }
        seen.add(at.id);
        at = all.find((i) => i.id === at!.parentId);
    }
    return null;
}

describe("epic groups", () => {
    it("orders epic badges while preserving story rank across statuses", () => {
        const epic = (n: number, extra: Partial<LiveIssue> = {}) => issue(n, { issueType: "Epic", ...extra });
        const groups = groupByEpic(
            [epic(1, { state: "CLOSED" }), epic(2), epic(3, { labels: ["in-progress"] }), epic(4, { labels: ["needs-design"] }),
             issue(7, { parentId: "I_5", state: "CLOSED" }), issue(6, { parentId: "I_5" })],
            [epic(5)],
            new Map([["I_2", [{ state: "OPEN", draft: false }]]]),
        );
        expect(groups.map((g) => g.epic?.number)).toEqual([5, 4, 3, 2, 1]);
        expect(groups[0]!.rows.map((i) => i.number)).toEqual([7, 6]);
    });

    it("puts each issue under its first epic, each sprint issue once and nothing else, for any tree (363:G11, 363:G12, 363:G13, 363:G14, 363:G15)", () => {
        for (let seed = 1; seed <= 500; seed++) {
            const { sprint, above } = forest(seeded(seed));
            const all: LiveIssue[] = [...sprint, ...above];
            const groups: EpicGroup[] = groupByEpic(sprint, above);
            const rows: LiveIssue[] = groups.flatMap((g) => g.rows);
            const heads: EpicGroup[] = groups.filter((g) => g.epic !== null);
            const own: string[] = heads.filter((g) => g.inSprint).map((g) => g.epic!.id);
            // An epic in the sprint heads its own group and is never a row.
            expect([...own].sort(), `seed ${seed}`).toEqual(sprint.filter(isEpic).map((i) => i.id).sort());
            expect(rows.map((i) => i.id).sort(), `seed ${seed}`).toEqual(sprint.filter((i) => !isEpic(i)).map((i) => i.id).sort());
            expect(new Set(heads.map((g) => g.epic!.id)).size).toBe(heads.length);
            for (const group of groups) {
                expect(group.inSprint).toBe(group.epic !== null && sprint.some((i) => i.id === group.epic!.id));
                for (const row of group.rows) {
                    expect(group.epic?.id ?? null, `seed ${seed}, issue ${row.number}`).toBe(firstEpic(row, all)?.id ?? null);
                }
                expect(group.rows.map((i) => i.number)).toEqual(group.rows.map((i) => i.number).sort((a, b) => a - b));
                if (!group.inSprint) {
                    expect(group.rows.length).toBeGreaterThan(0);
                }
            }
            const none: number = groups.findIndex((g) => g.epic === null);
            expect(none === -1 || none === groups.length - 1, `seed ${seed}`).toBe(true);
            const numbers = heads.map((g) => g.epic!.number + (g.epic!.state === "CLOSED" ? all.length : 0));
            expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
        }
    });
});

interface Candidate {
    number: number;
    day: string;
    entry: UpdateEntry;
}

describe("the update a collapsed group shows", () => {
    it("is the latest day's, a change first, then the lowest number and name, in any order of rows (363:G23, 363:G24)", () => {
        for (let seed = 1; seed <= 500; seed++) {
            const random = seeded(seed);
            const rows: LiveIssue[] = [3, 1, 4, 5, 9].slice(0, 1 + random(5)).map((n) => issue(n));
            const updates: Map<string, IssueUpdates> = new Map();
            const candidates: Candidate[] = [];
            for (const row of rows) {
                if (random(3) === 0) {
                    continue;
                }
                const day: string = `2026-11-1${random(3)}`;
                const entries: UpdateEntry[] = ["ada", "Bob", "cy"].filter(() => random(2) === 0).map((login) => ({ login, words: "", blocked: false, noChange: random(2) === 0 }));
                if (entries.length === 0) {
                    continue;
                }
                updates.set(row.id, { day, entries, lastChange: { day: "2026-12-31", entries: [{ login: "zed", words: "", blocked: false, noChange: false }] } });
                candidates.push(...entries.map((entry) => ({ number: row.number, day, entry })));
            }
            candidates.sort((a, b) => b.day.localeCompare(a.day) || Number(a.entry.noChange) - Number(b.entry.noChange) || a.number - b.number || a.entry.login.toLowerCase().localeCompare(b.entry.login.toLowerCase()));
            const want: Candidate | undefined = candidates[0];
            const pick: GroupPick | null = pickUpdate(rows, updates);
            expect(pick && { number: pick.issue.number, day: pick.day, entry: pick.entry }, `seed ${seed}`).toEqual(want ?? null);
            expect(pickUpdate([...rows].reverse(), updates)).toEqual(pick);
        }
    });

    it("is picked from the readable rows, as if the refused ones were not there (393:G16)", () => {
        for (let seed = 1; seed <= 500; seed++) {
            const random = seeded(seed);
            const rows: LiveIssue[] = [3, 1, 4, 5, 9].slice(0, 1 + random(5)).map((n) => issue(n));
            const updates: SprintUpdates = new Map();
            for (const row of rows) {
                const kind: number = random(3);
                if (kind === 0) {
                    updates.set(row.id, NOT_SHOWN);
                } else if (kind === 1) {
                    updates.set(row.id, { day: `2026-11-1${random(3)}`, entries: [{ login: "ada", words: "", blocked: false, noChange: random(2) === 0 }] });
                }
            }
            const readable: LiveIssue[] = rows.filter((r) => updates.get(r.id) !== NOT_SHOWN);
            expect(pickUpdate(rows, updates), `seed ${seed}`).toEqual(pickUpdate(readable, updates));
        }
    });
});
