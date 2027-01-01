// Story #451 (epic #444): the rules of search and filters (D19). The property tests generate graphs
// from a fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import type { Selection } from "./graphdetails.ts";
import type { FeatureGraph, FeatureNode } from "./featuresread.ts";
import { mostEpics, searchItems, visibleGraph, type Filters, type Steps } from "./graphfilters.ts";
import { createLayout, radius, type GraphData } from "./graphlayout.ts";

type Random = (below: number) => number;

function seeded(seed: number): Random {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 48271) % 2147483647;
        return state % below;
    };
}

// Random text of a small alphabet in both letter cases, so a search text often matches.
const word = (random: Random, length: number): string => Array.from({ length }, () => "abcABC -"[random(8)]!).join("");

function randomGraph(random: Random): FeatureGraph {
    const features: number = 1 + random(4);
    const concepts: number = 1 + random(9);
    const nodes: FeatureNode[] = [];
    const edges: FeatureGraph["edges"] = [];
    const add = (id: string, type: "feature" | "concept"): void => {
        const aliases: string[] = Array.from({ length: random(3) }, () => word(random, 1 + random(5)));
        nodes.push({ id, type, title: word(random, 1 + random(6)), aliases, summary: "zzz summary" });
    };
    for (let f = 0; f < features; f++) {
        add(`f${f}`, "feature");
    }
    for (let c = 0; c < concepts; c++) {
        add(`c${c}`, "concept");
    }
    for (let f = 0; f < features; f++) {
        for (let c = 0; c < concepts; c++) {
            if (random(4) === 0) {
                edges.push({ s: `f${f}`, t: `c${c}`, epics: Array.from({ length: 1 + random(4) }, (_, i) => i + 1) });
            }
        }
    }
    for (let a = 0; a < concepts; a++) {
        for (let b = a + 1; b < concepts; b++) {
            if (random(6) === 0) {
                edges.push({ s: `c${a}`, t: `c${b}` });
            }
        }
    }
    return { commit: "abc1234567", builtAt: "2027-01-01T10:00:00Z", nodes, edges, epics: {} };
}

const each = (check: (graph: FeatureGraph, random: Random) => void): void => {
    for (let seed = 1; seed <= 300; seed++) {
        const random: Random = seeded(seed * 104729);
        check(randomGraph(random), random);
    }
};

const ids = (graph: GraphData): string[] => graph.nodes.map((n) => n.id);
const filters = (over: Partial<Filters> = {}): Filters => ({ steps: 0, conceptLinks: true, minEpics: 1, ...over });
const qualifies = (f: Filters) => (e: { epics?: number[] }): boolean => (e.epics ? e.epics.length >= f.minEpics : f.conceptLinks);
const randomFilters = (random: Random, steps: Steps): Filters => ({ steps, conceptLinks: random(2) === 0, minEpics: 1 + random(4) });

// The fewest visible links from any root to each item it can reach.
function distances(graph: FeatureGraph, f: Filters, roots: string[]): Map<string, number> {
    const found: Map<string, number> = new Map(roots.map((id) => [id, 0]));
    for (let changed = true; changed; ) {
        changed = false;
        for (const e of graph.edges.filter(qualifies(f))) {
            for (const [from, to] of [[e.s, e.t], [e.t, e.s]] as const) {
                const d: number | undefined = found.get(from);
                if (d !== undefined && d + 1 < (found.get(to) ?? Infinity)) {
                    found.set(to, d + 1);
                    changed = true;
                }
            }
        }
    }
    return found;
}

