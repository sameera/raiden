// The rules of the details panel (epic #444, story #450; D16, D18): what a selected item or link
// shows, in which order, and where its links lead.
import type { FeatureEpic, FeatureGraph, FeatureNode, LogEntry } from "./featuresread.ts";
import type { NodeType } from "./graphlayout.ts";
import type { Repo } from "./repo.tsx";

export type Selection = { type: "node"; id: string } | { type: "link"; s: string; t: string } | null;

export interface Epic extends FeatureEpic {
    number: number;
}

export interface Ranked {
    node: FeatureNode;
    // The number of all its links.
    links: number;
}

export interface Linked {
    // The items its epics link it to, the most epics first.
    byEpics: { node: FeatureNode; epics: number }[];
    // The concepts it is linked to without epics, the most linked first.
    touching: Ranked[];
}

export interface Link {
    ends: [FeatureNode, FeatureNode];
    // None for a link between two concepts.
    epics?: Epic[];
}

const byId = (graph: FeatureGraph): Map<string, FeatureNode> => new Map(graph.nodes.map((n) => [n.id, n]));

function linkCounts(graph: FeatureGraph): Map<string, number> {
    const counts: Map<string, number> = new Map();
    for (const e of graph.edges) {
        for (const id of [e.s, e.t]) {
            counts.set(id, (counts.get(id) ?? 0) + 1);
        }
    }
    return counts;
}

const mostLinked = (a: Ranked, b: Ranked): number => b.links - a.links;

export function ranked(graph: FeatureGraph, type: NodeType): Ranked[] {
    const counts: Map<string, number> = linkCounts(graph);
    return graph.nodes
        .filter((n) => n.type === type)
        .map((node) => ({ node, links: counts.get(node.id) ?? 0 }))
        .sort(mostLinked);
}

export function linkedTo(graph: FeatureGraph, id: string): Linked {
    const nodes: Map<string, FeatureNode> = byId(graph);
    const counts: Map<string, number> = linkCounts(graph);
    const linked: Linked = { byEpics: [], touching: [] };
    for (const e of graph.edges) {
        const other: FeatureNode | undefined = e.s === id ? nodes.get(e.t) : e.t === id ? nodes.get(e.s) : undefined;
        if (!other) {
            continue;
        }
        if (e.epics) {
            linked.byEpics.push({ node: other, epics: e.epics.length });
        } else {
            linked.touching.push({ node: other, links: counts.get(other.id) ?? 0 });
        }
    }
    linked.byEpics.sort((a, b) => b.epics - a.epics);
    linked.touching.sort(mostLinked);
    return linked;
}

// Each epic once, open ones first, then the newest number.
function openFirst(graph: FeatureGraph, numbers: number[]): Epic[] {
    return [...new Set(numbers)]
        .flatMap((number) => (graph.epics[number] ? [{ ...graph.epics[number], number }] : []))
        .sort((a, b) => Number(b.open) - Number(a.open) || b.number - a.number);
}

// A feature's epics are all that belong to it, also those that link it to no concept. A concept's
// are those behind its links.
export function epicsOf(graph: FeatureGraph, node: FeatureNode): Epic[] {
    const numbers: number[] =
        node.type === "feature"
            ? Object.keys(graph.epics).map(Number).filter((n) => graph.epics[n]!.feature === node.number)
            : graph.edges.flatMap((e) => (e.s === node.id || e.t === node.id ? (e.epics ?? []) : []));
    return openFirst(graph, numbers);
}

// Newest first. A page adds its decisions at the end, so of two of one day the later one leads.
export function historyOf(node: FeatureNode): LogEntry[] {
    return [...(node.log ?? [])].reverse().sort((a, b) => b.date.localeCompare(a.date));
}

export function linkBetween(graph: FeatureGraph, s: string, t: string): Link | null {
    const nodes: Map<string, FeatureNode> = byId(graph);
    const edge = graph.edges.find((e) => e.s === s && e.t === t);
    const a: FeatureNode | undefined = nodes.get(s);
    const b: FeatureNode | undefined = nodes.get(t);
    return edge && a && b ? { ends: [a, b], epics: edge.epics && openFirst(graph, edge.epics) } : null;
}

// Of two linked concepts, the ones whose page lists the other.
export function listingPages([a, b]: [FeatureNode, FeatureNode]): FeatureNode[] {
    return [a, b].filter((n) => n.touches?.includes(n === a ? b.id : a.id));
}

export function stillThere(graph: FeatureGraph, selection: Selection): boolean {
    if (!selection) {
        return false;
    }
    return selection.type === "node" ? graph.nodes.some((n) => n.id === selection.id) : linkBetween(graph, selection.s, selection.t) !== null;
}

// The items that stay bright: the selected one with all it is linked to, or the two ends of the
// selected link. Null when nothing is selected.
export function brightItems(graph: { edges: { s: string; t: string }[] }, selection: Selection): Set<string> | null {
    if (!selection) {
        return null;
    }
    if (selection.type === "link") {
        return new Set([selection.s, selection.t]);
    }
    const id: string = selection.id;
    return new Set([id, ...graph.edges.flatMap((e) => (e.s === id ? [e.t] : e.t === id ? [e.s] : []))]);
}

export const issueUrl = (repo: Repo, number: number): string => `${repo.url}/issues/${number}`;

// At the graph's commit, so the page matches what the graph shows (D18).
export const conceptUrl = (repo: Repo, commit: string, id: string): string => `${repo.url}/blob/${commit}/.nexus/concepts/${encodeURIComponent(id)}.md`;
