// Story #395 (epic #364): the pure rules of the History tab, over any history.
import { describe, expect, it } from "vitest";
import type { Sprint } from "./groomingsync.ts";
import type { SprintAnswer } from "./issuefacts.tsx";
import { dayList, gapRange, historySprint, runningSteps, type GapRange, type HistoryDay, type HistorySprint, type HistoryUpdate, type RunningStep } from "./history.ts";

const TODAY: string = "2026-12-20";

function update(day: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate {
    return { day, engineer: 1, login: "ada", words: "", nextStep: "", eta: "", blocked: false, noChange: false, ...extra };
}

// A small seeded generator, so a failing history can be replayed.
function seeded(seed: number): (below: number) => number {
    let s: number = seed;
    return (below: number): number => {
        s = (s * 48271) % 2147483647;
        return s % below;
    };
}

const day = (offset: number): string => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);

// At most one update for each engineer and day, none more than two days ahead.
function history(seed: number): HistoryUpdate[] {
    const next = seeded(seed + 1);
    const seen: Set<string> = new Set();
    const out: HistoryUpdate[] = [];
    for (let n = next(25); n > 0; n--) {
        const engineer: number = 1 + next(3);
        const at: string = day(next(12) - 9);
        if (seen.has(`${engineer} ${at}`)) {
            continue;
        }
        seen.add(`${engineer} ${at}`);
        const nextStep: string = ["", "", "build", "Build", "build ", "ship"][next(6)]!;
        out.push(update(at, { engineer, login: ["cy", "Ada", "bob"][engineer - 1]!, words: `${engineer} ${at}`, nextStep, eta: nextStep === "" ? "" : day(next(6) - 2), blocked: next(4) === 0, noChange: next(4) === 0 }));
    }
    return out.sort(() => next(3) - 1);
}

interface Step {
    text: string;
    etas: string[];
}

// The running step of one engineer before and after each of their updates, the slow and plain way.
function walk(updates: HistoryUpdate[], engineer: number): { at: HistoryUpdate; before: Step | null; after: Step | null }[] {
    let step: Step | null = null;
    return updates
        .filter((u) => u.engineer === engineer)
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((at) => {
            const before: Step | null = step;
            if (at.nextStep === "") {
                step = at.blocked || at.noChange ? step : null;
            } else {
                step = step?.text === at.nextStep ? { text: step.text, etas: [...step.etas, at.eta] } : { text: at.nextStep, etas: [at.eta] };
            }
            return { at, before, after: step };
        });
}

const SEEDS: number[] = Array.from({ length: 500 }, (_, i) => i);

describe("the day list", () => {
    it("holds every update exactly once, unchanged, for any history (364:G1)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            const listed: HistoryUpdate[] = dayList(updates, TODAY).flatMap((d) => d.entries).map(({ previousEta: _, ...u }) => u);
            const key = (u: HistoryUpdate): string => JSON.stringify([u.day, u.engineer, u.login, u.words, u.nextStep, u.eta, u.blocked, u.noChange]);
            expect(listed.map(key).sort(), `seed ${seed}`).toEqual(updates.map(key).sort());
        }
    });

    it("runs newest first, with updates dated ahead under today, in name order, for any history (364:G14)", () => {
        for (const seed of SEEDS) {
            const days: HistoryDay[] = dayList(history(seed), TODAY);
            const shown: string[] = days.map((d) => d.day);
            expect(shown, `seed ${seed}`).toEqual([...new Set(shown)].sort().reverse());
            for (const d of days) {
                expect(d.entries.length).toBeGreaterThan(0);
                for (const e of d.entries) {
                    expect(d.day).toBe(e.day > TODAY ? TODAY : e.day);
                }
                const order: string[] = d.entries.map((e) => e.login.toLowerCase());
                expect(order).toEqual([...order].sort());
                d.entries.forEach((e, i) => {
                    const next = d.entries[i + 1];
                    if (next && next.engineer === e.engineer) {
                        expect(e.day > next.day).toBe(true);
                    }
                });
            }
        }
    });

    it("lists two updates that count as today's, the later date first (364:G14)", () => {
        const days: HistoryDay[] = dayList([update(TODAY, { words: "a" }), update("2026-12-22", { words: "c" }), update("2026-12-21", { words: "b" })], TODAY);
        expect(days).toHaveLength(1);
        expect(days[0]!.entries.map((e) => e.words)).toEqual(["c", "b", "a"]);
    });

    it("gives the earlier ETA exactly when the update moved its step's ETA, for any history (364:G15)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            const listed = dayList(updates, TODAY).flatMap((d) => d.entries);
            for (const engineer of [1, 2, 3]) {
                for (const { at, before } of walk(updates, engineer)) {
                    const was: string | undefined = before && before.text === at.nextStep ? before.etas[before.etas.length - 1] : undefined;
                    const found = listed.find((e) => e.engineer === engineer && e.day === at.day)!;
                    expect(found.previousEta, `seed ${seed} ${at.day}`).toBe(was === at.eta ? undefined : was);
                }
            }
        }
    });
});

