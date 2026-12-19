// The date bands of All Projects (epic #337, story #340, D7). Sprints with the same start and end
// share one band. Inside a band there is one group for each origin's sprint. Grooming's rules for
// ended sprints, for the carry-over band and for the band filters apply inside each origin, and the
// band filters are the ones Grooming stores. Nothing here edits, moves or orders anything.
import type { Sprint } from "./groomingsync.ts";
import type { Origin } from "./allprojectsload.ts";
import { buildTree, filterTree, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { flattenBand } from "./backloglist.ts";
import { filterEntries, type BandEntry, type BandFilters } from "./bands.tsx";
import { carryingSprints } from "./carryover.ts";
import { currentSprint } from "./progress.ts";
import { bySprintDate } from "./timelinelogic.ts";

// One origin's sprint: the issues of that sprint that sit in that origin.
export interface BandGroup {
    origin: Origin;
    sprint: Sprint;
}

export interface DateBand {
    start: string;
    end: string;
    groups: BandGroup[];
}

export interface AllBands {
    bands: DateBand[];
    // The ended sprints that hold issues, one group each. Grooming shows them in the carry-over band
    // and not as bands of their own (epic #324, D1).
    carried: BandGroup[];
}

const byOrigin = (a: BandGroup, b: BandGroup): number => a.origin.name.localeCompare(b.origin.name) || a.origin.key.localeCompare(b.origin.key) || bySprintDate(a.sprint, b.sprint);

// The bands in date order, by start and then end (G13). `origins` may come in any order: the groups
// inside a band follow the origin's name (G14).
export function allBands(origins: Origin[], filters: BandFilters, today: string): AllBands {
    const byDates: Map<string, DateBand> = new Map();
    const carried: BandGroup[] = [];
    for (const origin of origins) {
        const sprints: Sprint[] = origin.sync.sprints;
        const carrying: Set<string> = carryingSprints(sprints, origin.bands, today);
        const occupied: Set<string> = new Set([...origin.bands.values()].filter((band: string | null): band is string => band !== null));
        const current: string | null = currentSprint(sprints, today)?.id ?? null;
        const entries: BandEntry[] = sprints.map((sprint: Sprint): BandEntry => ({ kind: "sprint", sprint, milestone: null }));
        const shown: BandEntry[] = filterEntries(entries, filters, today, occupied, current, carrying);
        for (const entry of shown) {
            if (entry.kind !== "sprint") {
                continue;
            }
            const key: string = `${entry.sprint.start}\u0000${entry.sprint.end}`;
            const band: DateBand = byDates.get(key) ?? { start: entry.sprint.start, end: entry.sprint.end, groups: [] };
            band.groups.push({ origin, sprint: entry.sprint });
            byDates.set(key, band);
        }
        for (const sprint of sprints) {
            if (carrying.has(sprint.id)) {
                carried.push({ origin, sprint });
            }
        }
    }
    const bands: DateBand[] = [...byDates.values()].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    bands.forEach((band: DateBand) => band.groups.sort(byOrigin));
    return { bands, carried: carried.sort((a, b) => bySprintDate(a.sprint, b.sprint) || byOrigin(a, b)) };
}

// Whether an origin shows a row in the band under the text filter. A row that shows only as a
// parent's crumb does not count, as in Grooming's band rows. The band is a sprint id, or null for
// the backlog.
export function hasRows(origin: Origin, band: string | null, filter: string): boolean {
    const inBand = (issue: LiveIssue): boolean => issue.inQuery && origin.bands.get(issue.id) === band;
    const tree: TreeNode[] = buildTree(origin.issues.map((i: LiveIssue) => (i.inQuery && !inBand(i) ? { ...i, inQuery: false, elsewhere: true } : i)));
    return flattenBand(filterTree(tree, filter), inBand).length > 0;
}

export function groupHasRows(group: BandGroup, filter: string): boolean {
    return hasRows(group.origin, group.sprint.id, filter);
}

// The backlog's groups: one per origin that has open issues with no sprint, in origin-name order
// (G15). A text filter keeps the matching issues under their origin and drops the origins with no
// match (G16).
export function backlogGroups(origins: Origin[], filter: string): Origin[] {
    const byName = (a: Origin, b: Origin): number => a.name.localeCompare(b.name) || a.key.localeCompare(b.key);
    return origins.filter((o: Origin) => hasRows(o, null, filter)).sort(byName);
}

// With a text filter, the groups with no matching row go, and so do the bands left with no group (G16).
// With none, everything stays, an empty group too.
export function filterBands(all: AllBands, filter: string): AllBands {
    if (filter.trim() === "") {
        return all;
    }
    const keep = (g: BandGroup): boolean => groupHasRows(g, filter);
    return {
        bands: all.bands.map((b: DateBand) => ({ ...b, groups: b.groups.filter(keep) })).filter((b: DateBand) => b.groups.length > 0),
        carried: all.carried.filter(keep),
    };
}
