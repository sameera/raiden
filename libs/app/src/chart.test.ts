// Story #397 (epic #364): the pure rules of the History tab's chart, over any history.
import { describe, expect, it } from "vitest";
import { chartOf, readingStart, type Chart, type ChartLine, type ChartPoint, type EtaLine } from "./chart.ts";
import type { Sprint } from "./groomingsync.ts";
import type { HistoryUpdate } from "./history.ts";

function update(day: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate {
    return { day, engineer: 1, login: "ada", words: "", nextStep: "", eta: "", blocked: false, noChange: false, ...extra };
}
const named = (day: string, nextStep: string, eta: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate => update(day, { nextStep, eta, ...extra });

// 2026-12-14 is a Monday.
const sprint = (start: string, end: string): Sprint => ({ id: "S", field: "F", iteration: "S", name: "S", start, end, synced: true });
const SPRINT: Sprint = sprint("2026-12-14", "2026-12-25");
const WEEKDAYS: string[] = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];

function seeded(seed: number): (below: number) => number {
    let s: number = seed;
    return (below: number): number => {
        s = (s * 48271) % 2147483647;
        return s % below;
    };
}
const add = (date: string, offset: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const weekend = (date: string): boolean => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
function span(from: string, to: string): string[] {
    const out: string[] = [];
    for (let at: string = from; at <= to; at = add(at, 1)) {
        out.push(at);
    }
    return out;
}
const weekdaysOf = (from: string, to: string): string[] => span(from, to).filter((d) => !weekend(d));
// Kept, because the same far ETAs are counted again and again.
const counted: Map<string, number> = new Map();
function left(after: string, eta: string): number {
    const key: string = `${after} ${eta}`;
    const count: number = counted.get(key) ?? weekdaysOf(add(after, 1), eta).length;
    counted.set(key, count);
    return count;
}

interface Case {
    updates: HistoryUpdate[];
    sprint: Sprint;
    today: string;
    closedOn: string | null;
}

// A sprint around today, which may be any day of the week, with updates from before it to two days
// ahead. Some ETAs are far enough away for a share under 1%.
function scenario(seed: number): Case {
    const next = seeded(seed + 1);
    const today: string = add("2026-12-14", next(12));
    const start: string = add(today, -next(10));
    const end: string = add(today, next(8));
    const seen: Set<string> = new Set();
    const updates: HistoryUpdate[] = [];
    for (let n = next(22); n > 0; n--) {
        const engineer: number = 1 + next(3);
        const at: string = add(today, next(18) - 15);
        if (seen.has(`${engineer} ${at}`)) {
            continue;
        }
        seen.add(`${engineer} ${at}`);
        const nextStep: string = ["", "", "build", "build", "Build", "ship"][next(6)]!;
        const eta: string = nextStep === "" ? "" : add(at, next(20) === 0 ? 400 : next(12) - 3);
        updates.push(update(at, { engineer, login: ["cy", "Ada", "bob"][engineer - 1]!, nextStep, eta, blocked: next(5) === 0, noChange: next(5) === 0 }));
    }
    const closedOn: string | null = [null, null, null, add(today, -next(14)), ""][next(5)]!;
    return { updates, sprint: sprint(start, end), today, closedOn };
}

interface Run {
    engineer: number;
    text: string;
    // Each update that named the step, by shown day.
    said: { day: string; eta: string; holds: boolean; value: number }[];
    endedOn: string | null;
}

// Every step of the history, the slow and plain way.
function runs({ updates, today }: Case): Run[] {
    const out: Run[] = [];
    for (const engineer of [1, 2, 3]) {
        let run: Run | null = null;
        for (const u of updates.filter((u) => u.engineer === engineer).sort((a, b) => a.day.localeCompare(b.day))) {
            const day: string = u.day > today ? today : u.day;
            if (run && u.nextStep !== run.text && (u.nextStep !== "" || (!u.blocked && !u.noChange))) {
                run.endedOn = day;
                run = null;
            }
            if (u.nextStep === "") {
                continue;
            }
            if (!run) {
                run = { engineer, text: u.nextStep, said: [{ day, eta: u.eta, holds: u.noChange, value: 100 }], endedOn: null };
                out.push(run);
                continue;
            }
            const last: number = run.said[run.said.length - 1]!.value;
            const remaining: number = left(day, u.eta);
            const value: number = u.noChange || remaining === 0 ? last : Math.max(1, Math.round((100 * remaining) / left(run.said[0]!.day, u.eta)));
            run.said.push({ day, eta: u.eta, holds: u.noChange, value });
        }
    }
    return out;
}

function lastDrawnDay({ updates, today, closedOn }: Case): string {
    if (closedOn === null) {
        return today;
    }
    const newest: string = updates.map((u) => (u.day > today ? today : u.day)).sort().pop() ?? "";
    return [newest, closedOn].sort().pop()!;
}

interface Line {
    engineer: number;
    text: string;
    points: ChartPoint[];
}

function expected(c: Case): Line[] {
    const days: string[] = weekdaysOf(c.sprint.start, c.sprint.end);
    const end: string = lastDrawnDay(c);
    return runs(c)
        .filter((r) => r.endedOn === null || r.endedOn >= c.sprint.start)
        .map((r) => ({
            engineer: r.engineer,
            text: r.text,
            points: days.flatMap((day, at): ChartPoint[] => {
                const before = r.said.filter((s) => s.day <= day);
                const now = before[before.length - 1];
                const over: boolean = r.endedOn !== null && r.endedOn <= day;
                const overBefore: boolean = r.endedOn !== null && at > 0 && r.endedOn <= days[at - 1]!;
                if (day > end || !now || overBefore) {
                    return [];
                }
                return [{ at, value: over ? 0 : now.value, eta: now.eta, ended: over }];
            }),
        }))
        .filter((l) => l.points.length > 0);
}

const SEEDS: number[] = Array.from({ length: 500 }, (_, i) => i);
const draw = (c: Case): Chart | null => chartOf(c.updates, c.sprint, c.today, c.closedOn);
const byKey = (lines: Line[]): string[] => lines.map((l) => JSON.stringify([l.engineer, l.text, l.points])).sort();
const chart = (updates: HistoryUpdate[], today: string = "2026-12-25", closedOn: string | null = null, within: Sprint = SPRINT): Chart => chartOf(updates, within, today, closedOn)!;
const values = (line: ChartLine): [string, number][] => line.points.map((p) => [WEEKDAYS[p.at]!.slice(8), p.value]);

describe("the chart's lines", () => {
    it("are each step's share of weekdays left on each drawn weekday, for any history (364:G22, 364:G24, 364:G25, 364:G26, 364:G27, 364:G28, 364:G32)", () => {
        for (const seed of SEEDS) {
            const c: Case = scenario(seed);
            const got: Chart | null = draw(c);
            expect(byKey(got?.lines ?? []), `seed ${seed}`).toEqual(byKey(expected(c)));
        }
    });

    it("show exactly when a step was unfinished at some time since the sprint began, over all its weekdays, for any history (364:G23)", () => {
        for (const seed of SEEDS) {
            const c: Case = scenario(seed);
            const got: Chart | null = draw(c);
            const running: boolean = runs(c).some((r) => r.endedOn === null || r.endedOn >= c.sprint.start);
            expect(got !== null, `seed ${seed}`).toBe(running);
            if (got) {
                expect(got.days, `seed ${seed}`).toEqual(weekdaysOf(c.sprint.start, c.sprint.end));
            }
        }
    });

    it("follow the worked cases of the record (364:G24)", () => {
        const second = (first: HistoryUpdate, then: HistoryUpdate): number => {
            const line: ChartLine = chart([first, then]).lines[0]!;
            return line.points.find((p) => WEEKDAYS[p.at] === then.day)!.value;
        };
        expect(second(named("2026-12-14", "a", "2026-12-15"), named("2026-12-15", "a", "2026-12-17"))).toBe(67);
        expect(second(named("2026-12-15", "a", "2026-12-17"), named("2026-12-16", "a", "2026-12-21"))).toBe(75);
        expect(second(named("2026-12-14", "a", "2026-12-17"), named("2026-12-15", "a", "2026-12-17"))).toBe(67);
        expect(second(named("2026-12-14", "a", "2026-12-17"), named("2026-12-16", "a", "2026-12-23"))).toBe(71);
        expect(second(named("2026-12-14", "a", "2026-12-15"), named("2026-12-15", "a", "2026-12-15"))).toBe(100);
        expect(second(named("2026-12-17", "a", "2026-12-20"), named("2026-12-18", "a", "2026-12-20"))).toBe(100);
    });

    it("end the old step at 0% and start the new one at 100% on the same day (364:G25)", () => {
        const got: Chart = chart([named("2026-12-14", "a", "2026-12-17"), named("2026-12-16", "b", "2026-12-18")], "2026-12-16");
        expect(got.lines.map(values)).toEqual([[["14", 100], ["15", 100], ["16", 0]], [["16", 100]]]);
    });

    it("stay level without news, on no change, on Blocked with no step and with no weekday left (364:G26)", () => {
        const start: HistoryUpdate = named("2026-12-14", "a", "2026-12-17");
        const got: Chart = chart(
            [start, named("2026-12-15", "a", "2026-12-17"), named("2026-12-16", "a", "2026-12-30", { noChange: true }), update("2026-12-17", { blocked: true }), named("2026-12-18", "a", "2026-12-18")],
            "2026-12-21",
        );
        expect(got.lines.map(values)).toEqual([[["14", 100], ["15", 67], ["16", 67], ["17", 67], ["18", 67], ["21", 67]]]);
        // The no-change update still records its ETA.
        expect(got.lines[0]!.points[2]!.eta).toBe("2026-12-30");
    });

    it("show 0% only for an ended step, and 1% at least for an unfinished one (364:G27)", () => {
        const got: Chart = chart([named("2026-12-14", "a", "2028-12-14"), named("2026-12-15", "a", "2026-12-16")], "2026-12-15");
        expect(got.lines[0]!.points.map((p) => p.value)).toEqual([100, 50]);
        const tiny: Chart = chart([named("2025-01-06", "a", "2025-01-07"), named("2026-12-15", "a", "2026-12-16")], "2026-12-15");
        expect(tiny.lines[0]!.points.map((p) => [p.value, p.ended])).toEqual([[100, false], [1, false]]);
    });

    it("stop at today, or at the later of the closing day and the last update, and never draw 0% for closing (364:G28)", () => {
        const updates: HistoryUpdate[] = [named("2026-12-14", "a", "2026-12-24")];
        const last = (got: Chart): string => got.days[got.lines[0]!.points[got.lines[0]!.points.length - 1]!.at]!;
        expect(last(chart(updates, "2026-12-16"))).toBe("2026-12-16");
        expect(last(chart(updates, "2026-12-20"))).toBe("2026-12-18");
        expect(last(chart(updates, "2026-12-23", "2026-12-16"))).toBe("2026-12-16");
        expect(last(chart([...updates, named("2026-12-18", "a", "2026-12-24")], "2026-12-23", "2026-12-16"))).toBe("2026-12-18");
        // A closing day Raiden was not told: the line stops at the last update.
        expect(last(chart(updates, "2026-12-23", ""))).toBe("2026-12-14");
        expect(chart(updates, "2026-12-23", "2026-12-16").lines[0]!.points.every((p) => p.value > 0)).toBe(true);
    });

    it("take a weekend update at the next weekday (364:G32)", () => {
        const updates: HistoryUpdate[] = [named("2026-12-17", "a", "2026-12-24"), named("2026-12-19", "b", "2026-12-24")];
        expect(chart(updates, "2026-12-20").lines.map(values)).toEqual([[["17", 100], ["18", 100]]]);
        expect(chart(updates, "2026-12-21").lines.map(values)).toEqual([[["17", 100], ["18", 100], ["21", 0]], [["21", 100]]]);
    });

    it("start a step carried into the sprint at its first weekday with the value it had (364:G22, 364:G23)", () => {
        const got: Chart = chart([named("2026-12-09", "a", "2026-12-11"), named("2026-12-10", "a", "2026-12-15")], "2026-12-15");
        expect(got.lines.map(values)).toEqual([[["14", 75], ["15", 75]]]);
        // A step that ended before the sprint does not show.
        expect(chartOf([named("2026-12-09", "a", "2026-12-15"), update("2026-12-12")], SPRINT, "2026-12-15", null)).toBeNull();
    });

    it("show a chart with no line in a sprint that has had no weekday yet (364:G23)", () => {
        const got: Chart = chart([named("2026-12-18", "a", "2026-12-24")], "2026-12-19", null, sprint("2026-12-19", "2026-12-25"));
        expect(got.days[0]).toBe("2026-12-21");
        expect(got.lines).toEqual([]);
        expect(readingStart(got)).toBe(0);
    });
});

describe("the chart's dashed lines", () => {
    const short = (lines: EtaLine[]): [string, boolean, number, number, number, number][] => lines.map((l) => [l.eta.slice(8), l.current, l.from.at, l.from.value, l.to.at, l.to.value]);

    it("run from the last value to a current ETA still ahead, and fainter to each other ETA (364:G29)", () => {
        const updates: HistoryUpdate[] = [named("2026-12-14", "a", "2026-12-16"), named("2026-12-15", "a", "2026-12-18")];
        // Weekdays 15 to 18 are positions 1 to 4; the value on the 15th is 75%.
        expect(short(chart(updates, "2026-12-16").etaLines)).toEqual([
            ["18", true, 2, 75, 4, 0],
            ["16", false, 0, 100, 2, 0],
        ]);
    });

    it("draw a weekend ETA at the weekday before, cut a later one at the edge and skip one not after its start (364:G29)", () => {
        expect(short(chart([named("2026-12-17", "a", "2026-12-20")], "2026-12-17").etaLines)).toEqual([["20", true, 3, 100, 4, 0]]);
        expect(chart([named("2026-12-18", "a", "2026-12-20")], "2026-12-18").etaLines).toEqual([]);
        const [cut] = chart([named("2026-12-24", "a", "2026-12-29")], "2026-12-24").etaLines;
        expect([cut!.from.at, cut!.to.at]).toEqual([8, 9]);
        expect(cut!.to.value).toBeCloseTo(100 - 100 / 3);
    });

    it("run to no current ETA on a closed issue, and to a finished step's last one (364:G29)", () => {
        const updates: HistoryUpdate[] = [named("2026-12-14", "a", "2026-12-16"), named("2026-12-15", "a", "2026-12-18")];
        expect(short(chart(updates, "2026-12-16", "2026-12-16").etaLines)).toEqual([["16", false, 0, 100, 2, 0]]);
        expect(short(chart([...updates, update("2026-12-16")], "2026-12-16").etaLines).map(([eta, current]) => [eta, current])).toEqual([
            ["16", false],
            ["18", false],
        ]);
    });

    it("never start off a solid line or run backwards, for any history (364:G29)", () => {
        for (const seed of SEEDS) {
            const c: Case = scenario(seed);
            const got: Chart | null = draw(c);
            for (const l of got?.etaLines ?? []) {
                expect(got!.lines.some((s) => s.engineer === l.engineer && s.points.some((p) => p.at === l.from.at && p.value === l.from.value)), `seed ${seed}`).toBe(true);
                expect(l.to.at, `seed ${seed}`).toBeGreaterThan(l.from.at);
                expect(l.to.at).toBeLessThan(got!.days.length);
                expect(l.to.value).toBeGreaterThanOrEqual(0);
                if (l.current) {
                    expect(c.closedOn).toBeNull();
                    expect(l.eta > c.today).toBe(true);
                }
            }
        }
    });
});

describe("the chart's engineers", () => {
    it("have a line each, named from their newest update, in name order (364:G31)", () => {
        const got: Chart = chart([
            named("2026-12-14", "a", "2026-12-18", { engineer: 2, login: "zed" }),
            named("2026-12-15", "a", "2026-12-18", { engineer: 1, login: "old" }),
            update("2026-12-16", { engineer: 1, login: "bea", noChange: true }),
        ]);
        expect(got.engineers).toEqual([{ engineer: 1, login: "bea" }, { engineer: 2, login: "zed" }]);
        expect(got.lines.map((l) => l.engineer).sort()).toEqual([1, 2]);
    });
});
