// Epic #311, story #313: the shared placement rule takes the lead's saved choices first (D3). The
// property tests use a seeded generator, as the Timeline's logic tests do, so a failure can be replayed.
import { describe, expect, it } from "vitest";
import type { Milestone, Sprint } from "./groomingsync.ts";
import { placeSprints } from "./bands.tsx";
import { dayNumber, placement, type Choices } from "./timelinelogic.ts";

const day = (n: number): string => new Date((dayNumber("2026-01-01") + n) * 86_400_000).toISOString().slice(0, 10);
const sprint = (i: number, start: number, len = 14): Sprint => ({ id: `S${i}`, field: "F", iteration: `i${i}`, name: `Sprint ${i}`, start: day(start), end: day(start + len - 1), synced: true });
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
    choices: Choices;
}
// Random sprints, milestones (open, closed, with and without a due date) and saved choices, some of
// them naming a milestone that does not exist.
function world(seed: number): World {
    const r = rng(seed);
    const sprints = Array.from({ length: Math.floor(r() * 12) }, (_, i) => sprint(i, Math.floor(r() * 200) - 20, 1 + Math.floor(r() * 20)));
    const milestones = Array.from({ length: Math.floor(r() * 7) }, (_, i) => {
        const closed = r() < 0.3;
        const due = r() < 0.2 ? null : Math.floor(r() * 220) - 20;
        return milestone(i + 1, due, closed ? "CLOSED" : "OPEN", closed ? Math.floor(r() * 220) - 20 : null);
    });
    const choices: Choices = new Map();
    for (const s of sprints) {
        const roll = r();
        if (roll < 0.35) {
            choices.set(s.id, `M${1 + Math.floor(r() * 9)}`);
        } else if (roll < 0.45) {
            choices.set(s.id, null);
        }
    }
    return { sprints, milestones, choices };
}
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

// Today's date rule, written out again as an oracle: the open milestone with the earliest due date on or after the start.
function oracle(sprints: Sprint[], milestones: Milestone[], withClosed: boolean): Map<string, string | null> {
    const out = new Map<string, string | null>();
    const dueOf = (m: Milestone): string | null => (m.due ? new Date(Date.parse(m.due)).toISOString().slice(0, 10) : null);
    const cands = milestones
        .filter((m) => dueOf(m) !== null && (m.state !== "CLOSED" || (withClosed && !!m.closed)))
        .sort((a, b) => dueOf(a)!.localeCompare(dueOf(b)!) || a.number - b.number);
    for (const s of sprints) {
        const hit = cands.find((m) => {
            if (dueOf(m)! < s.start) {
                return false;
            }
            if (m.state !== "CLOSED") {
                return true;
            }
            const d = new Date(Date.parse(m.closed!));
            const closedDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            return closedDay >= s.start;
        });
        out.set(s.id, hit?.id ?? null);
    }
    return out;
}
const placeOf = (p: ReturnType<typeof placement>): Map<string, string | null> => {
    const out = new Map<string, string | null>();
    for (const [id, list] of p.under) {
        list.forEach((s) => out.set(s.id, id));
    }
    p.loose.forEach((s) => out.set(s.id, null));
    return out;
};

