// Story #273 (epic #264): the Timeline's placement, axis, today line and status rules.
import { describe, expect, it } from "vitest";
import type { Milestone, Sprint } from "./groomingsync.ts";
import { placeSprints } from "./bands.tsx";
import { axisRange, dateColumn, dayNumber, monthMarks, narrowList, focusOrder, layout, milestoneCard, sprintCard, placement, sprintBlock, statuses, statusText, todayColumn, type Status } from "./timelinelogic.ts";
import { currentSprint } from "./progress.ts";

// The date rule alone: no saved choice (epic #311, D3).
const datePlacement = (sprints: Sprint[], milestones: Milestone[], withClosed?: boolean) => placement(sprints, milestones, new Map(), withClosed);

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
        const p = datePlacement([sprint(1, 0), sprint(2, 14), sprint(3, 40)], [milestone(2, 20), milestone(1, 20), milestone(3, 60), milestone(4, 5, "CLOSED")]);
        expect(p.under.get("M1")!.map((s) => s.id)).toEqual(["S1", "S2"]);
        expect(p.under.get("M3")!.map((s) => s.id)).toEqual(["S3"]);
        expect(p.loose).toEqual([]);
    });

    it("is the placement Grooming uses, for any sprints and milestones (264:G8, 264:G30)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = world(seed);
            const p = datePlacement(sprints, milestones);
            const grooming = new Map<string, string | null>();
            for (const e of placeSprints(sprints, milestones, new Map())) {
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
            const p = datePlacement(sprints, milestones);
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
        statuses(datePlacement(sprints, ms), t, cur).forEach((s, id) => (out[id] = s.kind));
        return out;
    };

    it("is Overdue with the days when today is after the due date, even when it holds the current sprint (264:G16)", () => {
        const p = datePlacement(sprints, [milestone(1, 20)]);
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
            const p = datePlacement(ss, milestones);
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
            const loose = new Set(datePlacement(sprints, milestones).loose.map((s) => s.id));
            const want = lay.range.flatMap((s, i) => (loose.has(s.id) ? [i] : []));
            if (want.length === 0) {
                expect(lay.noMilestone, `seed ${seed}`).toEqual([]);
            } else {
                expect(lay.noMilestone, `seed ${seed}`).toEqual([{ first: want[0], last: want[want.length - 1] }]);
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

// Story #276 (epic #264): delivered milestones. A closed milestone closed on local day `closed`.
const closedMilestone = (n: number, due: number | null, closed: number | null): Milestone => ({
    ...milestone(n, due, "CLOSED"),
    ...(closed === null ? {} : { closed: new Date(2026, 0, 1 + closed, 12).toISOString() }),
});
function deliveredWorld(seed: number): { sprints: Sprint[]; milestones: Milestone[]; today: string } {
    const r = rng(seed * 7919);
    const sprints = Array.from({ length: Math.floor(r() * 12) }, (_, i) => sprint(i, Math.floor(r() * 200) - 20, 1 + Math.floor(r() * 20)));
    const milestones = Array.from({ length: Math.floor(r() * 8) }, (_, i) => {
        const due = r() < 0.15 ? null : Math.floor(r() * 220) - 20;
        return r() < 0.5 ? milestone(i + 1, due) : closedMilestone(i + 1, due, r() < 0.1 ? null : Math.floor(r() * 220) - 20);
    });
    return { sprints, milestones, today: day(Math.floor(r() * 220) - 20) };
}

describe("a closed milestone takes sprints by the close-date cutoff (264:G9, 264:G10)", () => {
    it("takes a sprint that starts on or before both its due date and its close day (264:G9)", () => {
        const sprints = [sprint(1, 0), sprint(2, 14), sprint(3, 28)];
        // Closed early, on day 14, though due on day 60: it takes the sprints starting by day 14.
        const p = datePlacement(sprints, [closedMilestone(1, 60, 14), milestone(2, 90)], true);
        expect(p.under.get("M1")!.map((s) => s.id)).toEqual(["S1", "S2"]);
        expect(p.under.get("M2")!.map((s) => s.id)).toEqual(["S3"]);
    });

    it("does not take a sprint that starts after its due date, even when it closed later (264:G9)", () => {
        const p = datePlacement([sprint(1, 30)], [closedMilestone(1, 10, 50), milestone(2, 90)], true);
        expect(p.under.get("M1")).toEqual([]);
        expect(p.under.get("M2")!.map((s) => s.id)).toEqual(["S1"]);
    });

    it("never shows a closed milestone with no due date, and takes it no sprint (264:G9)", () => {
        const p = datePlacement([sprint(1, 0)], [closedMilestone(1, null, 5), milestone(2, 90)], true);
        expect(p.dated.map((d) => d.milestone.id)).toEqual(["M2"]);
        const lay = layout([sprint(1, 0)], [closedMilestone(1, null, 5), milestone(2, 90)], day(1), sprint(1, 0), true);
        expect(lay.blocks.map((b) => b.milestone.id)).toEqual(["M2"]);
    });

    it("keeps each sprint under at most one milestone and each milestone's sprints adjacent, for any sprints and milestones (264:G9, 264:G10)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = deliveredWorld(seed);
            const p = datePlacement(sprints, milestones, true);
            const seen = new Map<string, string>();
            for (const [id, own] of p.under) {
                own.forEach((s) => {
                    expect(seen.has(s.id), `seed ${seed}`).toBe(false);
                    seen.set(s.id, id);
                });
            }
            const order = [...sprints].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
            const owners = order.map((s) => seen.get(s.id) ?? null);
            for (const id of p.under.keys()) {
                const at = owners.flatMap((o, i) => (o === id ? [i] : []));
                if (at.length > 0) {
                    expect(at[at.length - 1]! - at[0]! + 1, `seed ${seed} ${id}`).toBe(at.length);
                }
            }
            // A closed milestone takes a sprint only by the cutoff.
            for (const { milestone: m, due, closed } of p.dated) {
                for (const s of p.under.get(m.id)!) {
                    expect(s.start <= due && (closed === null || s.start <= closed), `seed ${seed}`).toBe(true);
                }
            }
        }
    });
});

describe("the switch only hides (264:G8, 264:G11, 264:G23)", () => {
    it("hides closed milestones and the sprint blocks under them, and keeps every column (264:G11)", () => {
        const sprints = [sprint(1, 0), sprint(2, 14), sprint(3, 28)];
        const ms = [closedMilestone(1, 20, 20), milestone(2, 60)];
        const off = layout(sprints, ms, day(30), sprints[2]!, false);
        const on = layout(sprints, ms, day(30), sprints[2]!, true);
        expect(off.blocks.map((b) => b.milestone.id)).toEqual(["M2"]);
        expect(on.blocks.map((b) => b.milestone.id)).toEqual(["M1", "M2"]);
        expect(off.range.map((s) => s.id)).toEqual(on.range.map((s) => s.id));
        expect([...off.hidden]).toEqual(["S1", "S2"]);
        expect(on.hidden.size).toBe(0);
        expect(focusOrder(off).filter((f) => f.kind === "sprint").map((f) => f.id)).toEqual(["S3"]);
        expect(focusOrder(on).filter((f) => f.kind === "sprint").map((f) => f.id)).toEqual(["S1", "S2", "S3"]);
    });

    it("moves no sprint to another milestone, for any sprints and milestones (264:G11)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = deliveredWorld(seed);
            const cur = currentSprint(sprints, today);
            const off = layout(sprints, milestones, today, cur, false);
            const on = layout(sprints, milestones, today, cur, true);
            expect(on.range.map((s) => s.id), `seed ${seed}`).toEqual(off.range.map((s) => s.id));
            expect(on.noMilestone, `seed ${seed}`).toEqual(off.noMilestone);
            expect(on.offAxis.map((o) => o.milestone.id), `seed ${seed}`).toEqual(off.offAxis.map((o) => o.milestone.id));
            // Every block the switch-off page shows is exactly the same block with the switch on.
            for (const b of off.blocks) {
                expect(on.blocks.find((x) => x.milestone.id === b.milestone.id), `seed ${seed}`).toEqual(b);
            }
            expect(on.blocks.length - off.blocks.length, `seed ${seed}`).toBe(on.blocks.filter((b) => b.milestone.state === "CLOSED").length);
        }
    });

    it("puts every sprint it shows under the milestone Grooming puts it under while the switch is off, for any sprints and milestones (264:G8)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = deliveredWorld(seed);
            const grooming = new Map<string, string | null>();
            for (const e of placeSprints(sprints, milestones, new Map())) {
                if (e.kind === "sprint") {
                    grooming.set(e.sprint.id, e.milestone?.id ?? null);
                }
            }
            const p = datePlacement(sprints, milestones, true);
            const shown = new Map<string, string | null>();
            for (const s of sprints) {
                shown.set(s.id, null);
            }
            for (const { milestone: m, closed } of p.dated) {
                for (const s of p.under.get(m.id)!) {
                    if (closed === null) {
                        shown.set(s.id, m.id);
                    } else {
                        shown.delete(s.id);
                    }
                }
            }
            for (const [id, owner] of shown) {
                expect(owner, `seed ${seed} ${id}`).toBe(grooming.get(id));
            }
        }
    });

    it("covers exactly the in-range sprints that start after every candidate's due date with No milestone (264:G23)", () => {
        const sprints = [sprint(1, 0), sprint(2, 14), sprint(3, 28), sprint(4, 42)];
        const ms = [closedMilestone(1, 20, 20), milestone(2, 30)];
        for (const show of [false, true]) {
            const lay = layout(sprints, ms, day(1), sprints[0]!, show);
            expect(lay.noMilestone).toEqual([{ first: 3, last: 3 }]);
        }
        for (const seed of SEEDS) {
            const { sprints: ss, milestones, today } = deliveredWorld(seed);
            const cur = currentSprint(ss, today);
            const lay = layout(ss, milestones, today, cur, seed % 2 === 0);
            const p = datePlacement(ss, milestones, true);
            const loose = new Set(p.loose.map((s) => s.id));
            const cols = lay.range.flatMap((s, i) => (loose.has(s.id) ? [i] : []));
            expect(lay.noMilestone, `seed ${seed}`).toEqual(cols.length === 0 ? [] : [{ first: cols[0], last: cols[cols.length - 1] }]);
        }
    });
});

