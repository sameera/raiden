// Story #450 (epic #444): the rules of the details panel (D16, D18). The property tests generate
// graphs from a fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import type { FeatureGraph, FeatureNode } from "./featuresread.ts";
import { brightItems, conceptUrl, epicsOf, historyOf, issueUrl, linkBetween, linkedTo, listingPages, ranked, stillThere, type Selection } from "./graphdetails.ts";
import type { Repo } from "./repo.tsx";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };

function seeded(seed: number): (below: number) => number {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 48271) % 2147483647;
        return state % below;
    };
}

// A graph as the backend builds one: feature links with their epics, and concept links that at
// least one of the two pages lists.
function randomGraph(seed: number): FeatureGraph {
    const random = seeded(seed * 7919);
    const features: number = 1 + random(5);
    const concepts: number = 1 + random(10);
    const nodes: FeatureNode[] = [];
    const edges: FeatureGraph["edges"] = [];
    const epics: FeatureGraph["epics"] = {};
    for (let f = 1; f <= features; f++) {
        nodes.push({ id: `f${f}`, type: "feature", number: f, title: `Feature ${f}`, aliases: [], summary: "" });
    }
    for (let c = 0; c < concepts; c++) {
        const log = Array.from({ length: random(5) }, (_, i) => ({ date: `2027-0${1 + random(3)}-01`, issues: [], title: `decision ${i}`, text: "" }));
        nodes.push({ id: `c${c}`, type: "concept", title: `concept-${c}`, aliases: [], summary: "", log, touches: [] });
    }
    for (let n = 100; n < 100 + random(12); n++) {
        epics[n] = { title: `Epic ${n}`, open: random(2) === 0, feature: 1 + random(features) };
    }
    for (let f = 1; f <= features; f++) {
        for (let c = 0; c < concepts; c++) {
            const behind: number[] = Object.keys(epics).map(Number).filter((n) => epics[n]!.feature === f && random(3) === 0);
            if (behind.length > 0) {
                edges.push({ s: `f${f}`, t: `c${c}`, epics: behind });
            }
        }
    }
    for (let a = 0; a < concepts; a++) {
        for (let b = a + 1; b < concepts; b++) {
            const lists: number = random(8);
            if (lists < 3) {
                if (lists !== 1) {
                    nodes[features + a]!.touches!.push(`c${b}`);
                }
                if (lists !== 0) {
                    nodes[features + b]!.touches!.push(`c${a}`);
                }
                edges.push({ s: `c${a}`, t: `c${b}` });
            }
        }
    }
    return { commit: "abc1234567", builtAt: "2027-01-01T10:00:00Z", nodes, edges, epics };
}

const degree = (graph: FeatureGraph, id: string): number => graph.edges.filter((e) => e.s === id || e.t === id).length;
const neighbours = (graph: FeatureGraph, id: string): string[] => graph.edges.flatMap((e) => (e.s === id ? [e.t] : e.t === id ? [e.s] : [])).sort();
const each = (check: (graph: FeatureGraph, seed: number) => void): void => {
    for (let seed = 1; seed <= 150; seed++) {
        check(randomGraph(seed), seed);
    }
};

describe("the lists with nothing selected (444:G32)", () => {
    it("hold every item of a kind, most linked first, each with its number of links (444:G32)", () => {
        each((graph) => {
            for (const type of ["feature", "concept"] as const) {
                const list = ranked(graph, type);
                expect(list.map((r) => r.node.id).sort()).toEqual(graph.nodes.filter((n) => n.type === type).map((n) => n.id).sort());
                for (const [i, row] of list.entries()) {
                    expect(row.links).toBe(degree(graph, row.node.id));
                    expect(i === 0 || list[i - 1]!.links >= row.links).toBe(true);
                }
            }
        });
    });
});

