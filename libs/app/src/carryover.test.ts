// Epic #324, story #325: the carry-over band's membership and drop rules. The property tests use a
// seeded generator, as the placement tests do, so a failure can be replayed.
import { describe, expect, it } from "vitest";
import type { Milestone, Sprint } from "./groomingsync.ts";
import { filterEntries, placeSprints, type BandEntry } from "./bands.tsx";
import { buildTree, type LiveIssue } from "./backlogload.ts";
import { carryCount, carryGroups, carryingSprints, dropAllowed } from "./carryover.ts";
import { NO_CHOICES, placement } from "./timelinelogic.ts";

const TODAY = "2026-11-20";
const day = (n: number): string => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const sprint = (i: number, start: number, end: number): Sprint => ({ id: `S${i}`, field: "F", iteration: `i${i}`, name: `Sprint ${i}`, start: day(start), end: day(end), synced: i % 2 === 0 });
const milestone = (n: number, due: number | null, state = "OPEN", closedAt: number | null = null): Milestone => ({
    id: `M${n}`, number: n, title: `M${n}`, due: due === null ? null : `${day(due)}T08:00:00Z`, description: "", state, synced: true,
    ...(state === "CLOSED" && closedAt !== null ? { closed: `${day(closedAt)}T12:00:00` } : {}),
});

function rng(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}
interface World {
    sprints: Sprint[];
    milestones: Milestone[];
    assigned: Map<string, string | null>;
}
function world(seed: number): World {
    const r = rng(seed);
    const sprints = Array.from({ length: Math.floor(r() * 12) }, (_, i) => {
        const start = Math.floor(r() * 120) - 80;
        return sprint(i, start, start + Math.floor(r() * 14));
    });
    const milestones = Array.from({ length: Math.floor(r() * 6) }, (_, i) => {
        const closed = r() < 0.4;
        return milestone(i + 1, r() < 0.15 ? null : Math.floor(r() * 120) - 80, closed ? "CLOSED" : "OPEN", closed ? Math.floor(r() * 120) - 80 : null);
    });
    const assigned = new Map<string, string | null>();
    for (let n = 0; n < Math.floor(r() * 25); n++) {
        assigned.set(`I${n}`, r() < 0.2 || sprints.length === 0 ? null : sprints[Math.floor(r() * sprints.length)]!.id);
    }
    return { sprints, milestones, assigned };
}
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const ids = (out: BandEntry[]): string[] => out.map((e) => (e.kind === "sprint" ? e.sprint.id : `M:${e.milestone.id}`));

describe("carryingSprints", () => {
    it("takes an ended sprint that holds an issue and no other (324:G1, 324:G5)", () => {
        const sprints = [sprint(1, -20, -7), sprint(2, -6, -1), sprint(3, -6, 0), sprint(4, -30, -21)];
        const assigned = new Map<string, string | null>([["a", "S1"], ["b", "S2"], ["c", "S3"], ["d", null]]);
        // S3 ends today, so it stays out.
        expect([...carryingSprints(sprints, assigned, TODAY)].sort()).toEqual(["S1", "S2"]);
    });

    it("never takes a sprint that ends today or later, and takes every ended sprint with an issue (324:G1, 324:G5)", () => {
        for (const seed of SEEDS) {
            const { sprints, assigned } = world(seed);
            const carrying = carryingSprints(sprints, assigned, TODAY);
            for (const s of sprints) {
                const holds = [...assigned.values()].includes(s.id);
                expect(carrying.has(s.id), `seed ${seed} ${s.id}`).toBe(holds && s.end < TODAY);
            }
        }
    });
});

