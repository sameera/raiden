// Story #395 (epic #364): the pure rules of the History tab, over any history.
import { describe, expect, it } from "vitest";
import { dayList, runningSteps, type HistoryDay, type HistoryUpdate, type RunningStep } from "./history.ts";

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