describe("a selected item (444:G33)", () => {
    it("keeps itself and everything linked to it bright, and nothing else (444:G33)", () => {
        each((graph) => {
            for (const n of graph.nodes) {
                expect([...brightItems(graph, { type: "node", id: n.id })!].sort()).toEqual([...new Set([n.id, ...neighbours(graph, n.id)])].sort());
            }
            expect(brightItems(graph, null)).toBeNull();
        });
    });

    it("lists the items its epics link it to, with their numbers of epics (444:G33)", () => {
        each((graph) => {
            for (const n of graph.nodes) {
                const rows = linkedTo(graph, n.id).byEpics;
                const links = graph.edges.filter((e) => e.epics && (e.s === n.id || e.t === n.id));
                expect(rows.map((r) => r.node.id).sort()).toEqual(links.map((e) => (e.s === n.id ? e.t : e.s)).sort());
                for (const [i, row] of rows.entries()) {
                    expect(row.epics).toBe(links.find((e) => e.s === row.node.id || e.t === row.node.id)!.epics!.length);
                    expect(i === 0 || rows[i - 1]!.epics >= row.epics).toBe(true);
                }
            }
        });
    });

    it("lists its epics once each, open ones first (444:G33)", () => {
        each((graph) => {
            for (const n of graph.nodes) {
                const list = epicsOf(graph, n);
                const expected: number[] = n.type === "feature"
                    ? Object.keys(graph.epics).map(Number).filter((k) => graph.epics[k]!.feature === n.number)
                    : [...new Set(graph.edges.filter((e) => e.epics && (e.s === n.id || e.t === n.id)).flatMap((e) => e.epics!))];
                expect(list.map((e) => e.number).sort()).toEqual(expected.sort());
                expect(list.map((e) => e.open)).toEqual(list.map((e) => e.open).sort((a, b) => Number(b) - Number(a)));
            }
        });
    });
});

describe("a selected concept (444:G34)", () => {
    it("lists its linked concepts (444:G34)", () => {
        each((graph) => {
            for (const n of graph.nodes.filter((c) => c.type === "concept")) {
                const concepts: string[] = graph.edges.filter((e) => !e.epics && (e.s === n.id || e.t === n.id)).map((e) => (e.s === n.id ? e.t : e.s));
                expect(linkedTo(graph, n.id).touching.map((r) => r.node.id).sort()).toEqual(concepts.sort());
            }
        });
    });

    it("has every decision of its history, newest first (444:G34)", () => {
        each((graph) => {
            for (const n of graph.nodes) {
                const history = historyOf(n);
                expect(history.map((l) => l.title).sort()).toEqual((n.log ?? []).map((l) => l.title).sort());
                expect(history.map((l) => l.date)).toEqual(history.map((l) => l.date).sort().reverse());
            }
        });
    });
});

describe("a selected link (444:G35)", () => {
    it("has its two ends and epics, or the pages that list the other (444:G35)", () => {
        each((graph) => {
            for (const e of graph.edges) {
                const link = linkBetween(graph, e.s, e.t)!;
                expect(link.ends.map((n) => n.id)).toEqual([e.s, e.t]);
                expect(link.epics?.map((x) => x.number).sort()).toEqual(e.epics?.slice().sort());
                if (!e.epics) {
                    const lists: string[] = link.ends.filter((n) => n.touches!.includes(n.id === e.s ? e.t : e.s)).map((n) => n.id);
                    expect(listingPages(link.ends).map((n) => n.id)).toEqual(lists);
                    expect(lists.length).toBeGreaterThan(0);
                }
            }
        });
    });
});

describe("links to GitHub (444:G36)", () => {
    it("open an issue, and a concept page at the graph's commit (444:G36)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const random = seeded(seed);
            const number: number = 1 + random(100_000);
            const commit: string = Array.from({ length: 40 }, () => random(16).toString(16)).join("");
            expect(issueUrl(WIDGETS, number)).toBe(`https://github.com/acme/widgets/issues/${number}`);
            expect(conceptUrl(WIDGETS, commit, `page-${number}`)).toBe(`https://github.com/acme/widgets/blob/${commit}/.nexus/concepts/page-${number}.md`);
        }
        // A file name cannot end the address early.
        expect(conceptUrl(WIDGETS, "abc", "c#?")).toBe("https://github.com/acme/widgets/blob/abc/.nexus/concepts/c%23%3F.md");
    });
});

describe("a selection in a newer graph (444:G31)", () => {
    it("stays unless its item or link no longer exists (444:G31)", () => {
        each((graph, seed) => {
            const newer: FeatureGraph = randomGraph(seed + 1000);
            const selections: NonNullable<Selection>[] = [...graph.nodes.map((n): NonNullable<Selection> => ({ type: "node", id: n.id })), ...graph.edges.map((e): NonNullable<Selection> => ({ type: "link", s: e.s, t: e.t }))];
            for (const selection of selections) {
                const there: boolean = selection.type === "node"
                    ? newer.nodes.some((n) => n.id === selection.id)
                    : newer.edges.some((e) => e.s === selection.s && e.t === selection.t);
                expect(stillThere(newer, selection)).toBe(there);
            }
        });
    });
});
