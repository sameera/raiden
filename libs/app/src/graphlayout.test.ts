// Story #447 (epic #444): the picture's rules (D12, D13). The property tests generate graphs from a
// fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import { createLayout, edgeWidth, fitView, placeLabels, radius, settle, SETTLE_STEPS, shortSlices, zoomAt, type GraphData, type Layout, type View } from "./graphlayout.ts";

function seeded(seed: number): (below: number) => number {
    let state: number = seed;
    return (below: number): number => {
        state = (state * 48271) % 2147483647;
        return state % below;
    };
}

function randomGraph(seed: number): GraphData {
    const random = seeded(seed);
    const features: number = 1 + random(5);
    const concepts: number = 1 + random(12);
    const nodes: GraphData["nodes"] = [];
    for (let i = 0; i < features; i++) {
        nodes.push({ id: `f${i + 1}`, type: "feature", title: `Feature ${i + 1}` });
    }
    for (let i = 0; i < concepts; i++) {
        nodes.push({ id: `c${i}`, type: "concept", title: `concept-${i}` });
    }
    const edges: GraphData["edges"] = [];
    for (let f = 0; f < features; f++) {
        for (let c = 0; c < concepts; c++) {
            if (random(3) === 0) {
                edges.push({ s: `f${f + 1}`, t: `c${c}`, epics: Array.from({ length: 1 + random(6) }, (_, i) => i + 1) });
            }
        }
    }
    for (let c = 1; c < concepts; c++) {
        if (random(3) === 0) {
            edges.push({ s: `c${c - 1}`, t: `c${c}` });
        }
    }
    return { nodes, edges };
}

function settled(graph: GraphData): Layout {
    const layout: Layout = createLayout(graph);
    settle(layout, 0, SETTLE_STEPS, () => 0);
    return layout;
}

describe("sizes of the picture (444:G24)", () => {
    it("a node with more links is bigger, whatever its kind (444:G24)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const random = seeded(seed);
            const links: number = random(200);
            const more: number = links + 1 + random(50);
            expect(radius("feature", more)).toBeGreaterThan(radius("feature", links));
            expect(radius("concept", more)).toBeGreaterThan(radius("concept", links));
        }
    });

    it("a feature link is 1 wide for one epic and 0.9 wider for each further epic (444:G24)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const epics: number = 1 + seeded(seed)(40);
            expect(edgeWidth(epics)).toBeCloseTo(1 + (epics - 1) * 0.9);
            expect(edgeWidth(epics + 1)).toBeGreaterThan(edgeWidth(epics));
        }
        expect(edgeWidth(undefined)).toBe(1);
    });

    it("every placed item takes the size of its number of links (444:G24)", () => {
        for (let seed = 1; seed <= 30; seed++) {
            const graph: GraphData = randomGraph(seed);
            const layout: Layout = createLayout(graph);
            for (const node of layout.nodes) {
                const links: number = graph.edges.filter((e) => e.s === node.id || e.t === node.id).length;
                expect(node.links).toBe(links);
                expect(node.r).toBe(radius(node.type, links));
            }
        }
    });
});

describe("placing the items", () => {
    it("gives the same picture for the same graph, with finite positions", () => {
        for (let seed = 1; seed <= 10; seed++) {
            const first: Layout = settled(randomGraph(seed));
            const second: Layout = settled(randomGraph(seed));
            expect(first.nodes.map((n) => [n.x, n.y])).toEqual(second.nodes.map((n) => [n.x, n.y]));
            expect(first.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
        }
    });

    it("places in slices that end at their time limit and together equal one run", () => {
        const graph: GraphData = randomGraph(7);
        const sliced: Layout = createLayout(graph);
        let time = 0;
        let done = 0;
        let slices = 0;
        while (done < SETTLE_STEPS) {
            // Each step takes 10 of the clock's milliseconds.
            done = settle(sliced, done, shortSlices, () => (time += 10) - 10);
            slices++;
        }
        expect(slices).toBeGreaterThan(1);
        expect(sliced.nodes.map((n) => [n.x, n.y])).toEqual(settled(graph).nodes.map((n) => [n.x, n.y]));
    });
});

describe("the view", () => {
    it("fits every item inside the window", () => {
        for (let seed = 1; seed <= 30; seed++) {
            const layout: Layout = settled(randomGraph(seed));
            const view: View = fitView(layout.nodes, 900, 600);
            for (const n of layout.nodes) {
                const x: number = view.x + n.x * view.k;
                const y: number = view.y + n.y * view.k;
                expect(x).toBeGreaterThanOrEqual(0);
                expect(x).toBeLessThanOrEqual(900);
                expect(y).toBeGreaterThanOrEqual(0);
                expect(y).toBeLessThanOrEqual(600);
            }
            expect(view.k).toBeLessThanOrEqual(2);
        }
    });

    it("zooms at the pointer and stays between 0.2 and 6", () => {
        const view: View = { x: 10, y: 20, k: 1 };
        const zoomed: View = zoomAt(view, 100, 50, -200);
        expect(zoomed.k).toBeGreaterThan(1);
        // The point under the pointer stays under it.
        expect((100 - zoomed.x) / zoomed.k).toBeCloseTo((100 - view.x) / view.k);
        expect((50 - zoomed.y) / zoomed.k).toBeCloseTo((50 - view.y) / view.k);
        expect(zoomAt(view, 0, 0, -100000).k).toBe(6);
        expect(zoomAt(view, 0, 0, 100000).k).toBe(0.2);
    });
});

describe("the names", () => {
    it("shows no two names over each other, and keeps the preferred one", () => {
        for (let seed = 1; seed <= 30; seed++) {
            const layout: Layout = settled(randomGraph(seed));
            const view: View = fitView(layout.nodes, 500, 400);
            const focus: string = layout.nodes[layout.nodes.length - 1]!.id;
            const labels = placeLabels(layout.nodes, view, focus, null);
            expect(labels.has(focus)).toBe(true);
            const boxes = [...labels.values()];
            for (let i = 0; i < boxes.length; i++) {
                for (let j = i + 1; j < boxes.length; j++) {
                    const a = boxes[i]!.box;
                    const b = boxes[j]!.box;
                    expect(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]).toBe(false);
                }
            }
        }
    });
});

describe("placing a newer graph (444:G31)", () => {
    it("starts every item that stays from its current place, whatever was added or removed (444:G31)", () => {
        let state: number = 31;
        const random = (below: number): number => (state = (state * 48271) % 2147483647) % below;
        const graphOf = (ids: number[]): GraphData => ({ nodes: ids.map((i) => ({ id: `n${i}`, type: "concept", title: `n${i}` })), edges: [] });
        for (let run = 0; run < 100; run++) {
            const pick = (): number[] => Array.from({ length: 12 }, (_, i) => i).filter(() => random(2) === 1);
            const before = createLayout(graphOf(pick()));
            for (const n of before.nodes) {
                n.x = random(1000) - 500;
                n.y = random(1000) - 500;
            }
            const ids: number[] = pick();
            const after = createLayout(graphOf(ids), before);
            const fresh = createLayout(graphOf(ids));
            after.nodes.forEach((n, i) => {
                const was = before.nodes.find((b) => b.id === n.id);
                expect([n.x, n.y]).toEqual(was ? [was.x, was.y] : [fresh.nodes[i]!.x, fresh.nodes[i]!.y]);
            });
        }
    });
});
