import { useLayoutEffect, useMemo, useState } from "preact/hooks";
import type { VNode } from "preact";
import type { Origin } from "./allprojectsload.ts";
import { bandMoves } from "./bandmoves.ts";
import { useOrderSaves } from "./bandorder.ts";
import { childStore } from "./childmoves.ts";
import type { GitHubGateway } from "./gateway.ts";
import { recordEdit } from "./groomingcache.ts";
import { moveKey, useMoves } from "./moves.ts";
import type { Limiter } from "./subtree.ts";
import { now } from "./timing.ts";

export interface OriginMoves {
    origin: Origin;
    order: (band: string) => string[] | null;
    save: (band: string, ids: string[]) => void;
    move: ReturnType<typeof bandMoves>["moveTo"];
    reorder: ReturnType<typeof bandMoves>["reorder"];
}

export interface Session {
    gateway: GitHubGateway;
    login: string;
    watchPerson?: () => () => boolean;
}

// One move book per origin, even when two projects contain the same issue. Keep it mounted
// independently of the groups, which can disappear when filtered or emptied by a move.
export function ProjectMoves({ origin, gateway, login, watchPerson, limiter, publish }: Session & {
    origin: Origin;
    limiter: Limiter;
    publish: (moves: OriginMoves) => void;
}): VNode {
    const { lead, issues, sync } = origin;
    const key = moveKey(login, lead);
    const children = useMemo(() => {
        // Retrying a failed sibling rebuilds the origin but retains the lead's sync.
        // Keep its pending writes and confirmed moves over that original snapshot.
        const store = childStore(sync);
        store.limiter = limiter;
        return store;
    }, [sync, limiter]);
    const { bands, moveAll, notice, saving, dismissError } = useMoves({
        gateway, repo: lead, pageKey: key, loaded: origin.bands, loadKey: [], mayEdit: sync.mayEdit, store: children,
        watchPerson, issueOf: (id) => issues.find((issue) => issue.id === id) ?? null,
        onSaved: (id, band, github) => recordEdit(login, lead, { kind: "move", at: now(), id, band, github }),
    });
    const saves = useOrderSaves(gateway, lead, key);
    const [orders, setOrders] = useState(new Map<string, string[]>());
    useLayoutEffect(() => {
        const order = (band: string): string[] | null => orders.get(band) ?? sync.orders.get(band) ?? null;
        const save = (band: string, ids: string[]): void => {
            setOrders((old) => new Map(old).set(band, ids));
            saves.save(band, ids);
            recordEdit(login, lead, { kind: "order", at: now(), band, ids });
        };
        const { moveTo: move, reorder } = bandMoves({
            gateway, issues, assigned: bands, children, sync, moved: new Map(), moveAll, bandOrder: order, setBandOrder: save,
        });
        publish({ origin: { ...origin, bands }, order, save, move, reorder });
    }, [origin, bands, orders, gateway, login, watchPerson]);
    return (
        <>
            {notice && <p class="rd-groom-note" role={saving ? "status" : "alert"}>
                {origin.name} · {notice}
                {!saving && <button class="rd-btn" type="button" onClick={dismissError}>Dismiss</button>}
            </p>}
            {saves.notice && <p class="rd-groom-note" role="alert">{origin.name} · {saves.notice}</p>}
        </>
    );
}
