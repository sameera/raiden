// The History tab's chart (epic #364, story #397). From the issue's updates and its sprint, works
// out each engineer's % remaining on the sprint's weekdays and the dashed lines to the ETAs
// (D9, D10, D11). Nothing here draws.
import type { Sprint } from "./groomingsync.ts";
import { byName, stepRuns, weekdays, weekdaysAfter, type HistoryUpdate, type StepRun } from "./history.ts";

export interface ChartPoint {
    // The position of the weekday in the chart's days.
    at: number;
    // % remaining, a whole number.
    value: number;
    // The ETA in force that day.
    eta: string;
    // An update ended the step here.
    ended: boolean;
}

// One engineer's solid line for one step.
export interface ChartLine {
    engineer: number;
    text: string;
    points: ChartPoint[];
}

export interface EtaLine {
    engineer: number;
    eta: string;
    // The ETA a running step has now; the others are drawn fainter.
    current: boolean;
    from: { at: number; value: number };
    to: { at: number; value: number };
}

export interface Chart {
    // The sprint's weekdays.
    days: string[];
    // The position of the last day a line may reach, or -1.
    last: number;
    // Those with a line, in name order, each by the name on their newest update (D3).
    engineers: { engineer: number; login: string }[];
    lines: ChartLine[];
    etaLines: EtaLine[];
}

interface Said {
    day: string;
    eta: string;
    value: number;
}

// The step's value after each update that named it. Only a weekday left until the ETA, on an update
// not marked no change, moves it, and it never reaches 0 (D9).
function valuesOf(run: StepRun, shown: (day: string) => string): Said[] {
    const first: string = shown(run.said[0]!.day);
    let value: number = 100;
    return run.said.map((said, i) => {
        const day: string = shown(said.day);
        const left: number = weekdaysAfter(day, said.eta);
        if (i > 0 && !said.noChange && left > 0) {
            value = Math.max(1, Math.round((100 * left) / weekdaysAfter(first, said.eta)));
        }
        return { day, eta: said.eta, value };
    });
}

// From a point towards 0% on the ETA, cut at the chart's edge. A weekend ETA sits at the weekday
// before it. Null when the ETA is not after the start.
function towards(days: string[], from: ChartPoint, eta: string): Pick<EtaLine, "from" | "to"> | null {
    const length: number = weekdaysAfter(days[from.at]!, eta);
    const room: number = days.length - 1 - from.at;
    if (length === 0 || room === 0) {
        return null;
    }
    const drawn: number = Math.min(length, room);
    return { from: { at: from.at, value: from.value }, to: { at: from.at + drawn, value: from.value * (1 - drawn / length) } };
}

// Null when no engineer has had an unfinished step since the sprint began. `closedOn` is null for an
// open issue, and "" for a closed one whose closing day is not known.
export function chartOf(updates: HistoryUpdate[], sprint: Sprint, today: string, closedOn: string | null): Chart | null {
    const shown = (day: string): string => (day > today ? today : day);
    const runs: StepRun[] = stepRuns(updates).filter((r) => r.endedOn === null || shown(r.endedOn) >= sprint.start);
    if (runs.length === 0) {
        return null;
    }
    const days: string[] = weekdays({ from: sprint.start, to: sprint.end });
    const newest: Map<number, HistoryUpdate> = new Map();
    for (const u of [...updates].sort((a, b) => a.day.localeCompare(b.day))) {
        newest.set(u.engineer, u);
    }
    // An open issue is drawn to today, a closed one to the later of its closing day and last update.
    const lastUpdate: string = updates.reduce((at, u) => (shown(u.day) > at ? shown(u.day) : at), "");
    const end: string = closedOn === null ? today : shown(closedOn > lastUpdate ? closedOn : lastUpdate);
    const last: number = days.filter((d) => d <= end).length - 1;
    const lines: ChartLine[] = [];
    const etaLines: EtaLine[] = [];
    for (const run of runs) {
        const said: Said[] = valuesOf(run, shown);
        const endedOn: string | null = run.endedOn === null ? null : shown(run.endedOn);
        const points: ChartPoint[] = [];
        for (let at = 0; at <= last; at++) {
            const day: string = days[at]!;
            const now: Said | undefined = said.filter((s) => s.day <= day).pop();
            if (!now) {
                continue;
            }
            const ended: boolean = endedOn !== null && endedOn <= day;
            points.push({ at, value: ended ? 0 : now.value, eta: now.eta, ended });
            if (ended) {
                break;
            }
        }
        if (points.length === 0) {
            continue;
        }
        lines.push({ engineer: run.engineer, text: run.text, points });
        const running: boolean = endedOn === null;
        const latest: string = said[said.length - 1]!.eta;
        const tip: ChartPoint = points[points.length - 1]!;
        if (running && closedOn === null && latest > today) {
            const line = towards(days, tip, latest);
            if (line) {
                etaLines.push({ engineer: run.engineer, eta: latest, current: true, ...line });
            }
        }
        const given: Set<string> = new Set(running ? [latest] : []);
        for (const { day, eta } of said) {
            if (given.has(eta)) {
                continue;
            }
            given.add(eta);
            // An ETA given before the sprint, or on a weekend, starts at the next weekday.
            const start: ChartPoint | undefined = points.find((p) => days[p.at]! >= day);
            const line = start && !start.ended ? towards(days, start, eta) : null;
            if (line) {
                etaLines.push({ engineer: run.engineer, eta, current: false, ...line });
            }
        }
    }
    const engineers = [...new Set(lines.map((l) => l.engineer))]
        .map((engineer) => ({ engineer, login: newest.get(engineer)!.login }))
        .sort((a, b) => byName(a.login, b.login) || a.engineer - b.engineer);
    return { days, last, engineers, lines, etaLines };
}

// The day the chart's text starts on: the last one with a point (D12).
export function readingStart(chart: Chart): number {
    return Math.max(0, ...chart.lines.flatMap((l) => l.points.map((p) => p.at)));
}
