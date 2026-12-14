// Story #316 (epic #311): the Timeline groups sprints by the lead's saved choices. One block for
// each run of neighbouring sprints, and every milestone still accounted for once or more.
import { describe, expect, it } from "vitest";
import type { Milestone, Sprint } from "./groomingsync.ts";
import { blockShading, dayNumber, layout, narrowList, placement, statuses, type Choices, type Layout } from "./timelinelogic.ts";
import { currentSprint } from "./progress.ts";

const day = (n: number): string => new Date((dayNumber("2026-01-01") + n) * 86_400_000).toISOString().slice(0, 10);
const sprint = (i: number, start: number, len: number = 14): Sprint => ({ id: `S${i}`, field: "F", iteration: `i${i}`, name: `Sprint ${i}`, start: day(start), end: day(start + len - 1), synced: true });
const milestone = (n: number, due: number | null, state: string = "OPEN", closedAt: number | null = null): Milestone => ({
    id: `M${n}`,
    number: n,
    title: `M${n}`,
    due: due === null ? null : `${day(due)}T08:00:00Z`,
    description: "",
    state,
    synced: true,
    ...(state === "CLOSED" && closedAt !== null ? { closed: `${day(closedAt)}T12:00:00` } : {}),
});

function rng(seed: number): () => number {
    let s: number = seed;
    return (): number => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}

interface World {
    sprints: Sprint[];
    milestones: Milestone[];
    choices: Choices;
    today: string;
}

// Random sprints, milestones and saved choices, some naming a milestone that is closed, undated or gone.
function world(seed: number): World {
    const r: () => number = rng(seed);
    const sprints: Sprint[] = Array.from({ length: Math.floor(r() * 14) }, (_, i) => sprint(i, Math.floor(r() * 200) - 20, 1 + Math.floor(r() * 20)));
    const milestones: Milestone[] = Array.from({ length: Math.floor(r() * 7) }, (_, i) => {
        const closed: boolean = r() < 0.3;
        return milestone(i + 1, r() < 0.2 ? null : Math.floor(r() * 220) - 20, closed ? "CLOSED" : "OPEN", closed ? Math.floor(r() * 220) - 20 : null);
    });
    const choices: Choices = new Map();
    for (const s of sprints) {
        const roll: number = r();
        if (roll < 0.45) {
            choices.set(s.id, `M${1 + Math.floor(r() * 8)}`);
        } else if (roll < 0.6) {
            choices.set(s.id, null);
        }
    }
    return { sprints, milestones, choices, today: day(Math.floor(r() * 220) - 20) };
}
const SEEDS: number[] = Array.from({ length: 300 }, (_, i) => i + 1);

// Who owns each sprint under the placement rule: a milestone id, or null for "No milestone".
function owners(sprints: Sprint[], milestones: Milestone[], choices: Choices): Map<string, string | null> {
    const p = placement(sprints, milestones, choices, true);
    const out: Map<string, string | null> = new Map(p.loose.map((s) => [s.id, null]));
    p.under.forEach((list, id) => list.forEach((s) => out.set(s.id, id)));
    return out;
}

