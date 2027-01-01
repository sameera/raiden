// The picture of the Features page (epic #444, story #447; D12, D13): sizes, placing, the view and
// the names. The placing starts from fixed positions and uses no random numbers, so one graph
// always gives one picture.

export type NodeType = "feature" | "concept";

export interface GraphNode {
    id: string;
    type: NodeType;
    title: string;
}

// A link of a feature to a concept has its epics. A link of two concepts has none.
export interface GraphEdge {
    s: string;
    t: string;
    epics?: number[];
}

export interface GraphData {
    nodes: GraphNode[];
    edges: GraphEdge[];
}

export interface PlacedNode extends GraphNode {
    // The number of all its links.
    links: number;
    // The number of its links that are placed, which pull it.
    degree: number;
    r: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    // Held by the pointer.
    fixed?: boolean;
}

export interface PlacedEdge {
    a: PlacedNode;
    b: PlacedNode;
    epics?: number[];
}

export interface Layout {
    nodes: PlacedNode[];
    edges: PlacedEdge[];
}

export interface View {
    x: number;
    y: number;
    k: number;
}

export interface Label {
    x: number;
    y: number;
    // Left, top, right and bottom on the screen.
    box: [number, number, number, number];
}

export const SETTLE_STEPS: number = 320;
// The longest one slice of placing runs, well under a tenth of a second.
export const shortSlices: number = 40;
const COOLING: number = 0.985;
const MIN_ZOOM: number = 0.2;
const MAX_ZOOM: number = 6;

export function radius(type: NodeType, links: number): number {
    return type === "feature" ? 9 + Math.sqrt(links) * 1.3 : 4 + Math.sqrt(links) * 1.6;
}

export function edgeWidth(epics: number | undefined): number {
    return epics === undefined ? 1 : 1 + (epics - 1) * 0.9;
}

// Each item starts at a place fixed by its position in the list, or, when `from` has it, where it
// is there. When filters hide links, `whole` has them all, so an item keeps its size.
export function createLayout(graph: GraphData, from?: Layout, whole: GraphData = graph): Layout {
    const links: Map<string, number> = new Map();
    for (const e of whole.edges) {
        for (const id of [e.s, e.t]) {
            links.set(id, (links.get(id) ?? 0) + 1);
        }
    }
    const places: Map<string, PlacedNode> = new Map(from?.nodes.map((n) => [n.id, n]));
    const nodes: PlacedNode[] = graph.nodes.map((n, i) => {
        const turn: number = i * 2.39996;
        const distance: number = 24 * Math.sqrt(i + 1);
        const was: PlacedNode | undefined = places.get(n.id);
        return { ...n, links: links.get(n.id) ?? 0, degree: 0, r: 0, x: was?.x ?? distance * Math.cos(turn), y: was?.y ?? distance * Math.sin(turn), vx: 0, vy: 0 };
    });
    const byId: Map<string, PlacedNode> = new Map(nodes.map((n) => [n.id, n]));
    const edges: PlacedEdge[] = [];
    for (const e of graph.edges) {
        const a: PlacedNode | undefined = byId.get(e.s);
        const b: PlacedNode | undefined = byId.get(e.t);
        if (a && b) {
            a.degree++;
            b.degree++;
            edges.push({ a, b, epics: e.epics });
        }
    }
    for (const n of nodes) {
        n.r = radius(n.type, n.links);
    }
    return { nodes, edges };
}

// One step: links pull, items push each other apart, and all drift to the middle.
export function tick({ nodes, edges }: Layout, alpha: number): void {
    for (const e of edges) {
        const dx: number = e.b.x - e.a.x;
        const dy: number = e.b.y - e.a.y;
        const d: number = Math.hypot(dx, dy) || 1;
        const pull: number = ((d - (e.epics ? 120 : 75)) / d) * alpha * 0.7 / Math.min(e.a.degree, e.b.degree);
        const share: number = e.a.degree / (e.a.degree + e.b.degree);
        e.b.vx -= dx * pull * share;
        e.b.vy -= dy * pull * share;
        e.a.vx += dx * pull * (1 - share);
        e.a.vy += dy * pull * (1 - share);
    }
    for (let i = 0; i < nodes.length; i++) {
        const a: PlacedNode = nodes[i]!;
        for (let j = i + 1; j < nodes.length; j++) {
            const b: PlacedNode = nodes[j]!;
            const dx: number = b.x - a.x || 0.1;
            const dy: number = b.y - a.y || 0.1;
            const d: number = Math.hypot(dx, dy);
            let f: number = (900 * alpha) / (d * d);
            const gap: number = a.r + b.r + 14 - d;
            if (gap > 0) {
                f += (gap / d) * 0.35;
            }
            a.vx -= dx * f;
            a.vy -= dy * f;
            b.vx += dx * f;
            b.vy += dy * f;
        }
        const drift: number = a.degree ? 1 : 4;
        a.vx -= a.x * 0.045 * drift * alpha;
        a.vy -= a.y * 0.06 * drift * alpha;
    }
    for (const n of nodes) {
        if (n.fixed) {
            n.vx = n.vy = 0;
            continue;
        }
        n.vx *= 0.6;
        n.vy *= 0.6;
        n.x += n.vx;
        n.y += n.vy;
    }
}

