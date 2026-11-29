// The band order write (epic #149, story #152, D8, D9). After each reorder of a band that is not a
// project sprint, the page sends the band's whole order; Raiden's backend overwrites the band's
// one order record. At most one save runs per band, and the newest order waits behind it.
import { useRef, useState } from "preact/hooks";
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { MOVE_CAUSE_TEXT, type MoveCause } from "./moves.ts";

export const ORDER_PATH: string = "/grooming/order";

// Saves `issues` as the order of `band`: a Raiden sprint's id, or "" for the no-sprint band.
export async function saveOrder(gateway: GitHubGateway, repo: Repo, band: string, issues: string[]): Promise<MoveCause | null> {
    let result: GitHubResult;
    try {
        result = await gateway.request({
            to: "backend",
            path: ORDER_PATH,
            method: "POST",
            body: { owner: repo.owner, name: repo.name, band: band === "" ? null : band, issues },
        });
    } catch {
        return "backend-unavailable";
    }
    if (result.ok) {
        return null;
    }
    if (result.kind === "permission") {
        return "not-allowed";
    }
    return result.kind === "network" ? "backend-unavailable" : "other";
}

export interface OrderSaves {
    // Queues a save of the band's whole order.
    save: (band: string, issues: string[]) => void;
    // The notice of the last failed save on this page, or null.
    notice: string | null;
}

// One page's order saves. A failed save keeps the order on screen and shows a notice (G21).
export function useOrderSaves(gateway: GitHubGateway, repo: Repo | null, pageKey: string): OrderSaves {
    const book = useRef<{ key: string; inFlight: Set<string>; queued: Map<string, string[]> }>({ key: pageKey, inFlight: new Set(), queued: new Map() });
    if (book.current.key !== pageKey) {
        book.current = { key: pageKey, inFlight: new Set(), queued: new Map() };
    }
    const [failure, setFailure] = useState<{ key: string; cause: MoveCause } | null>(null);
    const send = (at: Repo, band: string, issues: string[]): void => {
        const mine = book.current;
        mine.inFlight.add(band);
        void saveOrder(gateway, at, band, issues).then((cause: MoveCause | null) => {
            mine.inFlight.delete(band);
            const next: string[] | undefined = mine.queued.get(band);
            mine.queued.delete(band);
            if (next !== undefined) {
                send(at, band, next);
            }
            if (book.current === mine) {
                setFailure(cause === null ? null : { key: mine.key, cause });
            }
        });
    };
    const save = (band: string, issues: string[]): void => {
        if (!repo) {
            return;
        }
        if (book.current.inFlight.has(band)) {
            book.current.queued.set(band, issues);
        } else {
            send(repo, band, issues);
        }
    };
    const notice: string | null =
        failure !== null && failure.key === pageKey ? `The order of this band was not saved. ${MOVE_CAUSE_TEXT[failure.cause]}` : null;
    return { save, notice };
}