describe("the Timeline's blocks follow the lead's assignment", () => {
    it("draws every sprint directly under a block with its own milestone's title, or under a No milestone block, and under no other title (311:G28)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices, today } = world(seed);
            for (const show of [false, true]) {
                const lay: Layout = layout(sprints, milestones, today, currentSprint(sprints, today), show, choices);
                const owner = owners(sprints, milestones, choices);
                const covered: Map<string, string | null> = new Map();
                for (const b of lay.blocks) {
                    for (let c = b.first; c <= b.last; c++) {
                        const id: string = lay.range[c]!.id;
                        expect(covered.has(id), `seed ${seed}: column ${c} in two blocks`).toBe(false);
                        covered.set(id, b.milestone.id);
                        expect(owner.get(id), `seed ${seed}: ${id} under another title`).toBe(b.milestone.id);
                    }
                }
                for (const run of lay.noMilestone) {
                    for (let c = run.first; c <= run.last; c++) {
                        const id: string = lay.range[c]!.id;
                        expect(covered.has(id), `seed ${seed}: column ${c} in two blocks`).toBe(false);
                        covered.set(id, null);
                        expect(owner.get(id), `seed ${seed}: ${id} under a title and No milestone`).toBe(null);
                    }
                }
                // A column with no block is a sprint hidden under a delivered milestone.
                for (const s of lay.range) {
                    expect(covered.has(s.id) || lay.hidden.has(s.id), `seed ${seed}: ${s.id} has no block`).toBe(true);
                }
            }
        }
    });

    it("breaks a run at a column whose sprint belongs elsewhere, and at one hidden under a delivered milestone (311:G28)", () => {
        const sprints: Sprint[] = [sprint(1, 0), sprint(2, 14), sprint(3, 28), sprint(4, 42)];
        const ms: Milestone[] = [milestone(1, 70), milestone(2, 90)];
        const lay: Layout = layout(sprints, ms, day(15), sprints[1]!, false, new Map([["S2", "M2"]]));
        expect(lay.blocks.map((b) => `${b.milestone.id}:${b.first}-${b.last}`)).toEqual(["M1:0-0", "M2:1-1", "M1:2-3"]);
        const delivered: Milestone[] = [milestone(1, 70), milestone(2, 90), milestone(3, 100, "CLOSED", 40)];
        const hidden: Layout = layout(sprints, delivered, day(15), sprints[1]!, false, new Map([["S2", "M3"]]));
        expect(hidden.blocks.map((b) => `${b.milestone.id}:${b.first}-${b.last}`)).toEqual(["M1:0-0", "M1:2-3"]);
        expect([...hidden.hidden]).toEqual(["S2"]);
    });

    it("draws No milestone as one block for each run of removed sprints (311:G28)", () => {
        const sprints: Sprint[] = [sprint(1, 0), sprint(2, 14), sprint(3, 28)];
        const lay: Layout = layout(sprints, [milestone(1, 70)], day(1), sprints[0]!, false, new Map([["S1", null], ["S3", null]]));
        expect(lay.noMilestone).toEqual([{ first: 0, last: 0 }, { first: 2, last: 2 }]);
        expect(lay.blocks.map((b) => `${b.first}-${b.last}`)).toEqual(["1-1"]);
    });

    it("shows every open milestone with a due date as at least one block or in the list below the axis, never both, and once in the narrow list (311:G29)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices, today } = world(seed);
            const cur: Sprint | null = currentSprint(sprints, today);
            const lay: Layout = layout(sprints, milestones, today, cur, false, choices);
            const list = narrowList(sprints, milestones, today, cur, choices);
            const expected: string[] = milestones.filter((m) => m.state !== "CLOSED" && m.due !== null).map((m) => m.id).sort();
            const blocked: Set<string> = new Set(lay.blocks.filter((b) => b.milestone.state !== "CLOSED").map((b) => b.milestone.id));
            const off: string[] = lay.offAxis.map((o) => o.milestone.id);
            expect([...new Set([...blocked, ...off])].sort(), `seed ${seed}`).toEqual(expected);
            expect(off.filter((id) => blocked.has(id)), `seed ${seed}: in both`).toEqual([]);
            expect(new Set(off).size, `seed ${seed}`).toBe(off.length);
            expect(list.milestones.map((m) => m.milestone.id).sort(), `seed ${seed}`).toEqual(expected);
        }
    });

    it("gives every block of one milestone the same status and the same total sprint count, with the lead's sprints counted (311:G30)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices, today } = world(seed);
            const cur: Sprint | null = currentSprint(sprints, today);
            const place = placement(sprints, milestones, choices, true);
            const status = statuses(place, today, cur);
            const lay: Layout = layout(sprints, milestones, today, cur, true, choices);
            for (const b of lay.blocks) {
                expect(status.get(b.milestone.id), `seed ${seed}`).toBeDefined();
                expect(place.under.get(b.milestone.id)!.length, `seed ${seed}`).toBeGreaterThan(0);
            }
            // The current sprint under a milestone puts that milestone in progress, however far apart its blocks are.
            for (const [id, st] of status) {
                const holdsCurrent: boolean = cur !== null && place.under.get(id)!.some((s) => s.id === cur.id);
                const due: string = place.dated.find((d) => d.milestone.id === id)!.due;
                if (holdsCurrent && st.kind !== "delivered" && today <= due) {
                    expect(st.kind, `seed ${seed}`).toBe("in-progress");
                }
            }
        }
    });

    it("never shades elapsed or overdue time outside its block, including when the milestone was due before the block's first sprint starts (311:G31)", () => {
        const r: () => number = rng(7);
        for (let i = 0; i < 2000; i++) {
            const first: number = Math.floor(r() * 8);
            const last: number = first + Math.floor(r() * 4);
            const dueAt: number = r() * 14 - 2;
            const at: number = r() * 14 - 2;
            for (const kind of ["overdue", "in-progress", "next", "planned"] as const) {
                const s = blockShading(first, last, dueAt, at, kind);
                expect(s.elapsed).toBeGreaterThanOrEqual(0);
                expect(s.elapsed).toBeLessThanOrEqual(1);
                if (s.over !== null) {
                    expect(s.over.left).toBeGreaterThanOrEqual(0);
                    expect(s.over.width).toBeGreaterThan(0);
                    expect(s.over.left + s.over.width).toBeLessThanOrEqual(1 + 1e-9);
                }
            }
        }
        // Due two columns before the block starts, and today inside it: the whole stretch up to today is overdue.
        const s = blockShading(4, 6, 1, 5, "overdue");
        expect(s.elapsed).toBe(0);
        expect(s.over).toEqual({ left: 0, width: 1 / 3 });
        // Today before the block starts shades nothing.
        expect(blockShading(4, 6, 1, 3, "overdue")).toEqual({ elapsed: 0, over: null });
    });

    it("moves no sprint when the delivered switch changes, with or without the lead's choices (311:G36)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices, today } = world(seed);
            const cur: Sprint | null = currentSprint(sprints, today);
            const off: Layout = layout(sprints, milestones, today, cur, false, choices);
            const on: Layout = layout(sprints, milestones, today, cur, true, choices);
            const owner = owners(sprints, milestones, choices);
            for (const b of off.blocks) {
                expect(on.blocks.some((x) => x.milestone.id === b.milestone.id && x.first === b.first && x.last === b.last), `seed ${seed}`).toBe(true);
            }
            for (const lay of [off, on]) {
                for (const b of lay.blocks) {
                    for (let c = b.first; c <= b.last; c++) {
                        expect(owner.get(lay.range[c]!.id), `seed ${seed}`).toBe(b.milestone.id);
                    }
                }
            }
            expect(on.noMilestone, `seed ${seed}`).toEqual(off.noMilestone);
        }
    });
});
