// The Active Sprint page's epic groups (epic #363, story #385, D5), the update a collapsed group
// shows (D10) and the sprint each carried issue came from (epic #414, D7).
import { badgeOf, type Badge, type ClosingPull } from "./activebadges.ts";
import type { LiveIssue } from "./backlogload.ts";
import type { Sprint } from "./groomingsync.ts";
import { NOT_SHOWN, type IssueUpdates, type SprintUpdates, type UpdateEntry } from "./updatesread.ts";
import { workItemKind } from "./workitemicon.tsx";

export interface EpicGroup {
    initiative?: LiveIssue;
    // A standalone sprint initiative also heads its own group. Null for the group of issues with no epic.
    epic: LiveIssue | null;
    // The epic is itself listed. An unlisted one is read and badged along with the listed issues.
    listed: boolean;
    rows: LiveIssue[];
}

export interface GroupPick {
    issue: LiveIssue;
    day: string;
    entry: UpdateEntry;
}

// The carried issues, each with the name of the sprint it came from: the listed issues whose own
// sprint ended before today. An unlisted epic or initiative has no sprint here, so it has no mark.
export function carriedFrom(listed: LiveIssue[], placed: Map<string, Sprint>, today: string): Map<string, string> {
    return new Map(
        listed.flatMap((issue): [string, string][] => {
            const sprint: Sprint | undefined = placed.get(issue.id);
            return sprint && sprint.end < today ? [[issue.id, sprint.name]] : [];
        }),
    );
}

// The listed issues in the page's two places (epic #472, story #473): those whose own sprint ended
// before today, latest ended sprint first, and the rest. Otherwise each keeps the list's order.
export function splitCarried(listed: LiveIssue[], placed: Map<string, Sprint>, today: string): { carried: LiveIssue[]; current: LiveIssue[] } {
    const end = (issue: LiveIssue): string => placed.get(issue.id)?.end ?? today;
    return {
        carried: listed.filter((issue) => end(issue) < today).sort((a, b) => end(b).localeCompare(end(a))),
        current: listed.filter((issue) => end(issue) >= today),
    };
}

const kindOf = (issue: LiveIssue) => workItemKind(issue.issueType ?? null, issue.labels ?? []);
const byNumber = (a: LiveIssue, b: LiveIssue): number => a.number - b.number || a.repo.localeCompare(b.repo);

const statusOrder: Record<Badge, number> = { "To do": 0, "Needs design": 1, "In progress": 2, "In review": 3, Done: 4 };

// Groups the listed issues under the first epic above each one. `above` holds the unlisted issues
// that the chains pass through. A listed epic heads its own group and is never a row. Rows retain
// the list's order. Epics sort by badge, then number, with ungrouped rows last.
export function groupByEpic(sprint: LiveIssue[], above: LiveIssue[], pulls?: Map<string, ClosingPull[]>): EpicGroup[] {
    const listed: Set<string> = new Set(sprint.map((i) => i.id));
    const byId: Map<string, LiveIssue> = new Map([...above, ...sprint].map((i) => [i.id, i]));
    const ancestor = (issue: LiveIssue, kind: "epic" | "initiative"): LiveIssue | null => {
        const seen: Set<string> = new Set([issue.id]);
        let at: LiveIssue | undefined = issue.parentId === null ? undefined : byId.get(issue.parentId);
        while (at && !seen.has(at.id)) {
            if (kindOf(at) === kind) {
                return at;
            }
            seen.add(at.id);
            at = at.parentId === null ? undefined : byId.get(at.parentId);
        }
        return null;
    };
    const groups: Map<string, EpicGroup> = new Map();
    const groupOf = (epic: LiveIssue): EpicGroup => {
        const group: EpicGroup = groups.get(epic.id) ?? { epic, listed: listed.has(epic.id), rows: [] };
        groups.set(epic.id, group);
        return group;
    };
    const none: LiveIssue[] = [];
    for (const issue of sprint) {
        const kind = kindOf(issue);
        if (kind === "initiative") continue;
        if (kind === "epic") {
            groupOf(issue);
            continue;
        }
        const epic: LiveIssue | null = ancestor(issue, "epic");
        if (epic) {
            groupOf(epic).rows.push(issue);
        } else {
            none.push(issue);
        }
    }
    // Include epics represented only by sprint rows before deciding which initiatives stand alone.
    const represented = new Set<string>();
    for (const group of groups.values()) {
        const initiative = ancestor(group.epic!, "initiative");
        if (initiative) {
            group.initiative = initiative;
            represented.add(initiative.id);
        }
    }
    for (const issue of sprint) {
        if (kindOf(issue) === "initiative" && !represented.has(issue.id)) groupOf(issue);
    }
    const status = (epic: LiveIssue): number => statusOrder[badgeOf(epic, pulls?.get(epic.id) ?? [])];
    const headed: EpicGroup[] = [...groups.values()].sort((a, b) => status(a.epic!) - status(b.epic!) || byNumber(a.epic!, b.epic!));
    return none.length > 0 ? [...headed, { epic: null, listed: false, rows: none }] : headed;
}

// The most recent update among the rows: the latest day, then a change before no change, then the
// lowest issue number, then the engineer's name. Raiden keeps no save time, so the order is fixed.
// A row whose updates are not shown counts for nothing.
export function pickUpdate(rows: LiveIssue[], updates: SprintUpdates): GroupPick | null {
    const candidates: GroupPick[] = rows.flatMap((issue) => {
        const found: IssueUpdates | typeof NOT_SHOWN | undefined = updates.get(issue.id);
        return found && found !== NOT_SHOWN ? found.entries.map((entry) => ({ issue, day: found.day, entry })) : [];
    });
    candidates.sort(
        (a, b) =>
            b.day.localeCompare(a.day) ||
            Number(a.entry.noChange) - Number(b.entry.noChange) ||
            byNumber(a.issue, b.issue) ||
            a.entry.login.toLowerCase().localeCompare(b.entry.login.toLowerCase()),
    );
    return candidates[0] ?? null;
}