describe("the running steps", () => {
    it("are each engineer's unfinished step with its latest and first ETA, for any history (364:G20, 364:G22)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            const got: RunningStep[] = runningSteps(updates);
            const want = [1, 2, 3].flatMap((engineer) => {
                const steps = walk(updates, engineer);
                const last = steps[steps.length - 1];
                if (!last?.after) {
                    return [];
                }
                const etas: string[] = last.after.etas;
                return [{ engineer, login: last.at.login, text: last.after.text, eta: etas[etas.length - 1]!, firstEta: etas[0]!, moved: etas.some((e) => e !== etas[0]), newest: last.at.day }];
            });
            want.sort((a, b) => b.newest.localeCompare(a.newest) || a.login.toLowerCase().localeCompare(b.login.toLowerCase()));
            expect(got, `seed ${seed}`).toEqual(want.map(({ newest: _, ...s }) => s));
        }
    });

    it("join updates into one step only for identical text with nothing ending it between (364:G22)", () => {
        const a = (d: string, text: string, eta: string, extra: Partial<HistoryUpdate> = {}): HistoryUpdate => update(d, { nextStep: text, eta: text === "" ? "" : eta, ...extra });
        const eta = (...updates: HistoryUpdate[]): [string, string] | [] => {
            const [step] = runningSteps(updates);
            return step ? [step.firstEta, step.eta] : [];
        };
        const first: HistoryUpdate = a("2026-12-14", "build", "2026-12-15");
        expect(eta(first, a("2026-12-15", "build", "2026-12-17"))).toEqual(["2026-12-15", "2026-12-17"]);
        for (const other of ["Build", "build ", "bui ld"]) {
            expect(eta(first, a("2026-12-15", other, "2026-12-17"))).toEqual(["2026-12-17", "2026-12-17"]);
        }
        for (const between of [a("2026-12-15", "", ""), a("2026-12-15", "ship", "2026-12-16")]) {
            expect(eta(first, between, a("2026-12-16", "build", "2026-12-18"))).toEqual(["2026-12-18", "2026-12-18"]);
        }
        for (const mark of [{ noChange: true }, { blocked: true }]) {
            expect(eta(first, a("2026-12-15", "", "", mark), a("2026-12-16", "build", "2026-12-18"))).toEqual(["2026-12-15", "2026-12-18"]);
        }
    });

    it("are none once every engineer's step ended (364:G21)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            const ended: HistoryUpdate[] = [1, 2, 3].map((engineer) => update("2026-12-23", { engineer }));
            expect(runningSteps([...updates, ...ended]), `seed ${seed}`).toEqual([]);
        }
    });
});

const sprint = (id: string, start: string, end: string): Sprint => ({ id, field: "F", iteration: id, name: id, start, end, synced: true });
const weekend = (date: string): boolean => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

// A sprint around today, and for two runs in three the day the issue closed.
function span(seed: number): { current: HistorySprint; from: string; closedOn: string | null } {
    const next = seeded(seed + 7001);
    const from: string = day(-next(13));
    return { current: { status: "current", sprint: sprint("S1", from, day(next(6))) }, from, closedOn: next(3) === 0 ? null : day(next(18) - 14) };
}

