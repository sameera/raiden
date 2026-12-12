// Story #273 (epic #264): the Timeline's placement, axis, today line and status rules.
import { describe, expect, it } from "vitest";
import type { Milestone, Sprint } from "./groomingsync.ts";
import { placeSprints } from "./bands.tsx";
import { axisRange, dayNumber, focusOrder, layout, milestoneCard, sprintCard, placement, sprintBlock, statuses, todayColumn, type Status } from "./timelinelogic.ts";
import { currentSprint } from "./progress.ts";

const day = (n: number): string => new Date((dayNumber("2026-01-01") + n) * 86_400_000).toISOString().slice(0, 10);
const sprint = (i: number, start: number, len = 14): Sprint => ({ id: `S${i}`, field: "F", iteration: `i${i}`, name: `Sprint ${i}`, start: day(start), end: day(start + len - 1), synced: true });
const milestone = (n: number, due: number | null, state = "OPEN"): Milestone => ({
    id: `M${n}`, number: n, title: `M${n}`, due: due === null ? null : `${day(due)}T08:00:00Z`, description: "", state, synced: true,
});

// A small seeded generator, so a failure can be replayed.
function rng(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
    };
}
function world(seed: number): { sprints: Sprint[]; milestones: Milestone[]; today: string } {
    const r = rng(seed);
    const count = Math.floor(r() * 14);
    const sprints = Array.from({ length: count }, (_, i) => sprint(i, Math.floor(r() * 200) - 20, 1 + Math.floor(r() * 20)));
    const milestones = Array.from({ length: Math.floor(r() * 7) }, (_, i) => milestone(i + 1, r() < 0.2 ? null : Math.floor(r() * 220) - 20, r() < 0.3 ? "CLOSED" : "OPEN"));
    return { sprints, milestones, today: day(Math.floor(r() * 220) - 20) };
}
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe("placement (264:G8, 264:G10)", () => {
    it("puts a sprint under the open milestone with the earliest due date on or after its start (264:G8)", () => {
        const p = placement([sprint(1, 0), sprint(2, 14), sprint(3, 40)], [milestone(2, 20), milestone(1, 20), milestone(3, 60), milestone(4, 5, "CLOSED")]);
        expect(p.under.get("M1")!.map((s) => s.id)).toEqual(["S1", "S2"]);
        expect(p.under.get("M3")!.map((s) => s.id)).toEqual(["S3"]);
        expect(p.loose).toEqual([]);
    });

    it("is the placement Grooming uses, for any sprints and milestones (264:G8, 264:G30)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = world(seed);
            const p = placement(sprints, milestones);
            const grooming = new Map<string, string | null>();
            for (const e of placeSprints(sprints, milestones)) {
                if (e.kind === "sprint") {
                    grooming.set(e.sprint.id, e.milestone?.id ?? null);
                }
            }
            const timeline = new Map<string, string | null>(p.loose.map((s) => [s.id, null]));
            p.under.forEach((list, id) => list.forEach((s) => timeline.set(s.id, id)));
            expect(timeline, `seed ${seed}`).toEqual(grooming);
            for (const m of milestones.filter((x) => x.state === "CLOSED")) {
                expect(p.under.has(m.id), `seed ${seed}`).toBe(false);
            }
        }
    });

    it("puts each sprint under at most one milestone, in adjacent columns (264:G10)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = world(seed);
            const p = placement(sprints, milestones);
            const order = [...sprints].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
            const owner = (s: Sprint): string | null => [...p.under].find(([, l]) => l.includes(s))?.[0] ?? null;
            const seen = order.map(owner);
            expect([...p.under.values()].flat().length + p.loose.length, `seed ${seed}`).toBe(sprints.length);
            for (const id of p.under.keys()) {
                const at = seen.flatMap((x, i) => (x === id ? [i] : []));
                if (at.length > 0) {
                    expect(at[at.length - 1]! - at[0]! + 1, `seed ${seed}`).toBe(at.length);
                }
            }
        }
    });
});

