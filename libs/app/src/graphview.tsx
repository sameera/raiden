// The drawn graph of the Features page (epic #444, story #447; D12, D13, D15). A person drags the
// background to pan, scrolls to zoom at the pointer, and drags an item to move it. The picture is
// one labelled image to a screen reader.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { createLayout, edgeWidth, fitView, placeLabels, settle, SETTLE_STEPS, shortSlices, tick, zoomAt, type GraphData, type Layout, type PlacedEdge, type PlacedNode, type View } from "./graphlayout.ts";

// The size used while the page cannot be measured.
const FALLBACK = { width: 800, height: 600 };
// A press that moves less than this is not a drag.
const DRAG_FROM: number = 4;

interface Drag {
    x: number;
    y: number;
    node: PlacedNode | undefined;
    from: View;
    moved: boolean;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;
const linkKey = (e: PlacedEdge): string => `${e.a.id} ${e.b.id}`;

// Places the items in short slices, so the page stays usable meanwhile. A newer graph starts its
// items from their current places, and the earlier picture shows until it is placed (D17).
function usePlacing(graph: GraphData): { layout: Layout; ready: boolean } {
    const [placed, setPlaced] = useState<Layout | null>(null);
    const shown = useRef<Layout | null>(null);
    shown.current = placed;
    const next: Layout = useMemo(() => createLayout(graph, shown.current ?? undefined), [graph]);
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

export function GraphView({ graph }: { graph: GraphData }): VNode {
    const { layout, ready } = usePlacing(graph);
    const svg = useRef<SVGSVGElement>(null);
    const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
    const [hover, setHover] = useState<string | null>(null);
    // Counts the moves of items, which change the layout in place.
    const [, setMoves] = useState<number>(0);
    const drag = useRef<Drag | null>(null);
    const moved = useRef<boolean>(false);

    const fit = (): void => {
        const box: DOMRect | undefined = svg.current?.getBoundingClientRect();
        moved.current = false;
        setView(fitView(layout.nodes, box?.width || FALLBACK.width, box?.height || FALLBACK.height));
    };
    useLayoutEffect(() => {
        if (!ready) {
            return;
        }
        // A view the person has moved stays, also when a newer graph is placed.
        if (!moved.current) {
            fit();
        }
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
    const onPointerDown = (event: PointerEvent): void => {
        if (event.button !== 0) {
            return;
        }
        const [x, y] = at(event);
        drag.current = { x, y, node: nodeAt(event), from: view, moved: false };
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

    // What the pointed item is linked to stays bright.
    const bright: Set<string> | null = hover
        ? new Set([hover, ...layout.edges.flatMap((e) => (e.a.id === hover ? [e.b.id] : e.b.id === hover ? [e.a.id] : []))])
        : null;
    const labels = ready ? placeLabels(layout.nodes, view, hover, bright) : new Map();

    return (
        <>
            <div class="rd-features__tools">
                <button type="button" class="rd-btn rd-btn--sm" disabled={!ready} onClick={fit}>
                    Fit to view
                </button>
            </div>
            <div class="rd-features__stage">
                <svg
                    ref={svg}
                    class={`rd-graph${bright ? " is-dimmed" : ""}`}
                    role="img"
                    aria-label="Graph of the repository's features and concepts"
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={release}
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
                                        class={`rd-graph__edge${e.epics ? " rd-graph__edge--feature" : ""}${hover && (e.a.id === hover || e.b.id === hover) ? " is-on" : ""}`}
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
                                    const cls: string = `rd-graph__node rd-graph__node--${n.type}${bright?.has(n.id) ? " is-on" : ""}`;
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
        </>
    );
}