describe("the search (444:G40)", () => {
    it("lists exactly the items whose name or other name contains the text, in any letter case (444:G40)", () => {
        each((graph, random) => {
            const query: string = word(random, 1 + random(3));
            const text: string = query.trim().toLowerCase();
            const expected: string[] = text ? ids({ nodes: graph.nodes.filter((n) => [n.title, ...n.aliases].some((name) => name.toLowerCase().includes(text))), edges: [] }) : [];
            expect(searchItems(graph, query).map((m) => m.node.id).sort()).toEqual(expected.sort());
        });
    });

    it("does not match internal page names or summaries (444:G40)", () => {
        const graph: FeatureGraph = { commit: "abc", builtAt: "", epics: {}, edges: [], nodes: [{ id: "github-client", type: "concept", title: "GitHub client", aliases: ["API"], summary: "transport" }] };
        expect(searchItems(graph, "github-client")).toEqual([]);
        expect(searchItems(graph, "transport")).toEqual([]);
        expect(searchItems(graph, "  api ").map((m) => m.node.id)).toEqual(["github-client"]);
        expect(searchItems(graph, "   ")).toEqual([]);
    });

    it("orders the matches by all their links and gives that number (444:G40, 444:G32)", () => {
        each((graph, random) => {
            const matches = searchItems(graph, word(random, 1));
            for (const m of matches) {
                expect(m.links).toBe(graph.edges.filter((e) => e.s === m.node.id || e.t === m.node.id).length);
            }
            expect(matches.map((m) => m.links)).toEqual(matches.map((m) => m.links).sort((a, b) => b - a));
        });
    });
});

describe("one or two steps (444:G41)", () => {
    it("show only the items within that many visible links of the selected item (444:G41)", () => {
        each((graph, random) => {
            const f: Filters = randomFilters(random, random(2) === 0 ? 1 : 2);
            const root: string = graph.nodes[random(graph.nodes.length)]!.id;
            const near = distances(graph, f, [root]);
            const shown = visibleGraph(graph, f, { type: "node", id: root });
            expect(ids(shown)).toEqual(ids(graph).filter((id) => (near.get(id) ?? Infinity) <= f.steps));
            expect(shown.edges).toEqual(graph.edges.filter(qualifies(f)).filter((e) => ids(shown).includes(e.s) && ids(shown).includes(e.t)));
        });
    });

    it("count from both ends of a selected link, also when a filter hides that link (444:G41)", () => {
        each((graph, random) => {
            if (graph.edges.length === 0) {
                return;
            }
            const f: Filters = randomFilters(random, random(2) === 0 ? 1 : 2);
            const edge = graph.edges[random(graph.edges.length)]!;
            const near = distances(graph, f, [edge.s, edge.t]);
            const shown = visibleGraph(graph, f, { type: "link", s: edge.s, t: edge.t });
            expect(ids(shown)).toEqual(ids(graph).filter((id) => (near.get(id) ?? Infinity) <= f.steps));
        });
    });

    it("hide no item without a selection, or with the whole graph chosen (444:G41)", () => {
        each((graph, random) => {
            const root: Selection = { type: "node", id: graph.nodes[0]!.id };
            expect(ids(visibleGraph(graph, randomFilters(random, 1), null))).toEqual(ids(graph));
            expect(ids(visibleGraph(graph, randomFilters(random, 0), root))).toEqual(ids(graph));
        });
    });
});

describe("the link filters (444:G42)", () => {
    it("hide exactly the links that no longer qualify, and no item (444:G42)", () => {
        each((graph, random) => {
            const f: Filters = randomFilters(random, 0);
            const shown = visibleGraph(graph, f, null);
            expect(ids(shown)).toEqual(ids(graph));
            expect(shown.edges).toEqual(graph.edges.filter(qualifies(f)));
        });
    });

    it("offer as the highest minimum the most epics of any link, and at least 1 (444:G42)", () => {
        each((graph) => {
            expect(mostEpics(graph)).toBe(Math.max(1, ...graph.edges.map((e) => e.epics?.length ?? 0)));
        });
    });

    it("leave each item the size of all its links (444:G42, 444:G24)", () => {
        each((graph, random) => {
            const layout = createLayout(visibleGraph(graph, randomFilters(random, 0), null), undefined, graph);
            for (const n of layout.nodes) {
                const links: number = graph.edges.filter((e) => e.s === n.id || e.t === n.id).length;
                expect(n.links).toBe(links);
                expect(n.r).toBe(radius(n.type, links));
            }
        });
    });
});