describe("axis (264:G13, 264:G14)", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => sprint(i, i * 14));

    it("shows three sprints before the current sprint, it, and five after (264:G13)", () => {
        const today = day(5 * 14 + 2);
        const cur = currentSprint(eleven, today);
        expect(axisRange(eleven, today, cur).map((s) => s.id)).toEqual(["S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10"]);
    });

    it("anchors on the next sprint between sprints and on the last sprint after the end (264:G13)", () => {
        const gap = [sprint(0, 0, 7), sprint(1, 20, 7)];
        expect(axisRange(gap, day(10), null).map((s) => s.id)).toEqual(["S0", "S1"]);
        const past = Array.from({ length: 12 }, (_, i) => sprint(i, i * 14));
        expect(axisRange(past, day(400), null).map((s) => s.id)).toEqual(["S8", "S9", "S10", "S11"]);
    });

    it("never shows more than nine columns, in start order, around the anchor, for any sprints (264:G13)", () => {
        for (const seed of SEEDS) {
            const { sprints, today } = world(seed);
            const cur = currentSprint(sprints, today);
            const range = axisRange(sprints, today, cur);
            expect(range.length, `seed ${seed}`).toBeLessThanOrEqual(9);
            expect(range.length, `seed ${seed}`).toBe(Math.min(sprints.length, range.length));
            const starts = range.map((s) => s.start);
            expect(starts, `seed ${seed}`).toEqual([...starts].sort());
            if (sprints.length > 0) {
                const sorted = [...sprints].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
                const anchor = cur ?? sorted.find((s) => s.start > today) ?? sorted[sorted.length - 1]!;
                const at = range.findIndex((s) => s.id === anchor.id);
                expect(at, `seed ${seed}`).toBeGreaterThanOrEqual(0);
                expect(at, `seed ${seed}`).toBeLessThanOrEqual(3);
                expect(range.length - 1 - at, `seed ${seed}`).toBeLessThanOrEqual(5);
            }
        }
    });

    it("puts the today line inside the current column at today's share of its days (264:G14)", () => {
        const range = [sprint(0, 0, 10), sprint(1, 10, 10)];
        expect(todayColumn(range, day(0), range[0]!)).toBe(0);
        expect(todayColumn(range, day(5), range[0]!)).toBe(0.5);
        expect(todayColumn(range, day(12), range[1]!)).toBe(1.2);
    });

    it("puts the line at the left edge of the first column after today, else at the right end (264:G14)", () => {
        const range = [sprint(0, 0, 5), sprint(1, 20, 5)];
        expect(todayColumn(range, day(10), null)).toBe(1);
        expect(todayColumn(range, day(40), null)).toBe(2);
    });

    it("keeps the line within the axis for any sprints (264:G14)", () => {
        for (const seed of SEEDS) {
            const { sprints, today } = world(seed);
            const cur = currentSprint(sprints, today);
            const range = axisRange(sprints, today, cur);
            const at = todayColumn(range, today, cur);
            expect(at, `seed ${seed}`).toBeGreaterThanOrEqual(0);
            expect(at, `seed ${seed}`).toBeLessThanOrEqual(range.length);
        }
    });
});

