// Places each backlog issue in its sprint's band (D6, D7, story #89).
import type { VNode } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { buildTree, filterTree, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { flattenBand, groupItems, orderItems, stepBlock, stepHeader, type ListItem } from "./backloglist.ts";
import { DropMarker, List, type Side } from "./livebacklog.tsx";
import { workItemKind } from "./workitemicon.tsx";
import type { Sprint, SyncSource } from "./groomingsync.ts";
import type { Repo } from "./repo.tsx";

// The sprint of an issue: its iteration value on the sync source's field, matched to a sprint by
// identity. No value, a value on another field or project, or one with no sprint gives null.
export function sprintOf(issue: LiveIssue, sprints: Map<string, Sprint>, source: SyncSource | null): Sprint | null {
    if (!source) {
        return null;
    }
    const value = issue.iterations?.find((v) => v.project === source.project && v.field === source.field);
    return value ? (sprints.get(`${value.field}#${value.iteration}`) ?? null) : null;
}

// Each query issue's band key: the sprint's id, or null for no sprint.
export function assignBands(issues: LiveIssue[], sprints: Sprint[], source: SyncSource | null): Map<string, string | null> {
    const bySprint: Map<string, Sprint> = new Map(sprints.filter((s) => s.synced).map((s) => [`${s.field}#${s.iteration}`, s]));
    const out: Map<string, string | null> = new Map();
    for (const issue of issues) {
        if (issue.inQuery) {
            out.set(issue.id, sprintOf(issue, bySprint, source)?.id ?? null);
        }
    }
    return out;
}

// Each query issue's shown band (story #114, D1, D4, D7; epic #149, D3, D4). With a linked
// project, the issue's iteration on a project sprint decides; otherwise an assignment to a Raiden
// sprint the page holds; otherwise no sprint. Assignments to project sprints are ignored (G9).
// With no linked project, Raiden's assignment decides, the no-sprint mark included, and an
// assignment to a sprint the page does not hold is ignored.
export function shownBands(
    github: Map<string, string | null>,
    sprints: Sprint[],
    assignments: Map<string, string | null>,
    linked: boolean,
): Map<string, string | null> {
    const raidenOwned: Set<string> = new Set(sprints.filter((s) => !s.synced).map((s) => s.id));
    const known: Set<string> = new Set(sprints.map((s) => s.id));
    const out: Map<string, string | null> = new Map(github);
    for (const id of github.keys()) {
        const raiden: string | null | undefined = assignments.get(id);
        if (linked) {
            if (github.get(id) === null && raiden !== undefined && raiden !== null && raidenOwned.has(raiden)) {
                out.set(id, raiden);
            }
            continue;
        }
        if (raiden === undefined) {
            continue;
        }
        if (raiden === null || known.has(raiden)) {
            out.set(id, raiden);
        }
    }
    return out;
}

interface BandRowsProps {
    issues: LiveIssue[];
    // The band's key in the assignment map.
    band: string | null;
    assigned: Map<string, string | null>;
    filter: string;
    // The loaded issue whose exact number is in the filter. It shows also under a collapsed epic.
    match?: LiveIssue | null;
    order: string[] | null;
    // Set for editors only: reordering is offered to nobody else (epic #149, D9, G19).
    onOrder?: (ids: string[]) => void;
    current: Repo | null;
    // Set for editors: rows can be dragged onto another band (story #114, D8).
    onDragRow?: (id: string | null, header?: string[]) => void;
    // The unsynced-with-GitHub flag's words, by issue identity (story #115).
    flags?: Map<string, string>;
    // Set for editors: Alt+Shift moves a row to the neighbouring band (story #116).
    onShift?: (id: string, by: -1 | 1) => void;
    // What shows in place of the rows when none shows. Unset, nothing shows.
    empty?: VNode;
    // The insertion marker of a sheet drag: before this shown row, or after the last one when null.
    // Unset, no marker shows (story #138, D6).
    mark?: string | null;
    // Set for an editor while the edit gate is shut: the rows say moves wait for the refresh (epic #253, D5).
    waiting?: string;
    // The shown name of a band, for the crumb of an ancestor that sits there (epic #143, D11).
    bandName?: (band: string | null) => string;
}

// The identities of a band's rows in the order they show, without a filter.
export function bandIds(issues: LiveIssue[], assigned: Map<string, string | null>, band: string | null, order: string[] | null): string[] {
    return bandItems(issues, assigned, band, order).map((item: ListItem) => item.issue.id);
}

// A band's items in the order they show, without a filter or a collapse: the full list a move works on.
export function bandItems(issues: LiveIssue[], assigned: Map<string, string | null>, band: string | null, order: string[] | null): ListItem[] {
    const inBand = (issue: LiveIssue): boolean => issue.inQuery && assigned.get(issue.id) === band;
    const tree: TreeNode[] = buildTree(issues.map((i) => (i.inQuery && !inBand(i) ? { ...i, inQuery: false, elsewhere: true } : i)));
    return orderItems(flattenBand(tree, inBand), order);
}

// The rows a typed number's loaded issue needs although a collapsed epic hides them: its own row, or
// the first row under its crumb, with the rows above that one. None when it already shows.
function revealedBy(shown: ListItem[], match: LiveIssue, underCollapsed: (item: ListItem) => boolean): Set<string> {
    const showing: ListItem[] = shown.filter((item) => (match.inQuery ? item.issue.id === match.id : item.chain.some((c) => c.id === match.id)));
    const first: ListItem | undefined = showing[0];
    return first && showing.every(underCollapsed) ? new Set([first.issue.id, ...first.parents]) : new Set();
}

// One band's rows in today's list form, limited to the band's issues (D7, G21, G25).
export function BandRows({ issues, band, assigned, filter, match = null, order, onOrder, current, onDragRow, flags, onShift, empty, mark, bandName, waiting }: BandRowsProps): VNode | null {
    const inBand = (issue: LiveIssue): boolean => issue.inQuery && assigned.get(issue.id) === band;
    const tree: TreeNode[] = useMemo(
        () =>
            buildTree(
                issues.map((i) =>
                    i.inQuery && !inBand(i) ? { ...i, inQuery: false, elsewhere: true, elsewhereBand: bandName?.(assigned.get(i.id) ?? null) } : i,
                ),
            ),
        [issues, assigned, band, bandName],
    );
    const all: ListItem[] = useMemo(() => orderItems(flattenBand(tree, inBand), order), [tree, order]);
    const shown: ListItem[] = useMemo(() => orderItems(flattenBand(filterTree(tree, filter), inBand), order), [tree, filter, order]);
    // Epics start closed, including ones that arrive after the first render. Keep user toggles
    // separately so a refreshed tree does not reset an epic the user opened.
    const [toggled, setToggled] = useState<Set<string>>(new Set());
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
    const collapsed: Set<string> = new Set(all.filter(({ issue }) => workItemKind(issue.issueType ?? null, issue.labels ?? []) === "epic").map(({ issue }) => issue.id));
    for (const id of toggled) {
        if (collapsed.has(id)) collapsed.delete(id);
        else collapsed.add(id);
    }
    const underCollapsed = (item: ListItem): boolean => item.parents.some((id) => collapsed.has(id));
    const revealed: Set<string> = match ? revealedBy(shown, match, underCollapsed) : new Set();
    const folded = (item: ListItem): boolean => underCollapsed(item) && !revealed.has(item.issue.id);
    const groups = groupItems(shown);
    const effectiveCollapsedGroups = new Set([...collapsedGroups].filter((first) =>
        !match || !groups.find((group) => group.items[0]?.issue.id === first)?.items.some((item) => item.issue.id === match.id || item.chain.some((ancestor) => ancestor.id === match.id))));
    const groupFirst = new Map(groups.flatMap((group) => group.items.map((item) => [item.issue.id, group.items[0]!.issue.id] as const)));
    const groupFirstVisible = new Map(groups.map((group) => [group.items[0]!.issue.id, group.items.find((item) => !folded(item))?.issue.id]));
    const visible: ListItem[] = shown.filter((item) => !folded(item) &&
        (!effectiveCollapsedGroups.has(groupFirst.get(item.issue.id)!) || item.issue.id === groupFirstVisible.get(groupFirst.get(item.issue.id)!)));
    const toggle = (id: string): void => setToggled((previous) => {
        const next = new Set(previous);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
    });
    // After a keyboard move, focus returns to the moved row, which may now sit in a new group.
    const ref = useRef<HTMLDivElement>(null);
    // A moved header keeps focus; its group may have joined its neighbour, so the header found is the
    // one above the row it was named by.
    const [refocus, setRefocus] = useState<{ id: string; header: boolean } | null>(null);
    useEffect(() => {
        if (refocus !== null) {
            const id: string = CSS.escape(refocus.id);
            const target: HTMLElement | null | undefined = refocus.header
                ? (ref.current?.querySelector<HTMLElement>(`.rd-lb-head[data-first="${id}"]`) ??
                  ref.current?.querySelector<HTMLElement>(`.rd-lb-row[data-id="${id}"]`)?.closest("li")?.querySelector<HTMLElement>(".rd-lb-head"))
                : ref.current?.querySelector<HTMLElement>(`.rd-lb-row[data-id="${id}"] .rd-ref`);
            target?.focus();
            setRefocus(null);
        }
    }, [refocus, shown]);
    if (shown.length === 0) {
        if (mark !== undefined) {
            return (
                <div class="rd-band__list">
                    <DropMarker />
                </div>
            );
        }
        return empty ?? null;
    }
    // A one-place keyboard step moves the row's whole block (epic #159, D1, D2, D3).
    const step = (id: string, by: -1 | 1): void => {
        const next: string[] | null = onOrder ? stepBlock(all, visible, id, by) : null;
        if (onOrder && next) {
            onOrder(next);
            setRefocus({ id, header: false });
        }
    };
    // A one-place keyboard step of a header moves its whole group (epic #159, D1, D2, D4).
    const stepGroup = (first: string, by: -1 | 1): void => {
        const next: string[] | null = onOrder ? stepHeader(all, shown, visible, first, by) : null;
        if (onOrder && next) {
            onOrder(next);
            setRefocus({ id: first, header: true });
        }
    };
    return (
        <div class="rd-band__list" ref={ref}>
            <List groups={groups} current={current} collapsed={collapsed} collapsedGroups={effectiveCollapsedGroups} folded={folded} onToggle={toggle} onToggleGroup={(first) => setCollapsedGroups((previous) => {
                const next = new Set(previous);
                if (next.has(first)) next.delete(first);
                else next.add(first);
                return next;
            })} onStep={step} onStepGroup={onOrder ? stepGroup : undefined} onDragRow={onDragRow} flags={flags} onShift={onShift} waiting={waiting} markBefore={mark ?? undefined} />
            {mark === null && <DropMarker />}
        </div>
    );
}
