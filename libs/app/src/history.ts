// The issue's history (epic #364, story #395). The page asks Raiden's backend for every saved update
// of one issue (D1) and works out from that one answer the days it lists and each engineer's running
// step (D4, D7, D8, D11, D13). Given the issue's sprint, it also lists the days with no update
// (story #396, D6). The chart's arithmetic (story #397) is in chart.ts. The updates are never stored.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord } from "./backlogload.ts";
import type { Sprint } from "./groomingsync.ts";
import type { SprintAnswer } from "./issuefacts.tsx";
import { currentSprint } from "./progress.ts";

export const HISTORY_PATH: string = "/updates/history";

export interface HistoryUpdate {
    // The date the engineer gave the update, "YYYY-MM-DD".
    day: string;
    // Tells engineers apart inside one answer, and means nothing outside it (D3).
    engineer: number;
    login: string;
    words: string;
    nextStep: string;
    eta: string;
    blocked: boolean;
    noChange: boolean;
}

export interface HistoryEntry extends HistoryUpdate {
    // The same step's ETA before this update moved it.
    previousEta?: string;
}

export interface HistoryDay {
    // The day the entries are listed under (D4).
    day: string;
    // None on a day with no update.
    entries: HistoryEntry[];
    // Every update on the day was marked as no change.
    noChange: boolean;
}

// Whether the issue is in the current sprint, or why that cannot be said (D6).
export type HistorySprint = { status: "current"; sprint: Sprint } | { status: "other" } | { status: "loading" } | { status: "unknown" };

// The first and last date a day with no update may fall on.
export interface GapRange {
    from: string;
    to: string;
}

export interface RunningStep {
    engineer: number;
    // The name on the engineer's newest update (D3).
    login: string;
    text: string;
    eta: string;
    firstEta: string;
    // Some update changed the ETA, even if a later one moved it back (D13).
    moved: boolean;
}

// Why no history shows. "not-a-member" is a refusal on a public repository (epic #393, D5).
export type HistoryFailure = "too-long" | "not-a-member" | "failed";
export type HistoryRead = { ok: true; updates: HistoryUpdate[] } | { ok: false; why: HistoryFailure };

function validDay(value: unknown): value is string {
    if (typeof value !== "string") {
        return false;
    }
    const date: Date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readUpdate(value: unknown): HistoryUpdate | null {
    if (!isRecord(value)) {
        return null;
    }
    const { day, engineer, login, words, nextStep, eta, blocked, noChange } = value;
    if (!validDay(day) || typeof engineer !== "number" || typeof login !== "string" || typeof words !== "string" || typeof nextStep !== "string" || typeof eta !== "string" || typeof blocked !== "boolean" || typeof noChange !== "boolean") {
        return null;
    }
    if (nextStep !== "" && !validDay(eta)) {
        return null;
    }
    return { day, engineer, login, words, nextStep, eta, blocked, noChange };
}

// Every update of the issue, or why none can be shown. A partly readable answer counts as none.
export async function loadHistory(gateway: GitHubGateway, repo: string, issue: number, today: string): Promise<HistoryRead> {
    const [owner, name] = repo.split("/");
    let result: GitHubResult;
    try {
        result = await gateway.request({ to: "backend", path: HISTORY_PATH, method: "POST", body: { owner, name, issue, today } });
    } catch {
        return { ok: false, why: "failed" };
    }
    if (!result.ok) {
        return { ok: false, why: result.reason === "history-too-long" ? "too-long" : result.reason === "not-a-member" ? "not-a-member" : "failed" };
    }
    if (!isRecord(result.body) || !Array.isArray(result.body.updates)) {
        return { ok: false, why: "failed" };
    }
    const updates: (HistoryUpdate | null)[] = result.body.updates.map(readUpdate);
    return updates.includes(null) ? { ok: false, why: "failed" } : { ok: true, updates: updates as HistoryUpdate[] };
}

// A calendar date as "Dec 4", with the year when it is not this year's.
export function formatDate(date: string, today: string, weekday?: "short"): string {
    return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
        weekday,
        month: "short",
        day: "numeric",
        year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
        timeZone: "UTC",
    });
}

export const byName = (a: string, b: string): number => {
    const x: string = a.toLowerCase();
    const y: string = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
};

// One step of one engineer, with every update that named it. Dates are the updates' own.
export interface StepRun {
    engineer: number;
    text: string;
    said: { day: string; eta: string; noChange: boolean }[];
    // The date of the update that ended the step, or null while it runs.
    endedOn: string | null;
}

interface Step {
    text: string;
    eta: string;
    firstEta: string;
    moved: boolean;
    run: StepRun;
}

interface Walked {
    entries: HistoryEntry[];
    steps: RunningStep[];
    runs: StepRun[];
}