// Runs steps from `done` until they are all done or the slice's time is used, and gives the number
// done. At least one step runs.
export function settle(layout: Layout, done: number, limit: number, now: () => number): number {
    const start: number = now();
    let step: number = done;
    while (step < SETTLE_STEPS) {
        tick(layout, COOLING ** step);
        step++;
        if (now() - start >= limit) {
            break;
        }
    }
    return step;
}

// The view that shows every item, with room for names and the legend.
export function fitView(nodes: PlacedNode[], width: number, height: number): View {
    if (nodes.length === 0) {
        return { x: width / 2, y: height / 2, k: 1 };
    }
    let x0: number = Infinity;
    let x1: number = -Infinity;
    let y0: number = Infinity;
    let y1: number = -Infinity;
    for (const n of nodes) {
        x0 = Math.min(x0, n.x);
        x1 = Math.max(x1, n.x);
        y0 = Math.min(y0, n.y);
        y1 = Math.max(y1, n.y);
    }
    const room = (size: number, margin: number): number => Math.max(size - margin, size / 2);
    const k: number = Math.min(2, room(width, 170) / (x1 - x0 || 1), room(height, 150) / (y1 - y0 || 1));
    const lift: number = Math.min(25, height / 20);
    return { k, x: width / 2 - ((x0 + x1) / 2) * k, y: height / 2 - lift - ((y0 + y1) / 2) * k };
}

// Zooms by a scroll distance while the point under the pointer stays there. A view that Fit to
// view left below the smallest zoom does not jump on the next scroll.
export function zoomAt(view: View, x: number, y: number, deltaY: number): View {
    const k: number = Math.max(Math.min(MIN_ZOOM, view.k), Math.min(MAX_ZOOM, view.k * Math.exp(-deltaY * 0.0015)));
    return { k, x: x - ((x - view.x) * k) / view.k, y: y - ((y - view.y) * k) / view.k };
}

// Where each name goes on the screen. Names keep one size at every zoom, and the more important
// one wins where two would overlap: the focused item, then a feature, then more links. A name sits
// below its item, else above it. A feature or the focused item may cover a node, never a name. With
// `bright` set, only those items are named.
export function placeLabels(nodes: PlacedNode[], view: View, focus: string | null, bright: Set<string> | null): Map<string, Label> {
    const rank = (n: PlacedNode): number => (n.id === focus ? 1e6 : 0) + (n.type === "feature" ? 1e3 : 0) + n.links;
    const spots = nodes.map((n) => ({ id: n.id, x: view.x + n.x * view.k, y: view.y + n.y * view.k, r: n.r * view.k }));
    const labels: Map<string, Label> = new Map();
    const taken: Label["box"][] = [];
    for (const n of [...nodes].sort((a, b) => rank(b) - rank(a))) {
        if (bright && !bright.has(n.id)) {
            continue;
        }
        const x: number = view.x + n.x * view.k;
        const mid: number = view.y + n.y * view.k;
        const r: number = n.r * view.k;
        const width: number = n.title.length * (n.type === "feature" ? 7.4 : 6.5) + 6;
        const boxAt = (y: number): Label["box"] => [x - width / 2, y - 12, x + width / 2, y + 4];
        const clear = (y: number, strict: boolean): boolean => {
            const box: Label["box"] = boxAt(y);
            if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) {
                return false;
            }
            return !(strict && spots.some((s) => s.id !== n.id && s.x + s.r > box[0] && s.x - s.r < box[2] && s.y + s.r > box[1] && s.y - s.r < box[3]));
        };
        const places: number[] = [mid + r + 14, mid - r - 6];
        const must: boolean = n.type === "feature" || n.id === focus;
        const y: number | undefined = places.find((p) => clear(p, true)) ?? (must ? places.find((p) => clear(p, false)) : undefined);
        if (y !== undefined) {
            const box: Label["box"] = boxAt(y);
            taken.push(box);
            labels.set(n.id, { x, y, box });
        }
    }
    return labels;
}
