import type { RefObject } from "preact";
import { useEffect } from "preact/hooks";

export const EDGE_ZONE: number = 48;
export const EDGE_HOLD_MS: number = 300;
const TICK_MS: number = 16;
const MIN_SPEED: number = 2;
const MAX_SPEED: number = 12;

// Scroll the backlog after a dragged row hovers near one of its edges.
export function useEdgeScroll(active: boolean, target: RefObject<HTMLDivElement | null>): void {
    useEffect(() => {
        const panel = target.current;
        if (!active || !panel) {
            return;
        }
        const page = panel.parentElement?.classList.contains("rd-groom__body--drawer");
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
                (page ? window : panel).scrollBy(0, zone * Math.round(MIN_SPEED + (MAX_SPEED - MIN_SPEED) * Math.min(1, Math.max(0, depth))));
            }
        };
        const onOver = (e: DragEvent): void => {
            const { left, right, top, bottom } = page
                ? { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }
                : panel.getBoundingClientRect();
            const y: number = e.clientY;
            if (e.clientX < left || e.clientX >= right || y < top || y >= bottom) {
                end();
                return;
            }
            const edge = Math.min(EDGE_ZONE, (bottom - top) / 2);
            const next: -1 | 0 | 1 = y < top + edge ? -1 : y >= bottom - edge ? 1 : 0;
            depth = next < 0 ? (top + edge - y) / edge : next > 0 ? (y - (bottom - edge)) / edge : 0;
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
    }, [active, target]);
}
