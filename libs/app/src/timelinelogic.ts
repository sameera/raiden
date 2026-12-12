// The Timeline's pure logic (epic #264, story #273): placement of sprints under milestones, the
// axis range, the today line and milestone status. It reads only the Grooming load's answer.
import type { Milestone, Objective, Sprint } from "./groomingsync.ts";

const DAY_MS: number = 24 * 60 * 60 * 1000;

// A milestone's due date as a calendar date read in UTC, as GitHub's milestone page shows it.
export function dueDate(m: Milestone): string | null {
    if (!m.due) {
        return null;
    }
    const t: number = Date.parse(m.due);
    return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

export function bySprintDate(a: Sprint, b: Sprint): number {
    return a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id);
}

export interface Placement {
    // Open milestones with a due date, by due date then number.
    dated: { milestone: Milestone; due: string }[];
    // Each dated milestone's sprints, by milestone id, in start-date order.
    under: Map<string, Sprint[]>;
    // Sprints that start after every due date.
    loose: Sprint[];
}

// The one placement rule both pages use (D4): a sprint goes to the candidate milestone with the
// earliest due date on or after the sprint's start; ties go to the lower number. Candidates are
// the open milestones with a due date. A sprint with no such milestone is loose.
export function placement(sprints: Sprint[], milestones: Milestone[]): Placement {
    const dated = milestones
        .filter((m) => m.state !== "CLOSED" && dueDate(m) !== null)
        .map((m) => ({ milestone: m, due: dueDate(m)! }))
        .sort((a, b) => a.due.localeCompare(b.due) || a.milestone.number - b.milestone.number);
    const under: Map<string, Sprint[]> = new Map(dated.map((d) => [d.milestone.id, []]));
    const loose: Sprint[] = [];
    for (const s of [...sprints].sort(bySprintDate)) {
        const placing = dated.find((d) => d.due >= s.start);
        if (placing) {
            under.get(placing.milestone.id)!.push(s);
        } else {
            loose.push(s);
        }
    }
    return { dated, under, loose };
}

export function dayNumber(date: string): number {
    return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
}

// The sprints the axis shows: up to three before the anchor sprint, the anchor, and up to five
// after it (G13). The anchor is the current sprint, else the first sprint that starts after
// today, else the last sprint.
export function axisRange(sprints: Sprint[], today: string, current: Sprint | null): Sprint[] {
    const sorted: Sprint[] = [...sprints].sort(bySprintDate);
    if (sorted.length === 0) {
        return [];
    }
    let at: number = current ? sorted.findIndex((s) => s.id === current.id) : sorted.findIndex((s) => s.start > today);
    if (at < 0) {
        at = sorted.length - 1;
    }
    return sorted.slice(Math.max(0, at - 3), at + 6);
}

// Where the today line sits, in columns from the axis's left edge (G14): inside the current
// sprint's column at today's share of its days; else the left edge of the first column after
// today; else the right end of the axis.
export function todayColumn(range: Sprint[], today: string, current: Sprint | null): number {
    if (current) {
        const at: number = range.findIndex((s) => s.id === current.id);
        if (at >= 0) {
            const days: number = dayNumber(current.end) - dayNumber(current.start) + 1;
            return at + Math.min(1, Math.max(0, (dayNumber(today) - dayNumber(current.start)) / days));
        }
    }
    const next: number = range.findIndex((s) => s.start > today);
    return next >= 0 ? next : range.length;
}

export type Status = { kind: "overdue"; days: number } | { kind: "in-progress" } | { kind: "next" } | { kind: "planned" };

export function statusText(s: Status): string {
    switch (s.kind) {
        case "overdue":
            return `Overdue by ${s.days} ${s.days === 1 ? "day" : "days"}`;
        case "in-progress":
            return "In progress";
        case "next":
            return "Next";
        default:
            return "Planned";
    }
}

// The status of every open dated milestone, by milestone id (D6, G16). The first that applies:
// Overdue, In progress, Next, Planned. Next is the earliest-due open milestone due on or after
// today that is not In progress.
export function statuses(place: Placement, today: string, current: Sprint | null): Map<string, Status> {
    const out: Map<string, Status> = new Map();
    let nextTaken = false;
    for (const { milestone, due } of place.dated) {
        if (today > due) {
            out.set(milestone.id, { kind: "overdue", days: dayNumber(today) - dayNumber(due) });
        } else if (current !== null && place.under.get(milestone.id)!.some((s) => s.id === current.id)) {
            out.set(milestone.id, { kind: "in-progress" });
        } else if (!nextTaken) {
            nextTaken = true;
            out.set(milestone.id, { kind: "next" });
        } else {
            out.set(milestone.id, { kind: "planned" });
        }
    }
    return out;
}

export interface LaneBlock {
    milestone: Milestone;
    due: string;
    // The axis columns the block spans, 0-based, inclusive.
    first: number;
    last: number;
}

export interface Layout {
    range: Sprint[];
    blocks: LaneBlock[];
    // Dated open milestones that hold no column in range (D7, G18).
    offAxis: { milestone: Milestone; due: string }[];
    // Open milestones with no due date (G19).
    undated: Milestone[];
    // The columns of the in-range sprints that no milestone takes, or null when there are none.
    noMilestone: { first: number; last: number } | null;
}

// What a sprint's block shows (D5, G21): the goal, then the objectives in rank order, at most
// three with a goal and four without, and the count of the rest.
export interface SprintBlock {
    goal: string;
    shown: Objective[];
    more: number;
    empty: boolean;
}

export function sprintBlock(goal: string, objectives: Objective[]): SprintBlock {
    const text: string = goal.trim();
    const limit: number = text === "" ? 4 : 3;
    return { goal: text, shown: objectives.slice(0, limit), more: Math.max(0, objectives.length - limit), empty: text === "" && objectives.length === 0 };
}

export function layout(sprints: Sprint[], milestones: Milestone[], today: string, current: Sprint | null): Layout {
    const place: Placement = placement(sprints, milestones);
    const range: Sprint[] = axisRange(sprints, today, current);
    const column: Map<string, number> = new Map(range.map((s, i) => [s.id, i]));
    const blocks: LaneBlock[] = [];
    const offAxis: Layout["offAxis"] = [];
    for (const { milestone, due } of place.dated) {
        const cols: number[] = place.under.get(milestone.id)!.flatMap((s) => (column.has(s.id) ? [column.get(s.id)!] : []));
        if (cols.length === 0) {
            offAxis.push({ milestone, due });
        } else {
            blocks.push({ milestone, due, first: Math.min(...cols), last: Math.max(...cols) });
        }
    }
    const undated: Milestone[] = milestones.filter((m) => m.state !== "CLOSED" && dueDate(m) === null).sort((a, b) => a.number - b.number);
    const loose: Set<string> = new Set(place.loose.map((s) => s.id));
    const cols: number[] = range.flatMap((s, i) => (loose.has(s.id) ? [i] : []));
    const noMilestone = cols.length === 0 ? null : { first: cols[0]!, last: cols[cols.length - 1]! };
    return { range, blocks, offAxis, undated, noMilestone };
}