describe("milestone status (264:G16)", () => {
    const sprints = [sprint(0, 0), sprint(1, 14), sprint(2, 28)];
    const kinds = (ms: Milestone[], today: number): Record<string, Status["kind"]> => {
        const t = day(today);
        const cur = currentSprint(sprints, t);
        const out: Record<string, Status["kind"]> = {};
        statuses(placement(sprints, ms), t, cur).forEach((s, id) => (out[id] = s.kind));
        return out;
    };

    it("is Overdue with the days when today is after the due date, even when it holds the current sprint (264:G16)", () => {
        const p = placement(sprints, [milestone(1, 20)]);
        const s = statuses(p, day(22), currentSprint(sprints, day(22)));
        expect(s.get("M1")).toEqual({ kind: "overdue", days: 2 });
    });

    it("is In progress for the milestone that holds the current sprint, Next for the earliest after it, Planned after that (264:G16)", () => {
        expect(kinds([milestone(1, 20), milestone(2, 40), milestone(3, 80)], 15)).toEqual({ M1: "in-progress", M2: "next", M3: "planned" });
    });

    it("marks a Next milestone even with no current sprint, and one that holds no sprints (264:G16)", () => {
        expect(kinds([milestone(1, 100), milestone(2, 200)], 60)).toEqual({ M1: "next", M2: "planned" });
        expect(kinds([milestone(1, 20), milestone(2, 20 + 1)], 1)).toEqual({ M1: "in-progress", M2: "next" });
    });

    it("gives every open dated milestone exactly one status, and at most one Next, for any input (264:G16)", () => {
        for (const seed of SEEDS) {
            const { sprints: ss, milestones, today } = world(seed);
            const cur = currentSprint(ss, today);
            const p = placement(ss, milestones);
            const st = statuses(p, today, cur);
            expect(st.size, `seed ${seed}`).toBe(p.dated.length);
            for (const { milestone: m, due } of p.dated) {
                const s = st.get(m.id)!;
                expect(s.kind === "overdue", `seed ${seed}`).toBe(today > due);
                const holds = cur !== null && p.under.get(m.id)!.some((x) => x.id === cur.id);
                if (today <= due) {
                    expect(s.kind === "in-progress", `seed ${seed}`).toBe(holds);
                }
            }
            expect([...st.values()].filter((s) => s.kind === "next").length, `seed ${seed}`).toBeLessThanOrEqual(1);
        }
    });
});

describe("every open milestone is accounted for (264:G18, 264:G19)", () => {
    it("shows each open dated milestone exactly once, on the lane or off the axis, for any input (264:G18)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = world(seed);
            const lay = layout(sprints, milestones, today, currentSprint(sprints, today));
            const shown = [...lay.blocks.map((b) => b.milestone.id), ...lay.offAxis.map((o) => o.milestone.id)];
            const expected = milestones.filter((m) => m.state !== "CLOSED" && m.due !== null).map((m) => m.id);
            expect([...shown].sort(), `seed ${seed}`).toEqual([...expected].sort());
            expect(lay.undated.map((m) => m.id).sort(), `seed ${seed}`).toEqual(milestones.filter((m) => m.state !== "CLOSED" && m.due === null).map((m) => m.id).sort());
            for (const b of lay.blocks) {
                expect(b.first, `seed ${seed}`).toBeLessThanOrEqual(b.last);
                expect(b.last, `seed ${seed}`).toBeLessThan(lay.range.length);
            }
        }
    });
});

describe("sprint block (264:G21)", () => {
    const objs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, text: `Objective ${i + 1}` }));

    it("shows at most three objectives with a goal and four without, then the rest as a count (264:G21)", () => {
        expect(sprintBlock("Ship it", objs(5))).toMatchObject({ goal: "Ship it", more: 2, empty: false });
        expect(sprintBlock("Ship it", objs(5)).shown.map((o) => o.text)).toEqual(["Objective 1", "Objective 2", "Objective 3"]);
        expect(sprintBlock("", objs(5)).shown.map((o) => o.text)).toEqual(["Objective 1", "Objective 2", "Objective 3", "Objective 4"]);
        expect(sprintBlock("", objs(5)).more).toBe(1);
        expect(sprintBlock("Ship it", objs(3)).more).toBe(0);
        expect(sprintBlock("", objs(4)).more).toBe(0);
    });

    it("is empty only with neither goal nor objectives (264:G21)", () => {
        expect(sprintBlock("", []).empty).toBe(true);
        expect(sprintBlock("  ", []).empty).toBe(true);
        expect(sprintBlock("Goal", []).empty).toBe(false);
        expect(sprintBlock("", objs(1)).empty).toBe(false);
    });

    it("keeps rank order and never loses an objective, for any goal and count (264:G21)", () => {
        for (const seed of SEEDS) {
            const q = rng(seed);
            const list = objs(Math.floor(q() * 10));
            const goal = q() < 0.5 ? "" : "A goal";
            const b = sprintBlock(goal, list);
            expect(b.shown.length + b.more, `seed ${seed}`).toBe(list.length);
            expect(b.shown, `seed ${seed}`).toEqual(list.slice(0, b.shown.length));
            expect(b.shown.length, `seed ${seed}`).toBeLessThanOrEqual(goal ? 3 : 4);
            if (b.more > 0) {
                expect(b.shown.length, `seed ${seed}`).toBe(goal ? 3 : 4);
            }
        }
    });
});

