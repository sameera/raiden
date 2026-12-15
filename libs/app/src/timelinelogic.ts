// The Timeline's pure logic (epic #264, story #273): placement of sprints under milestones, the
// axis range, the today line and milestone status. It reads only the Grooming load's answer.
import type { Milestone, Objective, Sprint } from "./groomingsync.ts";
import { localToday } from "./progress.ts";

const DAY_MS: number = 24 * 60 * 60 * 1000;

// A milestone's due date as a calendar date read in UTC, as GitHub's milestone page shows it.
export function dueDate(m: Milestone): string | null {
    if (!m.due) {
        return null;
    }
    const t: number = Date.parse(m.due);
    return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

// The local calendar day a closed milestone was closed (D3), or null when it has no close date.
export function closeDay(m: Milestone): string | null {
    if (m.state !== "CLOSED" || !m.closed) {
        return null;
    }
    const t: number = Date.parse(m.closed);
    return Number.isNaN(t) ? null : localToday(new Date(t));
}

export function bySprintDate(a: Sprint, b: Sprint): number {
    return a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id);
}

export interface Placement {
    // Milestones with a due date, by due date then number. Open ones always; closed ones with a
    // close date only when asked for.
    dated: { milestone: Milestone; due: string; closed: string | null }[];
    // Each dated milestone's sprints, by milestone id, in start-date order.
    under: Map<string, Sprint[]>;
    // Sprints that start after every candidate's due date.
    loose: Sprint[];
}

// A sprint's saved choice by sprint id (epic #311, D1): a milestone id, or null for "no milestone".
// A sprint nobody has dragged has no entry. These are three different states.
export type Choices = Map<string, string | null>;

// No saved choices: every sprint goes by its dates.
export const NO_CHOICES: Choices = new Map();

