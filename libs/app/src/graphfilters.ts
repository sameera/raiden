// The rules of search and filters on the Features page (epic #444, story #451; D19).
import type { FeatureGraph } from "./featuresread.ts";
import { ranked, type Ranked, type Selection } from "./graphdetails.ts";
import type { GraphData, GraphEdge } from "./graphlayout.ts";

// How many links from the selection items may be. 0 is the whole graph.
export type Steps = 0 | 1 | 2;

export interface Filters {
    steps: Steps;
    conceptLinks: boolean;
    // The fewest epics a feature link shows with.
    minEpics: number;
}

export const NO_FILTERS: Filters = { steps: 0, conceptLinks: true, minEpics: 1 };

export function mostEpics(graph: GraphData): number {
    return graph.edges.reduce((most, e) => Math.max(most, e.epics?.length ?? 0), 1);
}

// The links that qualify, and the items within the steps of the selection. Steps count over the
// links that qualify, and from both ends of a selected link.
export function visibleGraph(graph: GraphData, filters: Filters, selection: Selection): GraphData {
    const edges: GraphEdge[] = graph.edges.filter((e) => (e.epics ? e.epics.length >= filters.minEpics : filters.conceptLinks));
    if (filters.steps === 0 || !selection) {
        return { nodes: graph.nodes, edges };
    }
    const keep: Set<string> = new Set(selection.type === "node" ? [selection.id] : [selection.s, selection.t]);
    for (let step = 0; step < filters.steps; step++) {
        const reached: Set<string> = new Set(keep);
        for (const e of edges) {
            if (reached.has(e.s)) {
                keep.add(e.t);
            }
            if (reached.has(e.t)) {
                keep.add(e.s);
            }
        }
    }
    return { nodes: graph.nodes.filter((n) => keep.has(n.id)), edges: edges.filter((e) => keep.has(e.s) && keep.has(e.t)) };
}

// The features and concepts whose name or other name contains the text, the most linked first.
export function searchItems(graph: FeatureGraph, query: string): Ranked[] {
    const text: string = query.trim().toLowerCase();
    if (!text) {
        return [];
    }
    return [...ranked(graph, "feature"), ...ranked(graph, "concept")]
        .filter(({ node }) => [node.title, ...node.aliases].some((name) => name.toLowerCase().includes(text)))
        .sort((a, b) => b.links - a.links);
}