describe("Delivered status (264:G17)", () => {
    it("reads Delivered with the close date and the days before or after the due date (264:G17)", () => {
        const sprints = [sprint(1, 0)];
        const early = statuses(datePlacement(sprints, [closedMilestone(1, 20, 15)], true), day(30), null).get("M1")!;
        expect(early).toEqual({ kind: "delivered", closed: day(15), days: -5 });
        expect(statusText(early)).toBe(`Delivered ${day(15)}, 5 days before its due date`);
        const late = statuses(datePlacement(sprints, [closedMilestone(1, 10, 11)], true), day(30), null).get("M1")!;
        expect(statusText(late)).toBe(`Delivered ${day(11)}, 1 day after its due date`);
        const exact = statuses(datePlacement(sprints, [closedMilestone(1, 10, 10)], true), day(30), null).get("M1")!;
        expect(statusText(exact)).toBe(`Delivered ${day(10)}, on its due date`);
    });

    it("gives every closed dated milestone with a close date Delivered and no open one Delivered, for any world (264:G17)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = deliveredWorld(seed);
            const cur = currentSprint(sprints, today);
            const place = datePlacement(sprints, milestones, true);
            const st = statuses(place, today, cur);
            for (const { milestone: m, due, closed } of place.dated) {
                const s = st.get(m.id)!;
                if (closed === null) {
                    expect(s.kind, `seed ${seed}`).not.toBe("delivered");
                } else {
                    expect(s, `seed ${seed}`).toEqual({ kind: "delivered", closed, days: dayNumber(closed) - dayNumber(due) });
                }
            }
        }
    });
});