// The one placement rule both pages use (epic #311, D3; epic #264, D4). The saved choice comes
// first: a removed sprint (null) is loose, and a sprint chosen for a usable milestone goes there,
// even when the milestone is due before the sprint starts. Otherwise the sprint goes to the
// candidate milestone with the earliest due date on or after the sprint's start; ties go to the
// lower number. Candidates are the open milestones with a due date. With withClosed (the Timeline),
// a closed milestone with a due date counts too, but only for a sprint that starts on or before the
// day it closed (G9); for a choice that close day is the only date test. A choice whose milestone
// is not usable stays unread and the date rule decides. A sprint with no place is loose. The
// delivered switch never reaches this function (G11).
export function placement(sprints: Sprint[], milestones: Milestone[], choices: Choices, withClosed: boolean = false): Placement {
    const dated: Placement["dated"] = [];
    for (const m of milestones) {
        const due: string | null = dueDate(m);
        if (due === null) {
            continue;
        }
        if (m.state !== "CLOSED") {
            dated.push({ milestone: m, due, closed: null });
        } else if (withClosed) {
            const closed: string | null = closeDay(m);
            if (closed !== null) {
                dated.push({ milestone: m, due, closed });
            }
        }
    }
    dated.sort((a, b) => a.due.localeCompare(b.due) || a.milestone.number - b.milestone.number);
    const under: Map<string, Sprint[]> = new Map(dated.map((d) => [d.milestone.id, []]));
    const loose: Sprint[] = [];
    for (const s of [...sprints].sort(bySprintDate)) {
        const choice: string | null | undefined = choices.get(s.id);
        if (choice === null) {
            loose.push(s);
            continue;
        }
        const chosen = choice === undefined ? undefined : dated.find((d) => d.milestone.id === choice && (d.closed === null || d.closed >= s.start));
        const placing = chosen ?? dated.find((d) => d.due >= s.start && (d.closed === null || d.closed >= s.start));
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

// days of a delivered milestone: positive after the due date, negative before it.
export type Status =
    | { kind: "overdue"; days: number }
    | { kind: "in-progress" }
    | { kind: "next" }
    | { kind: "planned" }
    | { kind: "delivered"; closed: string; days: number };

function plural(n: number): string {
    return `${n} ${n === 1 ? "day" : "days"}`;
}

export function statusText(s: Status, format: (day: string) => string = (d) => d): string {
    switch (s.kind) {
        case "overdue":
            return `Overdue by ${s.days} ${s.days === 1 ? "day" : "days"}`;
        case "delivered":
            return `Delivered ${format(s.closed)}, ${s.days === 0 ? "on its due date" : s.days < 0 ? `${plural(-s.days)} before its due date` : `${plural(s.days)} after its due date`}`;
        case "in-progress":
            return "In progress";
        case "next":
            return "Next";
        default:
            return "Planned";
    }
}

// The status of every dated milestone, by milestone id (D6, G16, G17): Delivered for a closed one. The first that applies:
// Overdue, In progress, Next, Planned. Next is the earliest-due open milestone due on or after
// today that is not In progress.
export function statuses(place: Placement, today: string, current: Sprint | null): Map<string, Status> {
    const out: Map<string, Status> = new Map();
    let nextTaken = false;
    for (const { milestone, due, closed } of place.dated) {
        if (closed !== null) {
            out.set(milestone.id, { kind: "delivered", closed, days: dayNumber(closed) - dayNumber(due) });
        } else if (today > due) {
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

// One block of a milestone on the lane: a run of neighbouring columns whose sprints all sit under
// that milestone (epic #311, D10). A milestone whose sprints are apart has one block for each run.
export interface LaneBlock {
    milestone: Milestone;
    due: string;
    // The axis columns the block spans, 0-based, inclusive.
    first: number;
    last: number;
}

export interface Run {
    first: number;
    last: number;
}

export interface Layout {
    range: Sprint[];
    // Every run of every milestone, left to right.
    blocks: LaneBlock[];
    // Open dated milestones that hold no column in range (D7, G18).
    offAxis: { milestone: Milestone; due: string }[];
    // Open milestones with no due date (G19).
    undated: Milestone[];
    // The runs of in-range sprints under no milestone, left to right.
    noMilestone: Run[];
    // The sprints in range whose blocks are hidden because they sit under a hidden delivered
    // milestone (G11). Their columns stay, and they end the run beside them.
    hidden: Set<string>;
}

// The shading inside one block, as fractions of the block's width (epic #311, G31). Elapsed time
// runs from the block's left edge up to today, or up to the due date for an overdue milestone;
// overdue time runs from the due date to today. Neither leaves the block, so a milestone due
// before the block's first column shades from the block's left edge only.
export function blockShading(first: number, last: number, dueAt: number, at: number, kind: Status["kind"]): { elapsed: number; over: { left: number; width: number } | null } {
    const left: number = first;
    const right: number = last + 1;
    const width: number = right - left;
    const clamp = (x: number): number => Math.max(left, Math.min(right, x));
    const elapsed: number = kind === "delivered" ? 0 : (clamp(kind === "overdue" ? Math.min(dueAt, at) : at) - left) / width;
    if (kind !== "overdue") {
        return { elapsed, over: null };
    }
    const from: number = clamp(dueAt);
    const to: number = clamp(at);
    return { elapsed, over: to > from ? { left: (from - left) / width, width: (to - from) / width } : null };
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

export function layout(sprints: Sprint[], milestones: Milestone[], today: string, current: Sprint | null, showDelivered: boolean = false, choices: Choices = NO_CHOICES): Layout {
    const place: Placement = placement(sprints, milestones, choices, true);
    const range: Sprint[] = axisRange(sprints, today, current);
    // Each sprint's milestone id, or null for none, and the sprints under a hidden delivered milestone.
    const owner: Map<string, string | null> = new Map(place.loose.map((s) => [s.id, null]));
    const hidden: Set<string> = new Set();
    const shown: Set<string> = new Set();
    const dueOf: Map<string, string> = new Map();
    for (const { milestone, due, closed } of place.dated) {
        dueOf.set(milestone.id, due);
        for (const s of place.under.get(milestone.id)!) {
            owner.set(s.id, milestone.id);
            if (closed !== null && !showDelivered) {
                hidden.add(s.id);
            }
        }
    }
    // A run is a group of neighbouring columns with one owner. A hidden column ends the run.
    const blocks: LaneBlock[] = [];
    const noMilestone: Run[] = [];
    const byId: Map<string, Milestone> = new Map(place.dated.map((d) => [d.milestone.id, d.milestone]));
    let open: { owner: string | null; first: number } | null = null;
    const close = (last: number): void => {
        if (open === null) {
            return;
        }
        if (open.owner === null) {
            noMilestone.push({ first: open.first, last });
        } else {
            blocks.push({ milestone: byId.get(open.owner)!, due: dueOf.get(open.owner)!, first: open.first, last });
            shown.add(open.owner);
        }
        open = null;
    };
    range.forEach((s, i) => {
        const who: string | null = owner.get(s.id) ?? null;
        if (hidden.has(s.id)) {
            close(i - 1);
        } else if (open === null || open.owner !== who) {
            close(i - 1);
            open = { owner: who, first: i };
        }
    });
    close(range.length - 1);
    const offAxis: Layout["offAxis"] = place.dated.filter((d) => d.closed === null && !shown.has(d.milestone.id)).map((d) => ({ milestone: d.milestone, due: d.due }));
    const undated: Milestone[] = milestones.filter((m) => m.state !== "CLOSED" && dueDate(m) === null).sort((a, b) => a.number - b.number);
    return { range, blocks, offAxis, undated, noMilestone, hidden: new Set(range.filter((s) => hidden.has(s.id)).map((s) => s.id)) };
}

// The blocks Tab visits, left to right: each milestone block before the sprint blocks under it,
// every shown sprint block, and never the "No milestone" block (D8, G25).
export type FocusStop = { kind: "milestone" | "sprint"; id: string; first?: number };

export function focusOrder(lay: Layout): FocusStop[] {
    const starts: Map<number, LaneBlock> = new Map(lay.blocks.map((b) => [b.first, b]));
    const out: FocusStop[] = [];
    lay.range.forEach((s, i) => {
        const b: LaneBlock | undefined = starts.get(i);
        if (b) {
            out.push({ kind: "milestone", id: b.milestone.id, first: b.first });
        }
        if (!lay.hidden.has(s.id)) {
            out.push({ kind: "sprint", id: s.id });
        }
    });
    return out;
}

// What a sprint's card shows (D8, G24): its dates, goal, every objective in rank order and the
// milestone it leads to.
export interface SprintCard {
    name: string;
    start: string;
    end: string;
    goal: string;
    objectives: string[];
    milestone: { title: string; due: string } | null;
}

export function sprintCard(s: Sprint, goal: string, objectives: Objective[], under: { milestone: Milestone; due: string } | null): SprintCard {
    return {
        name: s.name,
        start: s.start,
        end: s.end,
        goal: goal.trim(),
        objectives: objectives.map((o) => o.text),
        milestone: under ? { title: under.milestone.title, due: under.due } : null,
    };
}

// What a milestone's card shows for its sprints: all of them, not only those in range, each with
// its goal or else its first objective.
export function milestoneCard(sprints: Sprint[], goals: Record<string, string>, objectives: Record<string, Objective[]>): { count: number; sprints: { name: string; summary: string }[] } {
    return {
        count: sprints.length,
        sprints: sprints.map((s) => ({ name: s.name, summary: (goals[s.id] ?? "").trim() || (objectives[s.id]?.[0]?.text ?? "") })),
    };
}

// What the narrow-window list shows (D9, G28): the open dated milestones in due order, each with
// its sprints from the axis range; then the in-range sprints under no milestone; then the open
// milestones with no due date. It reads the same placement and range as the axis, so crossing the
// breakpoint never changes what data is shown.
export interface NarrowList {
    milestones: { milestone: Milestone; due: string; sprints: Sprint[] }[];
    loose: Sprint[];
    undated: Milestone[];
}

export function narrowList(sprints: Sprint[], milestones: Milestone[], today: string, current: Sprint | null, choices: Choices = NO_CHOICES): NarrowList {
    const place: Placement = placement(sprints, milestones, choices, true);
    const lay: Layout = layout(sprints, milestones, today, current, false, choices);
    const inRange: Set<string> = new Set(lay.range.map((s) => s.id));
    return {
        milestones: place.dated.filter((d) => d.closed === null).map((d) => ({ milestone: d.milestone, due: d.due, sprints: place.under.get(d.milestone.id)!.filter((s) => inRange.has(s.id)) })),
        loose: place.loose.filter((s) => inRange.has(s.id)),
        undated: lay.undated,
    };
}

// Where a calendar date sits, in columns from the axis's left edge, by the today line's rule:
// inside a sprint's column at the date's share of its days; in a gap, at the left edge of the next
// column; before the first sprint, at 0; after the last, at the right end. Due flags, the elapsed
// ground and month labels use it, so they line up with the today line.
export function dateColumn(range: Sprint[], date: string): number {
    for (let i = 0; i < range.length; i++) {
        const s: Sprint = range[i]!;
        if (date < s.start) {
            return i;
        }
        if (date <= s.end) {
            const days: number = dayNumber(s.end) - dayNumber(s.start) + 1;
            return i + (dayNumber(date) - dayNumber(s.start)) / days;
        }
    }
    return range.length;
}

const MONTH_NAMES: string[] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The month labels over the axis: the first sprint's month at the left edge, then each first day
// of a month the axis reaches. The year shows on the first label and on each January.
export function monthMarks(range: Sprint[]): { month: string; year: string; at: number }[] {
    if (range.length === 0) {
        return [];
    }
    const first: string = range[0]!.start;
    const last: string = range[range.length - 1]!.end;
    let y: number = Number(first.slice(0, 4));
    let m: number = Number(first.slice(5, 7));
    const out: { month: string; year: string; at: number }[] = [{ month: MONTH_NAMES[m - 1]!, year: String(y), at: 0 }];
    for (;;) {
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
        const day: string = `${y}-${String(m).padStart(2, "0")}-01`;
        if (day > last) {
            break;
        }
        const at: number = dateColumn(range, day);
        // A month that starts within half a column of the left edge takes the edge label's place.
        if (out.length === 1 && at < 0.5) {
            out.pop();
            out.push({ month: MONTH_NAMES[m - 1]!, year: String(y), at: 0 });
            continue;
        }
        out.push({ month: MONTH_NAMES[m - 1]!, year: m === 1 ? String(y) : "", at });
    }
    return out;
}
