// The carry-over band's rules (epic #324, D1, D2, D3, D8): which sprints it takes, how it groups
// them, and which drops it and the ended sprints refuse.
import type { Milestone, Sprint } from "./groomingsync.ts";
import { matches, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { bySprintDate, placement, type Choices } from "./timelinelogic.ts";

// The ended sprints that hold at least one issue: a sprint whose end date is before today, the test
// "Hide completed iterations" uses. `assigned` is each issue's shown sprint (D1, G1, G5).
export function carryingSprints(sprints: Sprint[], assigned: Map<string, string | null>, today: string): Set<string> {
    const held: Set<string> = new Set([...assigned.values()].filter((band: string | null): band is string => band !== null));
    return new Set(sprints.filter((s: Sprint) => s.end < today && held.has(s.id)).map((s: Sprint) => s.id));
}

// One section of the band: the milestone the Timeline places its sprints under, or null for the
// "No milestone" section, with those sprints in date order.
export interface CarryGroup {
    milestone: Milestone | null;
    sprints: Sprint[];
}

// The band's sections: by due date, "No milestone" last. The Timeline's rule counts a closed
// milestone, so its sprints keep their release (D3, G7, G9). A section with no carrying sprint is not drawn.
export function carryGroups(sprints: Sprint[], milestones: Milestone[], choices: Choices, carrying: Set<string>): CarryGroup[] {
    const { dated, under, loose } = placement(sprints, milestones, choices, true);
    const out: CarryGroup[] = [];
    for (const { milestone } of dated) {
        const own: Sprint[] = (under.get(milestone.id) ?? []).filter((s: Sprint) => carrying.has(s.id)).sort(bySprintDate);
        if (own.length > 0) {
            out.push({ milestone, sprints: own });
        }
    }
    const rest: Sprint[] = loose.filter((s: Sprint) => carrying.has(s.id)).sort(bySprintDate);
    if (rest.length > 0) {
        out.push({ milestone: null, sprints: rest });
    }
    return out;
}

// Whether a sprint band takes a row dragged from `from` (a sprint id, or null for the side sheet).
// An ended sprint takes only its own rows, for a reorder, so work is never put back into the past
// (D8, G17). A sprint that has not ended takes every drop, as before (G19).
export function dropAllowed(target: Sprint, from: string | null, today: string): boolean {
    return target.end >= today || from === target.id;
}

// The preference key for the band's collapsed state, kept per browser beside the other view settings
// (epic #324, D5).
export const CARRY_COLLAPSED: string = "groomCarryCollapsed";

// The stored collapsed state. Only a stored true reads as collapsed, so the first load, and any
// value this code did not write, start expanded (D5, G12).
export function readCarryCollapsed(value: unknown): boolean {
    return value === true;
}

// The number in the band header: the carried issues the band shows under the text filter, that is the
// issues that match and their descendants. A parent shown only to give context is left out. With no
// filter it is every carried issue. `inBand` says whether an issue is carried (D7, G13, G15).
export function carryCount(tree: TreeNode[], filter: string, inBand: (issue: LiveIssue) => boolean): number {
    const text: string = filter.trim().toLowerCase();
    const walk = (nodes: TreeNode[], underMatch: boolean): number => {
        let total: number = 0;
        for (const node of nodes) {
            const hit: boolean = underMatch || text === "" || matches(node.issue, text);
            total += (hit && inBand(node.issue) ? 1 : 0) + walk(node.children, hit);
        }
        return total;
    };
    return walk(tree, false);
}
