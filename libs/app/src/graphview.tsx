// The drawn graph of the Features page and its details panel (epic #444, stories #447 and #450;
// D12, D13, D15), with its filters (story #451; D19). A person drags the background to pan, scrolls to zoom at the pointer, drags an
// item to move it, and clicks an item or a link to select it. The picture is one labelled image to a
// screen reader.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { FeaturePanel } from "./featurepanel.tsx";
import type { FeatureGraph } from "./featuresread.ts";
import { brightItems, stillThere, type Selection } from "./graphdetails.ts";
import { mostEpics, NO_FILTERS, visibleGraph, type Filters, type Steps } from "./graphfilters.ts";
import { createLayout, edgeWidth, fitView, placeLabels, settle, SETTLE_STEPS, shortSlices, tick, zoomAt, type GraphData, type Layout, type PlacedEdge, type PlacedNode, type View } from "./graphlayout.ts";
import type { Repo } from "./repo.tsx";

// The size used while the page cannot be measured.
const FALLBACK = { width: 800, height: 600 };
// A press that moves less than this is not a drag.
const DRAG_FROM: number = 4;

interface Drag {
    x: number;
    y: number;
    node: PlacedNode | undefined;
    // What a press that does not move selects.
    pressed: Selection;
    from: View;
    moved: boolean;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const linkKey = (e: PlacedEdge): string => `${e.a.id} ${e.b.id}`;

// Places the items in short slices, so the page stays usable meanwhile. A newer graph starts its
// items from their current places, and the earlier picture shows until it is placed (D17). An item
// that a filter hid starts from where it last was.
function usePlacing(graph: GraphData, whole: GraphData): { layout: Layout; ready: boolean } {
    const [placed, setPlaced] = useState<Layout | null>(null);
    const shown = useRef<Layout | null>(null);
    shown.current = placed;
    const places = useRef<Map<string, PlacedNode>>(new Map());
    const next: Layout = useMemo(() => {
        for (const n of shown.current?.nodes ?? []) {
            places.current.set(n.id, n);
        }
        return createLayout(graph, { nodes: [...places.current.values()], edges: [] }, whole);
    }, [graph]);
    useEffect(() => {
        let done: number = 0;
        let timer: ReturnType<typeof setTimeout>;
        const slice = (): void => {
            done = settle(next, done, shortSlices, () => performance.now());
            if (done < SETTLE_STEPS) {
                timer = setTimeout(slice, 0);
            } else {
                setPlaced(next);
            }
        };
        timer = setTimeout(slice, 0);
        return () => clearTimeout(timer);
    }, [next]);
    return { layout: placed ?? next, ready: placed !== null };
}

export function GraphView({ repo, graph }: { repo: Repo; graph: FeatureGraph }): VNode {
    // The selection stays when a newer graph arrives, unless its item or link is gone (D17).
    const [chosen, setChosen] = useState<Selection>(null);
    const selection: Selection = stillThere(graph, chosen) ? chosen : null;
    if (chosen && !selection) {
        setChosen(null);
    }
    const [query, setQuery] = useState<string>("");
    const [filters, setFilters] = useState<Filters>(NO_FILTERS);
    const most: number = mostEpics(graph);
    // No link of a newer graph may reach the chosen minimum.
    if (filters.minEpics > most) {
        setFilters({ ...filters, minEpics: most });
    }
    // The selection changes what shows only while the steps are limited.
    const around: string = filters.steps ? JSON.stringify(selection) : "";
    const visible: GraphData = useMemo(() => visibleGraph(graph, filters, selection), [graph, filters, around]);
    const { layout, ready } = usePlacing(visible, graph);
    const svg = useRef<SVGSVGElement>(null);
    const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
    const [hover, setHover] = useState<string | null>(null);
    // Counts the moves of items, which change the layout in place.
    const [, setMoves] = useState<number>(0);
    const drag = useRef<Drag | null>(null);
    // Whether the person has moved the view since it was last fitted.
    const moved = useRef<boolean>(false);
    // Whether the picture being placed is fitted once it is ready, also if the person moves the view
    // before that.
    const fitNext = useRef<boolean>(true);

    const select = (next: Selection): void => {
        setHover(null);
        setQuery("");
        setChosen(next);
        // Other items show, so they are fitted.
        if (filters.steps && JSON.stringify(next) !== JSON.stringify(selection)) {
            fitNext.current = true;
        }
    };
    // A changed filter places the shown items again and fits them, also after the view was moved.
    const filter = (change: Partial<Filters>): void => {
        fitNext.current = true;
        setFilters({ ...filters, ...change });
    };
    const fit = (): void => {
        const box: DOMRect | undefined = svg.current?.getBoundingClientRect();
        moved.current = false;
        const fitted: View = fitView(layout.nodes, box?.width || FALLBACK.width, box?.height || FALLBACK.height);
        setView(fitted);
        // A drag in progress started from the earlier view, so it ends, and a press goes on from here.
        if (drag.current?.moved) {
            release();
        } else if (drag.current) {
            drag.current.from = fitted;
        }
    };
    useLayoutEffect(() => {
        if (!ready) {
            return;
        }
        // A view the person has moved stays, also when a newer graph is placed.
        if (fitNext.current || !moved.current) {
            fit();
        }
        fitNext.current = false;
        // A resize keeps the person's pan and zoom once they have moved the view (D12).
        const resized = (): void => {
            if (!moved.current) {
                fit();
            }
        };
        window.addEventListener("resize", resized);
        const observer: ResizeObserver | undefined = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(resized);
        if (observer && svg.current) {
            observer.observe(svg.current);
        }
        return () => {
            window.removeEventListener("resize", resized);
            observer?.disconnect();
        };
    }, [ready, layout]);

    const at = (event: MouseEvent): [number, number] => {
        const box: DOMRect = svg.current!.getBoundingClientRect();
        return [event.clientX - box.left, event.clientY - box.top];
    };
    const nodeAt = (event: Event): PlacedNode | undefined => {
        const id: string | null | undefined = (event.target as Element).closest?.("[data-node]")?.getAttribute("data-node");
        return id ? layout.nodes.find((n) => n.id === id) : undefined;
    };
    const release = (): void => {
        if (drag.current?.node) {
            drag.current.node.fixed = false;
        }
        drag.current = null;
    };
    const onPointerUp = (): void => {
        const held: Drag | null = drag.current;
        release();
        if (held && !held.moved) {
            select(held.pressed);
        }
    };
    const onPointerDown = (event: PointerEvent): void => {
        if (event.button !== 0) {
            return;
        }
        const [x, y] = at(event);
        const node: PlacedNode | undefined = nodeAt(event);
        const key: string | null | undefined = (event.target as Element).closest?.("[data-edge]")?.getAttribute("data-edge");
        const edge: PlacedEdge | undefined = key ? layout.edges.find((e) => linkKey(e) === key) : undefined;
        const pressed: Selection = node ? { type: "node", id: node.id } : edge ? { type: "link", s: edge.a.id, t: edge.b.id } : null;
        drag.current = { x, y, node, pressed, from: view, moved: false };
        svg.current?.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent): void => {
        const held: Drag | null = drag.current;
        if (!held) {
            setHover(nodeAt(event)?.id ?? null);
            return;
        }
        const [x, y] = at(event);
        if (!held.moved && Math.hypot(x - held.x, y - held.y) < DRAG_FROM) {
            return;
        }
        held.moved = true;
        if (held.node) {
            held.node.fixed = true;
            held.node.x = (x - view.x) / view.k;
            held.node.y = (y - view.y) / view.k;
            tick(layout, 0.12);
            setMoves((n) => n + 1);
        } else {
            moved.current = true;
            setView({ k: held.from.k, x: held.from.x + x - held.x, y: held.from.y + y - held.y });
        }
    };
    useEffect(() => {
        const element: SVGSVGElement | null = svg.current;
        if (!element) {
            return;
        }
        // Added by hand: the page must not scroll while the picture zooms.
        const onWheel = (event: WheelEvent): void => {
            event.preventDefault();
            const [x, y] = at(event);
            moved.current = true;
            setView((now) => zoomAt(now, x, y, event.deltaY));
        };
        element.addEventListener("wheel", onWheel, { passive: false });
        return () => element.removeEventListener("wheel", onWheel);
    }, []);

    // The pointed item, else the selection, stays bright with what it is linked to.
    const pointed: Selection = hover ? { type: "node", id: hover } : selection;
    const bright: Set<string> | null = brightItems(visible, pointed);
    const focus: string | null = pointed?.type === "node" ? pointed.id : null;
    const isOn = (e: PlacedEdge): boolean => (pointed?.type === "link" ? e.a.id === pointed.s && e.b.id === pointed.t : e.a.id === focus || e.b.id === focus);
    const labels = ready ? placeLabels(layout.nodes, view, focus, bright) : new Map();

    return (
        <>
            <div class="rd-features__tools">
                <label class="rd-features__filter">
                    Show
                    <select class="rd-select" value={String(filters.steps)} onChange={(e) => filter({ steps: Number((e.currentTarget as HTMLSelectElement).value) as Steps })}>
                        <option value="0">Whole graph</option>
                        <option value="1">1 step around selection</option>
                        <option value="2">2 steps around selection</option>
                    </select>
                </label>
                <label class="rd-switch">
                    <input type="checkbox" role="switch" class="rd-switch__input" checked={filters.conceptLinks} onChange={(e) => filter({ conceptLinks: (e.currentTarget as HTMLInputElement).checked })} />
                    Concept links
                </label>
                <label class="rd-features__filter">
                    Min. epics per feature link
                    <select class="rd-select" value={String(filters.minEpics)} onChange={(e) => filter({ minEpics: Number((e.currentTarget as HTMLSelectElement).value) })}>
                        {Array.from({ length: most }, (_, i) => (
                            <option key={i} value={String(i + 1)}>
                                {i + 1}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="button" class="rd-btn rd-btn--sm" disabled={!ready} onClick={fit}>
                    Fit to view
                </button>
            </div>
            <div class="rd-features__body">
                <div class="rd-features__stage">
                    <svg
                        ref={svg}
                        class={`rd-graph${bright ? " is-dimmed" : ""}`}
                        role="img"
                        aria-label="Graph of the repository's features and concepts"
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={release}
                        onPointerLeave={() => {
                            if (!drag.current) {
                                setHover(null);
                            }
                        }}
                    >
                        {ready && (
                            <>
                                <g class="rd-graph__world" transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                                    {layout.edges.map((e) => (
                                        <line
                                            key={linkKey(e)}
                                            data-link={linkKey(e)}
                                            class={`rd-graph__edge${e.epics ? " rd-graph__edge--feature" : ""}${isOn(e) ? " is-on" : ""}`}
                                            stroke-width={edgeWidth(e.epics?.length)}
                                            x1={e.a.x}
                                            y1={e.a.y}
                                            x2={e.b.x}
                                            y2={e.b.y}
                                        />
                                    ))}
                                    {layout.edges.map((e) => (
                                        <line key={linkKey(e)} data-edge={linkKey(e)} class="rd-graph__hit" x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y}>
                                            <title>{`${e.a.title} – ${e.b.title}: ${e.epics ? count(e.epics.length, "epic") : "concepts touch"}`}</title>
                                        </line>
                                    ))}
                                    {layout.nodes.map((n) => {
                                        const cls: string = `rd-graph__node rd-graph__node--${n.type}${bright?.has(n.id) ? " is-on" : ""}${selection?.type === "node" && selection.id === n.id ? " is-selected" : ""}`;
                                        const title: VNode = <title>{`${n.title} (${n.type}, ${count(n.links, "link")})`}</title>;
                                        return n.type === "feature" ? (
                                            <rect key={n.id} data-node={n.id} class={cls} x={n.x - n.r} y={n.y - n.r} width={2 * n.r} height={2 * n.r} rx={4}>
                                                {title}
                                            </rect>
                                        ) : (
                                            <circle key={n.id} data-node={n.id} class={cls} cx={n.x} cy={n.y} r={n.r}>
                                                {title}
                                            </circle>
                                        );
                                    })}
                                </g>
                                <g>
                                    {layout.nodes.map((n) => {
                                        const label = labels.get(n.id);
                                        return label ? (
                                            <text key={n.id} class={`rd-text-small rd-graph__label rd-graph__label--${n.type}`} x={label.x} y={label.y}>
                                                {n.title}
                                            </text>
                                        ) : null;
                                    })}
                                </g>
                            </>
                        )}
                    </svg>
                    <div class="rd-graph-legend rd-text-small">
                        <span>
                            <i class="rd-graph-legend__mark rd-graph-legend__mark--feature" />
                            Feature
                        </span>
                        <span>
                            <i class="rd-graph-legend__mark rd-graph-legend__mark--concept" />
                            Concept
                        </span>
                        <span>
                            <i class="rd-graph-legend__line rd-graph-legend__line--feature" />
                            Epics link them (thicker = more)
                        </span>
                        <span>
                            <i class="rd-graph-legend__line" />
                            Concepts touch
                        </span>
                        <span>Bigger = more links</span>
                    </div>
                </div>
                <FeaturePanel repo={repo} graph={graph} selection={selection} onSelect={select} query={query} onQuery={setQuery} />
            </div>
        </>
    );
}