describe("the placement rule with the lead's saved choices (epic #311, D3)", () => {
    it("places a sprint nobody has dragged where the date rule puts it, on both pages (311:G33)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = world(seed);
            expect(placeOf(placement(sprints, milestones, new Map())), `seed ${seed}`).toEqual(oracle(sprints, milestones, false));
            expect(placeOf(placement(sprints, milestones, new Map(), true)), `seed ${seed}`).toEqual(oracle(sprints, milestones, true));
        }
    });

    it("puts a sprint under the milestone the lead chose while it is open and dated, even when it is due before the sprint starts (311:G5)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const open = new Set(milestones.filter((m) => m.state !== "CLOSED" && m.due).map((m) => m.id));
            for (const [withClosed, label] of [[false, "Grooming"], [true, "Timeline"]] as const) {
                const placed = placeOf(placement(sprints, milestones, choices, withClosed));
                for (const [id, chosen] of choices) {
                    if (chosen !== null && open.has(chosen)) {
                        expect(placed.get(id), `${label} seed ${seed} ${id}`).toBe(chosen);
                    }
                }
            }
        }
        const early = placement([sprint(1, 50)], [milestone(1, 10), milestone(2, 90)], new Map([["S1", "M1"]]));
        expect(early.under.get("M1")!.map((s) => s.id)).toEqual(["S1"]);
    });

    it("places by dates when the chosen milestone is closed, deleted or has no due date, and the choice counts again when it reopens or regains a due date (311:G6)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const usable = new Set(milestones.filter((m) => m.state !== "CLOSED" && m.due).map((m) => m.id));
            const dormant: Choices = new Map([...choices].filter(([, c]) => c !== null && !usable.has(c)));
            expect(placeOf(placement(sprints, milestones, dormant)), `seed ${seed}`).toEqual(oracle(sprints, milestones, false));
        }
        const s = [sprint(1, 0)];
        const choice: Choices = new Map([["S1", "M2"]]);
        const date = (ms: Milestone[]) => placeOf(placement(s, ms, choice)).get("S1");
        expect(date([milestone(1, 20), milestone(2, 90, "CLOSED", 3)])).toBe("M1");
        expect(date([milestone(1, 20), milestone(2, null)])).toBe("M1");
        expect(date([milestone(1, 20)])).toBe("M1");
        expect(date([milestone(1, 20), milestone(2, 90)])).toBe("M2");
    });

    it("keeps a sprint the lead placed where it is when a milestone is renamed or due on another date, or the sprint's name or dates change (311:G3)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const r = rng(seed + 9000);
            const before = placeOf(placement(sprints, milestones, choices));
            const usable = new Set(milestones.filter((m) => m.state !== "CLOSED" && m.due).map((m) => m.id));
            const moved = milestones.map((m) => (usable.has(m.id) ? { ...m, title: `${m.title} renamed`, due: `${day(Math.floor(r() * 220) - 20)}T08:00:00Z` } : m));
            const changed = sprints.map((s) => ({ ...s, name: `${s.name} renamed`, start: day(Math.floor(r() * 200) - 20) })).map((s) => ({ ...s, end: s.start }));
            const after = placeOf(placement(changed, moved, choices));
            for (const [id, chosen] of choices) {
                if (chosen !== null && usable.has(chosen)) {
                    expect(after.get(id), `seed ${seed} ${id}`).toBe(before.get(id));
                    expect(after.get(id)).toBe(chosen);
                }
            }
        }
    });

    it("puts a sprint the lead removed under no milestone, whatever milestones are added or closed (311:G8)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones } = world(seed);
            const removed: Choices = new Map(sprints.filter((_, i) => i % 2 === 0).map((s) => [s.id, null]));
            const extra = [...milestones, milestone(50, 400), milestone(51, 0), milestone(52, 100, "CLOSED", 50)];
            for (const ms of [milestones, extra]) {
                for (const withClosed of [false, true]) {
                    const placed = placeOf(placement(sprints, ms, removed, withClosed));
                    for (const id of removed.keys()) {
                        expect(placed.get(id), `seed ${seed} ${id}`).toBeNull();
                    }
                }
            }
        }
    });

    it("on the Timeline keeps a sprint chosen for a closed milestone with it only if the sprint started by the day it closed and it has a due date (311:G7)", () => {
        const ms = [milestone(1, 5, "CLOSED", 40), milestone(2, 300)];
        const choice: Choices = new Map([["S1", "M1"], ["S2", "M1"], ["S3", "M1"]]);
        const sprints = [sprint(1, 30), sprint(2, 40), sprint(3, 41)];
        const timeline = placeOf(placement(sprints, ms, choice, true));
        expect(timeline.get("S1")).toBe("M1");
        expect(timeline.get("S2")).toBe("M1");
        // Started after the close day: the date rule decides.
        expect(timeline.get("S3")).toBe("M2");
        // A closed milestone with no due date takes none, nor does one with no close date.
        expect(placeOf(placement(sprints, [milestone(1, null, "CLOSED", 40), milestone(2, 300)], choice, true)).get("S1")).toBe("M2");
        expect(placeOf(placement(sprints, [milestone(1, 5, "CLOSED"), milestone(2, 300)], choice, true)).get("S1")).toBe("M2");
        // Grooming never reads a closed milestone.
        expect(placeOf(placement(sprints, ms, choice)).get("S1")).toBe("M2");
        for (const seed of SEEDS) {
            const w = world(seed);
            const placed = placeOf(placement(w.sprints, w.milestones, w.choices, true));
            for (const [id, chosen] of w.choices) {
                const m = w.milestones.find((x) => x.id === chosen);
                const s = w.sprints.find((x) => x.id === id)!;
                if (m && m.state === "CLOSED" && m.due && m.closed) {
                    const d = new Date(Date.parse(m.closed));
                    const closedDay = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
                    if (s.start <= closedDay) {
                        expect(placed.get(id), `seed ${seed} ${id}`).toBe(m.id);
                    }
                }
            }
        }
    });

    it("gives both pages one rule: every sprint the Timeline shows sits where Grooming puts it (311:G9)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const grooming = placeOf(placement(sprints, milestones, choices));
            const timeline = placement(sprints, milestones, choices, true);
            const closed = new Set(milestones.filter((m) => m.state === "CLOSED").map((m) => m.id));
            for (const [id, at] of placeOf(timeline)) {
                if (at === null || !closed.has(at)) {
                    expect(grooming.get(id), `seed ${seed} ${id}`).toBe(at);
                }
            }
        }
    });

    it("keeps the one rule: Grooming's bands hold every sprint once, under at most one milestone (311:G1)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const entries = placeSprints(sprints, milestones, choices);
            const seen = entries.filter((e) => e.kind === "sprint").map((e) => (e.kind === "sprint" ? e.sprint.id : ""));
            expect(seen.sort(), `seed ${seed}`).toEqual(sprints.map((s) => s.id).sort());
        }
    });

    it("places sprints only under open milestones in Grooming (311:G35)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            for (const e of placeSprints(sprints, milestones, choices)) {
                if (e.kind === "sprint" && e.milestone) {
                    expect(e.milestone.state, `seed ${seed}`).not.toBe("CLOSED");
                    expect(e.milestone.due, `seed ${seed}`).toBeTruthy();
                }
            }
        }
    });

    it("lists each dated milestone's sprints in date order with its other sprints (311:G24)", () => {
        for (const seed of SEEDS) {
            const { sprints, milestones, choices } = world(seed);
            const { under } = placement(sprints, milestones, choices);
            for (const list of under.values()) {
                const starts = list.map((s) => s.start);
                expect(starts, `seed ${seed}`).toEqual([...starts].sort());
            }
        }
    });
});