// Takes each engineer's updates in own-date order. A step carries on while the updates name the same
// text, and ends when one names another, or names none and carries neither mark (D7, D8).
function walk(updates: HistoryUpdate[]): Walked {
    const running: Map<number, Step> = new Map();
    const newest: Map<number, HistoryUpdate> = new Map();
    const runs: StepRun[] = [];
    const entries: HistoryEntry[] = [...updates]
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((u: HistoryUpdate): HistoryEntry => {
            newest.set(u.engineer, u);
            const step: Step | undefined = running.get(u.engineer);
            const said = { day: u.day, eta: u.eta, noChange: u.noChange };
            if (u.nextStep === "") {
                if (step && !u.blocked && !u.noChange) {
                    step.run.endedOn = u.day;
                    running.delete(u.engineer);
                }
                return u;
            }
            if (step?.text !== u.nextStep) {
                if (step) {
                    step.run.endedOn = u.day;
                }
                const run: StepRun = { engineer: u.engineer, text: u.nextStep, said: [said], endedOn: null };
                runs.push(run);
                running.set(u.engineer, { text: u.nextStep, eta: u.eta, firstEta: u.eta, moved: false, run });
                return u;
            }
            step.run.said.push(said);
            if (step.eta === u.eta) {
                return u;
            }
            running.set(u.engineer, { ...step, eta: u.eta, moved: true });
            return { ...u, previousEta: step.eta };
        });
    const steps: RunningStep[] = [...running]
        .map(([engineer, step]) => ({ engineer, last: newest.get(engineer)!, step }))
        // The engineer with the newest update comes first (D13).
        .sort((a, b) => b.last.day.localeCompare(a.last.day) || byName(a.last.login, b.last.login))
        .map(({ engineer, last, step: { text, eta, firstEta, moved } }) => ({ engineer, login: last.login, text, eta, firstEta, moved }));
    return { entries, steps, runs };
}

// `answer` and `band` are the placement behind the sheet's Sprint fact, so the two always agree (D6).
export function historySprint(answer: SprintAnswer, band: string | null | undefined, sprints: Sprint[] | undefined, today: string): HistorySprint {
    if (answer.status === "loading" || answer.status === "unknown") {
        return { status: answer.status };
    }
    const current: Sprint | null = currentSprint(sprints ?? [], today);
    return current && answer.status === "sprint" && current.id === band ? { status: "current", sprint: current } : { status: "other" };
}

// From the current sprint's first day to today, or to the day the issue closed. `closedOn` is null for
// an open issue, and "" for a closed one whose day is not known, which gets no range.
export function gapRange(placement: HistorySprint, today: string, closedOn: string | null): GapRange | null {
    if (placement.status !== "current" || closedOn === "") {
        return null;
    }
    return { from: placement.sprint.start, to: closedOn !== null && closedOn < today ? closedOn : today };
}

// Monday to Friday after one date, up to and including another. Counted by whole weeks, so a far
// ETA costs no more than a near one.
export function weekdaysAfter(after: string, to: string): number {
    const from: number = Date.parse(`${after}T00:00:00Z`);
    const days: number = Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - from) / 86400000));
    let count: number = Math.floor(days / 7) * 5;
    for (let i = 1; i <= days % 7; i++) {
        const weekday: number = new Date(from + i * 86400000).getUTCDay();
        if (weekday !== 0 && weekday !== 6) {
            count++;
        }
    }
    return count;
}

// Monday to Friday, from the range's first date to its last.
export function weekdays({ from, to }: GapRange): string[] {
    const out: string[] = [];
    for (let at = new Date(`${from}T00:00:00Z`); at.toISOString().slice(0, 10) <= to; at.setUTCDate(at.getUTCDate() + 1)) {
        if (at.getUTCDay() !== 0 && at.getUTCDay() !== 6) {
            out.push(at.toISOString().slice(0, 10));
        }
    }
    return out;
}

// The days to list, newest first: those with something to show, and the weekdays of `gaps` with no
// update. An update dated ahead sits under today. Engineers on one day go in name order, and one
// engineer's updates with the later date first (D4).
export function dayList(updates: HistoryUpdate[], today: string, gaps: GapRange | null = null): HistoryDay[] {
    const days: Map<string, HistoryEntry[]> = new Map();
    const names: Map<number, string> = new Map();
    for (const entry of walk(updates).entries) {
        const shown: string = entry.day > today ? today : entry.day;
        days.set(shown, [...(days.get(shown) ?? []), entry]);
        names.set(entry.engineer, entry.login);
    }
    for (const day of gaps ? weekdays(gaps) : []) {
        if (!days.has(day)) {
            days.set(day, []);
        }
    }
    return [...days]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([day, entries]) => ({
            day,
            noChange: entries.length > 0 && entries.every((e) => e.noChange),
            entries: entries.sort((a, b) => byName(names.get(a.engineer)!, names.get(b.engineer)!) || a.engineer - b.engineer || b.day.localeCompare(a.day)),
        }));
}

export function runningSteps(updates: HistoryUpdate[]): RunningStep[] {
    return walk(updates).steps;
}

export function stepRuns(updates: HistoryUpdate[]): StepRun[] {
    return walk(updates).runs;
}
