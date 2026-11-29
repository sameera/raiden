// Edge scroll during a row drag (story #139, D5). Holding a dragged row near the top or bottom of
// the visible backlog scrolls the page. The browser's own drag scroll starts only at the window's
// very edge, which sits under the host's header at the top and under the drawer at the bottom.
import { useEffect, useRef } from "preact/hooks";

// The height of each edge zone, in pixels.
export const EDGE_ZONE: number = 48;
// How long the pointer must stay in a zone before the page scrolls, so a drag that only crosses a
// zone does not move the page (G37).
export const EDGE_HOLD_MS: number = 300;
const TICK_MS: number = 16;
// Pixels per tick at the zone's inner side and at the edge. Modest, because the browser's own drag
// scroll may add to it at the window's bottom edge.
const MIN_SPEED: number = 2;
const MAX_SPEED: number = 12;

// The bottom of the host's fixed or sticky header at the top of the window, or 0 when there is
// none. Elements inside `own` are Raiden's and never count.
export function hostTop(own: Element | null): number {
    if (typeof document.elementFromPoint !== "function") {
        return 0;
    }
    let el: Element | null = document.elementFromPoint(window.innerWidth / 2, 1);
    while (el !== null && el !== document.body && el !== document.documentElement) {
        if (own?.contains(el)) {
            return 0;
        }
        const position: string = window.getComputedStyle(el).position;
        if (position === "fixed" || position === "sticky") {
            return Math.max(0, Math.round(el.getBoundingClientRect().bottom));
        }
        el = el.parentElement;
    }
    return 0;
}

export interface Edges {
    // The top of the visible backlog: below the host's header.
    top: number;
    // The bottom of the visible backlog: the drawer's top edge, or the window's bottom.
    bottom: number;
}

// While `active`, scrolls the page toward an edge whose zone holds the dragged pointer. It stops on
// drop, on drag end, or when the pointer leaves the zone (G21).
export function useEdgeScroll(active: boolean, edges: () => Edges): void {
    const read = useRef<() => Edges>(edges);
    read.current = edges;
    useEffect(() => {
        if (!active) {
            return;
        }
        let zone: -1 | 0 | 1 = 0;
        let since: number = 0;
        let depth: number = 0;
        let timer: ReturnType<typeof setInterval> | null = null;
        const stop = (): void => {
            if (timer !== null) {
                clearInterval(timer);
                timer = null;
            }
        };
        const tick = (): void => {
            if (zone !== 0 && Date.now() - since >= EDGE_HOLD_MS) {
                window.scrollBy(0, zone * Math.round(MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.min(1, Math.max(0, depth))));
            }
        };
        const onOver = (e: DragEvent): void => {
            const { top, bottom } = read.current();
            const y: number = e.clientY;
            const next: -1 | 0 | 1 = y >= top && y < top + EDGE_ZONE ? -1 : y < bottom && y >= bottom - EDGE_ZONE ? 1 : 0;
            depth = next < 0 ? (top + EDGE_ZONE - y) / EDGE_ZONE : next > 0 ? (y - (bottom - EDGE_ZONE)) / EDGE_ZONE : 0;
            if (next !== zone) {
                zone = next;
                since = Date.now();
                stop();
                if (zone !== 0) {
                    timer = setInterval(tick, TICK_MS);
                }
            }
        };
        const end = (): void => {
            zone = 0;
            stop();
        };
        document.addEventListener("dragover", onOver, true);
        document.addEventListener("drop", end, true);
        document.addEventListener("dragend", end, true);
        return () => {
            end();
            document.removeEventListener("dragover", onOver, true);
            document.removeEventListener("drop", end, true);
            document.removeEventListener("dragend", end, true);
        };
    }, [active]);
}