describe("no-milestone span (264:G23)", () => {
    it("covers exactly the in-range sprints that no milestone takes, at the right of the axis", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = world(seed);
            const lay = layout(sprints, milestones, today, currentSprint(sprints, today));
            const loose = new Set(placement(sprints, milestones).loose.map((s) => s.id));
            const want = lay.range.flatMap((s, i) => (loose.has(s.id) ? [i] : []));
            if (want.length === 0) {
                expect(lay.noMilestone, `seed ${seed}`).toBeNull();
            } else {
                expect(lay.noMilestone, `seed ${seed}`).toEqual({ first: want[0], last: want[want.length - 1] });
                expect(want.length, `seed ${seed}`).toBe(want[want.length - 1]! - want[0]! + 1);
            }
        }
    });
});

// Story #275 (epic #264): the order Tab visits the blocks in, and what a card shows.
describe("Tab order (264:G25)", () => {
    it("visits each milestone before the sprints under it, left to right, every shown sprint once (264:G25)", () => {
        const sprints = [sprint(1, 0), sprint(2, 14), sprint(3, 28), sprint(4, 42), sprint(5, 56)];
        const lay = layout(sprints, [milestone(1, 20), milestone(2, 45)], day(15), sprints[1]!);
        expect(focusOrder(lay).map((f) => `${f.kind}:${f.id}`)).toEqual(["milestone:M1", "sprint:S1", "sprint:S2", "milestone:M2", "sprint:S3", "sprint:S4", "sprint:S5"]);
    });

    it("holds, for any sprints and milestones, one stop per shown block, in column order, and never the 'No milestone' block (264:G25)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = world(seed);
            const lay = layout(sprints, milestones, today, currentSprint(sprints.map((s) => ({ ...s })), today));
            const order = focusOrder(lay);
            const sprintIds = order.filter((f) => f.kind === "sprint").map((f) => f.id);
            expect(sprintIds).toEqual(lay.range.map((s) => s.id));
            expect(order.filter((f) => f.kind === "milestone").map((f) => f.id).sort()).toEqual(lay.blocks.map((b) => b.milestone.id).sort());
            for (const b of lay.blocks) {
                const at = order.findIndex((f) => f.kind === "milestone" && f.id === b.milestone.id);
                expect(order[at + 1]).toEqual({ kind: "sprint", id: lay.range[b.first]!.id });
            }
            expect(order.length).toBe(lay.range.length + lay.blocks.length);
        }
    });
});

describe("card content (264:G24)", () => {
    const objs = (...t: string[]) => t.map((text, i) => ({ id: `o${i}`, text }));
    it("lists a sprint's every objective and its milestone, or no milestone (264:G24)", () => {
        const s = sprint(1, 0);
        const c = sprintCard(s, "Goal", objs("A", "B", "C", "D", "E"), { milestone: milestone(1, 20), due: day(20) });
        expect(c).toMatchObject({ name: "Sprint 1", goal: "Goal", objectives: ["A", "B", "C", "D", "E"], milestone: { title: "M1", due: day(20) } });
        expect(sprintCard(s, "", [], null).milestone).toBeNull();
    });

    it("gives each of a milestone's sprints its goal, else its first objective (264:G24)", () => {
        const c = milestoneCard([sprint(1, 0), sprint(2, 14), sprint(3, 28)], { S1: "Goal one", S2: "" }, { S1: objs("x"), S2: objs("First", "Second") });
        expect(c.count).toBe(3);
        expect(c.sprints.map((s) => s.summary)).toEqual(["Goal one", "First", ""]);
    });
});