describe("the narrow-window list (story #277, 264:G28)", () => {
    it("lists every open dated milestone in due order, each with its sprints from the axis range, then the loose sprints, then the undated milestones, for any world (264:G28)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, today } = world(seed);
            const cur = currentSprint(sprints, today);
            const lay = layout(sprints, milestones, today, cur);
            const list = narrowList(sprints, milestones, today, cur);
            const place = datePlacement(sprints, milestones, true);
            const open = place.dated.filter((d) => d.closed === null).map((d) => d.milestone.id);
            expect(list.milestones.map((m) => m.milestone.id), `seed ${seed}`).toEqual(open);
            const inRange = new Set(lay.range.map((s) => s.id));
            const shown: string[] = [];
            for (const m of list.milestones) {
                const want = (place.under.get(m.milestone.id) ?? []).filter((s) => inRange.has(s.id)).map((s) => s.id);
                expect(m.sprints.map((s) => s.id), `seed ${seed}`).toEqual(want);
                shown.push(...want);
            }
            expect(list.loose.map((s) => s.id), `seed ${seed}`).toEqual(place.loose.filter((s) => inRange.has(s.id)).map((s) => s.id));
            shown.push(...list.loose.map((s) => s.id));
            // Every sprint in range sits in exactly one place, except those under a closed milestone.
            expect(new Set(shown).size, `seed ${seed}`).toBe(shown.length);
            expect(list.undated.map((m) => m.id), `seed ${seed}`).toEqual(lay.undated.map((m) => m.id));
        }
    });
});