describe("carry-over filtering of the main bands", () => {
    it("with the switch off, a carrying sprint has no band of its own and an ended sprint with no issue keeps its band (324:G2, 324:G4)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, assigned } = world(seed);
            const carrying = carryingSprints(sprints, assigned, TODAY);
            const occupied = new Set([...assigned.values()].filter((b): b is string => b !== null));
            const placed = placeSprints(sprints, milestones, NO_CHOICES);
            const off = { hideCompleted: false, hideEmpty: false };
            const shown = ids(filterEntries(placed, off, TODAY, occupied, null, carrying));
            for (const s of sprints) {
                expect(shown.includes(s.id), `seed ${seed} ${s.id}`).toBe(!carrying.has(s.id));
            }
            const on = { hideCompleted: true, hideEmpty: false };
            const shownOn = ids(filterEntries(placed, on, TODAY, occupied, null, carrying));
            for (const s of sprints) {
                expect(shownOn.includes(s.id), `seed ${seed} ${s.id}`).toBe(s.end >= TODAY);
            }
            expect(ids(filterEntries(placed, off, TODAY, occupied, null))).toEqual(ids(placed));
        }
    });

    it("hides a milestone header whose shown sprints are all carrying (324:G4)", () => {
        const sprints = [sprint(1, -20, -7)];
        const placed = placeSprints(sprints, [milestone(1, -7)], NO_CHOICES);
        const out = filterEntries(placed, { hideCompleted: false, hideEmpty: false }, TODAY, new Set(["S1"]), null, new Set(["S1"]));
        expect(out).toEqual([]);
    });
});

describe("carryGroups", () => {
    it("shows each carrying sprint exactly once, under the Timeline's milestone, closed ones included, with No milestone last (324:G1, 324:G2, 324:G3)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, assigned } = world(seed);
            const carrying = carryingSprints(sprints, assigned, TODAY);
            const groups = carryGroups(sprints, milestones, NO_CHOICES, carrying);
            const listed = groups.flatMap((g) => g.sprints.map((s) => s.id));
            expect([...listed].sort(), `seed ${seed}`).toEqual([...carrying].sort());
            expect(groups.every((g) => g.sprints.length > 0), `seed ${seed}`).toBe(true);
            expect(groups.slice(0, -1).every((g) => g.milestone !== null), `seed ${seed}`).toBe(true);
            if (carrying.size === 0) {
                expect(groups).toEqual([]);
            }
        }
    });

    it("puts each carried sprint under the milestone the Timeline places it under, with no empty group and No milestone last (324:G7, 324:G9)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, assigned } = world(seed);
            const carrying = carryingSprints(sprints, assigned, TODAY);
            const { under } = placement(sprints, milestones, NO_CHOICES, true);
            const groups = carryGroups(sprints, milestones, NO_CHOICES, carrying);
            for (const g of groups) {
                expect(g.sprints.length, `seed ${seed}`).toBeGreaterThan(0);
                for (const s of g.sprints) {
                    const home = g.milestone === null ? null : g.milestone.id;
                    const timeline = [...under.entries()].find(([, list]) => list.some((x) => x.id === s.id))?.[0] ?? null;
                    expect(home, `seed ${seed} ${s.id}`).toBe(timeline);
                }
            }
            const names = groups.map((g) => g.milestone?.id ?? null);
            expect(names.indexOf(null) === -1 || names.indexOf(null) === names.length - 1, `seed ${seed}`).toBe(true);
            expect(new Set(names).size, `seed ${seed}`).toBe(names.length);
        }
    });

    it("keeps a closed milestone's sprints under that milestone (324:G7)", () => {
        const sprints = [sprint(1, -20, -7)];
        const groups = carryGroups(sprints, [milestone(1, -7, "CLOSED", -6), milestone(2, 30)], NO_CHOICES, new Set(["S1"]));
        expect(groups.map((g) => g.milestone?.id ?? null)).toEqual(["M1"]);
    });
});