// The days from one date to another, both included.
function between(from: string, to: string): string[] {
    const out: string[] = [];
    for (let offset = -40; offset <= 10; offset++) {
        const at: string = day(offset);
        if (at >= from && at <= to) {
            out.push(at);
        }
    }
    return out;
}

describe("the days with no update (story #396)", () => {
    const silent = (days: HistoryDay[]): string[] => days.filter((d) => d.entries.length === 0).map((d) => d.day);

    it("are each weekday from the sprint's start to today with nothing shown on it, in its place, for any history (364:G16, 364:G11, 364:G14)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = seed % 5 === 0 ? [] : history(seed);
            const { current, from } = span(seed);
            const days: HistoryDay[] = dayList(updates, TODAY, gapRange(current, TODAY, null));
            const shown: Set<string> = new Set(updates.map((u) => (u.day > TODAY ? TODAY : u.day)));
            expect(silent(days), `seed ${seed}`).toEqual(between(from, TODAY).filter((d) => !weekend(d) && !shown.has(d)).reverse());
            expect(days.map((d) => d.day), `seed ${seed}`).toEqual([...new Set(days.map((d) => d.day))].sort().reverse());
            expect(days.filter((d) => d.entries.length > 0), `seed ${seed}`).toEqual(dayList(updates, TODAY));
        }
    });

    it("mark a day No change exactly when it has updates and all are no change, keeping each, for any history (364:G17)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            for (const d of dayList(updates, TODAY, gapRange(span(seed).current, TODAY, null))) {
                const there: HistoryUpdate[] = updates.filter((u) => (u.day > TODAY ? TODAY : u.day) === d.day);
                expect(d.entries, `seed ${seed} ${d.day}`).toHaveLength(there.length);
                expect(d.noChange, `seed ${seed} ${d.day}`).toBe(there.length > 0 && there.every((u) => u.noChange));
            }
        }
    });

    it("never fall after the day the issue closed, for any history (364:G18)", () => {
        for (const seed of SEEDS) {
            const updates: HistoryUpdate[] = history(seed);
            const { current, from, closedOn } = span(seed);
            const closed: string = closedOn ?? day(-3);
            const shown: Set<string> = new Set(updates.map((u) => (u.day > TODAY ? TODAY : u.day)));
            expect(silent(dayList(updates, TODAY, gapRange(current, TODAY, closed))), `seed ${seed}`).toEqual(between(from, closed < TODAY ? closed : TODAY).filter((d) => !weekend(d) && !shown.has(d)).reverse());
        }
        // Closed on a day Raiden was not told: nothing is claimed.
        expect(gapRange(span(1).current, TODAY, "")).toBeNull();
    });

    it("never fall on a weekend, outside the current sprint or while the sprint is not known, for any history (364:G19)", () => {
        const sprints: Sprint[] = [sprint("old", day(-30), day(-17)), sprint("now", day(-6), day(3)), sprint("overlap", day(-2), day(8))];
        const answers: SprintAnswer[] = [{ status: "sprint", name: "x" }, { status: "unplanned" }, { status: "elsewhere" }, { status: "loading" }, { status: "unknown" }];
        for (const seed of SEEDS) {
            const next = seeded(seed + 9001);
            const answer: SprintAnswer = answers[next(answers.length)]!;
            const band: string | null = ["old", "now", "overlap", null][next(4)]!;
            const placement: HistorySprint = historySprint(answer, band, sprints, TODAY);
            const gaps: GapRange | null = gapRange(placement, TODAY, null);
            const found: string[] = silent(dayList(history(seed), TODAY, gaps));
            expect(found.filter(weekend), `seed ${seed}`).toEqual([]);
            if (answer.status !== "sprint" || band !== "now") {
                expect(found, `seed ${seed}`).toEqual([]);
                expect(placement.status).toBe(answer.status === "loading" || answer.status === "unknown" ? answer.status : "other");
            } else {
                expect(found.every((d) => d >= day(-6) && d <= TODAY), `seed ${seed}`).toBe(true);
            }
        }
        expect(historySprint({ status: "sprint", name: "x" }, "now", sprints, TODAY)).toEqual({ status: "current", sprint: sprints[1] });
    });
});