describe("dates on the axis", () => {
    // Two sprints of ten days with a four-day gap between them.
    const range: Sprint[] = [sprint(1, 0, 10), sprint(2, 14, 10)];

    it("places a date at its share of its sprint's days, a gap date at the next column, and dates outside at the ends", () => {
        expect(dateColumn(range, day(-3))).toBe(0);
        expect(dateColumn(range, day(0))).toBe(0);
        expect(dateColumn(range, day(5))).toBe(0.5);
        expect(dateColumn(range, day(11))).toBe(1);
        expect(dateColumn(range, day(19))).toBe(1.5);
        expect(dateColumn(range, day(40))).toBe(2);
    });

    it("agrees with the today line inside the current sprint and in a gap", () => {
        for (let n = -2; n < 28; n++) {
            const current = currentSprint(range, day(n));
            expect(dateColumn(range, day(n)), day(n)).toBeCloseTo(todayColumn(range, day(n), current), 9);
        }
    });

    it("labels the first month at the left edge and each later month at its first day, with the year on the first and on January", () => {
        const s: Sprint[] = [
            { ...sprint(1, 0), start: "2026-11-20", end: "2026-12-03" },
            { ...sprint(2, 0), start: "2026-12-04", end: "2026-12-17" },
            { ...sprint(3, 0), start: "2026-12-18", end: "2027-01-10" },
        ];
        const marks = monthMarks(s);
        expect(marks.map((m) => [m.month, m.year])).toEqual([["Nov", "2026"], ["Dec", ""], ["Jan", "2027"]]);
        expect(marks[0]!.at).toBe(0);
        expect(marks[1]!.at).toBeCloseTo(11 / 14, 9);
        expect(monthMarks([])).toEqual([]);
    });

    it("drops the edge label when the next month starts within half a column", () => {
        const s: Sprint[] = [{ ...sprint(1, 0), start: "2026-11-29", end: "2026-12-12" }];
        expect(monthMarks(s).map((m) => m.month)).toEqual(["Dec"]);
    });
});