describe("dropAllowed", () => {
    const ended = sprint(1, -20, -7);
    const open = sprint(2, 0, 13);
    it("refuses a drop onto an ended sprint other than the row's own one, and allows the rest (324:G17, 324:G19)", () => {
        expect(dropAllowed(ended, "S2", TODAY)).toBe(false);
        expect(dropAllowed(ended, null, TODAY)).toBe(false);
        expect(dropAllowed(ended, "S1", TODAY)).toBe(true);
        expect(dropAllowed(open, "S1", TODAY)).toBe(true);
        expect(dropAllowed(open, null, TODAY)).toBe(true);
    });

    it("refuses every drop onto an ended sprint from another band, whatever the data (324:G17)", () => {
        for (const seed of SEEDS) {
            const { sprints } = world(seed);
            for (const s of sprints) {
                for (const from of [null, ...sprints.map((x) => x.id)]) {
                    expect(dropAllowed(s, from, TODAY), `seed ${seed} ${s.id} from ${from}`).toBe(s.end >= TODAY || from === s.id);
                }
            }
        }
    });
});

describe("carryCount", () => {
    const issue = (n: number, title: string, parent: number | null, inQuery = true): LiveIssue => ({
        id: `I${n}`, number: n, title, state: "OPEN", repo: "a/b", parentId: parent === null ? null : `I${parent}`, inQuery,
    });
    const carried = (ids: string[]) => (i: LiveIssue): boolean => i.inQuery && ids.includes(i.id);

    it("counts every carried issue with no filter (324:G13, 324:G15)", () => {
        const tree = buildTree([issue(1, "a", null), issue(2, "b", 1), issue(3, "c", null)]);
        expect(carryCount(tree, "", carried(["I1", "I2", "I3"]))).toBe(3);
        expect(carryCount(tree, "   ", carried(["I1", "I3"]))).toBe(2);
    });

    it("counts matches and their descendants, and leaves out a context parent (324:G15)", () => {
        const tree = buildTree([issue(1, "Parent", null), issue(2, "needle", 1), issue(3, "child", 2), issue(4, "other", 1)]);
        const all = carried(["I1", "I2", "I3", "I4"]);
        // I1 shows only as context; I2 matches and brings I3; I4 does not match.
        expect(carryCount(tree, "needle", all)).toBe(2);
        expect(carryCount(tree, "#2", all)).toBe(2);
        expect(carryCount(tree, "nothing", all)).toBe(0);
    });

    it("equals the carried issues that match or descend from a match, whatever the tree (324:G13, 324:G15)", () => {
        const words = ["red", "green", "blue", "plan"];
        for (const seed of SEEDS) {
            const r = rng(seed);
            const n = Math.floor(r() * 20);
            const issues: LiveIssue[] = [];
            for (let i = 1; i <= n; i++) {
                issues.push(issue(i, `${words[Math.floor(r() * 4)]} ${words[Math.floor(r() * 4)]}`, i > 1 && r() < 0.6 ? 1 + Math.floor(r() * (i - 1)) : null, r() < 0.9));
            }
            const inBand = (i: LiveIssue): boolean => i.inQuery && i.number % 3 !== 0;
            const filter = r() < 0.2 ? "" : words[Math.floor(r() * 4)]!;
            const byId = new Map(issues.map((i) => [i.id, i]));
            const hit = (i: LiveIssue): boolean => filter === "" || i.title.includes(filter);
            const viaMatch = (i: LiveIssue): boolean => {
                for (let at: LiveIssue | undefined = i; at !== undefined; at = at.parentId === null ? undefined : byId.get(at.parentId)) {
                    if (hit(at)) {
                        return true;
                    }
                }
                return false;
            };
            const expected = issues.filter((i) => inBand(i) && viaMatch(i)).length;
            expect(carryCount(buildTree(issues), filter, inBand)).toBe(expected);
            // The filter never raises the count above the unfiltered one.
            expect(carryCount(buildTree(issues), filter, inBand)).toBeLessThanOrEqual(carryCount(buildTree(issues), "", inBand));
        }
    });
});

describe("the band leaves the sprint of each issue alone (324:G18)", () => {
    it("never changes the shown sprint of any issue, whatever the data (324:G18)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, assigned } = world(seed);
            const before = new Map(assigned);
            const carrying = carryingSprints(sprints, assigned, TODAY);
            carryGroups(sprints, milestones, NO_CHOICES, carrying);
            expect(assigned).toEqual(before);
        }
    });
});
