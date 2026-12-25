// The issue's history (epic #364, story #395). The page asks Raiden's backend for every saved update
// of one issue (D1) and works out from that one answer the days it lists and each engineer's running
// step (D4, D7, D8, D11, D13). The updates are never stored.
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import { isRecord } from "./backlogload.ts";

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
    entries: HistoryEntry[];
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

export type HistoryRead = { ok: true; updates: HistoryUpdate[] } | { ok: false; tooLong: boolean };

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
        return { ok: false, tooLong: false };
    }
    if (!result.ok) {
        return { ok: false, tooLong: result.reason === "history-too-long" };
    }
    if (!isRecord(result.body) || !Array.isArray(result.body.updates)) {
        return { ok: false, tooLong: false };
    }
    const updates: (HistoryUpdate | null)[] = result.body.updates.map(readUpdate);
    return updates.includes(null) ? { ok: false, tooLong: false } : { ok: true, updates: updates as HistoryUpdate[] };
}

const byName = (a: string, b: string): number => {
    const x: string = a.toLowerCase();
    const y: string = b.toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
};

interface Step {
    text: string;
    eta: string;
    firstEta: string;
    moved: boolean;
}

interface Walked {
    entries: HistoryEntry[];
    steps: RunningStep[];
}

// Takes each engineer's updates in own-date order. A step carries on while the updates name the same
// text, and ends when one names another, or names none and carries neither mark (D7, D8).
function walk(updates: HistoryUpdate[]): Walked {
    const running: Map<number, Step> = new Map();
    const newest: Map<number, HistoryUpdate> = new Map();
    const entries: HistoryEntry[] = [...updates]
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((u: HistoryUpdate): HistoryEntry => {
            newest.set(u.engineer, u);
            const step: Step | undefined = running.get(u.engineer);
            if (u.nextStep === "") {
                if (!u.blocked && !u.noChange) {
                    running.delete(u.engineer);
                }
                return u;
            }
            if (step?.text !== u.nextStep) {
                running.set(u.engineer, { text: u.nextStep, eta: u.eta, firstEta: u.eta, moved: false });
                return u;
            }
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
        .map(({ engineer, last, step }) => ({ engineer, login: last.login, ...step }));
    return { entries, steps };
}

// The days with something to show, newest first. An update dated ahead sits under today. Engineers
// on one day go in name order, and one engineer's updates with the later date first (D4).
export function dayList(updates: HistoryUpdate[], today: string): HistoryDay[] {
    const days: Map<string, HistoryEntry[]> = new Map();
    const names: Map<number, string> = new Map();
    for (const entry of walk(updates).entries) {
        const shown: string = entry.day > today ? today : entry.day;
        days.set(shown, [...(days.get(shown) ?? []), entry]);
        names.set(entry.engineer, entry.login);
    }
    return [...days]
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([day, entries]) => ({
            day,
            entries: entries.sort((a, b) => byName(names.get(a.engineer)!, names.get(b.engineer)!) || a.engineer - b.engineer || b.day.localeCompare(a.day)),
        }));
}

export function runningSteps(updates: HistoryUpdate[]): RunningStep[] {
    return walk(updates).steps;
}
