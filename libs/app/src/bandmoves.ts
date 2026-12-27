import type { GapPlacement } from "./backloglist.ts";
import { buildTree, type LiveIssue } from "./backlogload.ts";
import { bandIds } from "./bandrows.tsx";
import { readFollowers, type ChildStore } from "./childmoves.ts";
import { foundBand } from "./foundissue.tsx";
import type { GitHubGateway } from "./gateway.ts";
import type { SyncLoad, SyncSource } from "./groomingsync.ts";
import type { ChildSearch, Moves } from "./moves.ts";
import { localToday } from "./progress.ts";
import { anchorOf, followersOf, parentMap, placeBlock, subtreeOf } from "./subtree.ts";

// Both Grooming views use the same hierarchy, child search and destination order.
export function bandMoves({ gateway, issues, assigned, children, sync, moved, moveAll, bandOrder, setBandOrder }: {
    gateway: GitHubGateway;
    issues: LiveIssue[];
    assigned: Moves["bands"];
    children: ChildStore;
    sync: SyncLoad | null;
    moved: Map<string, string | null>;
    moveAll: Moves["moveAll"];
    bandOrder: (band: string) => string[] | null;
    setBandOrder: (band: string, ids: string[]) => void;
}) {
    // The sprint the page shows for an issue, unsaved moves included (epic #373, D2). One the backlog
    // did not list has the sprint the page knows for it: a move made on this page, or Raiden's saved one.
    const sprintShown = (issue: LiveIssue): string | null => {
        const listed: string | null | undefined = assigned.get(issue.id);
        if (listed !== undefined) {
            return listed;
        }
        const given: string | null | undefined = children.sprintBefore(issue.id, Infinity);
        return given !== undefined ? given : unlistedSprint(issue);
    };
    const unlistedSprint = (issue: LiveIssue): string | null =>
        sync?.ok ? foundBand({ ...issue, inQuery: true }, sync.sprints, sync.source, sync.assignments, moved) : null;
    // The search for the children the backlog did not load, from the moved issues and their sprints
    // before the move (epic #373, D4).
    const childSearch = (roots: string[]): ChildSearch | undefined => {
        if (!sync?.ok) {
            return undefined;
        }
        const source: SyncSource | null = sync.source;
        const from = roots.filter((id: string) => assigned.has(id)).map((id: string) => ({ id, sprint: assigned.get(id) ?? null }));
        return (seq: number, alive: () => boolean) =>
            readFollowers({
                gateway,
                source,
                roots: from,
                listed: (id: string) => assigned.has(id),
                // A sprint given before this move is what the page knows; a later one is not.
                known: (id: string) => (assigned.has(id) ? assigned.get(id)! : children.sprintBefore(id, seq)),
                sprintOfRead: unlistedSprint,
                alive,
            });
    };
    // Moves the dropped issue, with the issues below it that were in step with it, to another band as
    // one drop (epic #373, D1, D3). A leaf moves alone.
    // Returns the block in hierarchy order and the band's order without it, or null when nothing
    // moved.
    // `roots` are the issues the drop names: one issue, or every row of a header's group (epic #159, D8).
    // `from` is the source band's full order: a header's group keeps it, and rows found only in the
    // hierarchy follow in hierarchy order (epic #159, G14).
    const moveBlock = (id: string, to: string | null, roots: string[] = [id], from: string[] = []): { block: string[]; rest: string[]; parents: Map<string, string | null> } | null => {
        const tree = buildTree(issues);
        const parents = parentMap(tree);
        const rank = (x: string): number => (from.includes(x) ? from.indexOf(x) : from.length);
        const block: string[] = [...new Set(roots.flatMap((root: string) => followersOf(tree, root, sprintShown, (x: string) => assigned.has(x))))]
            .filter((x: string) => assigned.has(x))
            .sort((a: string, b: string) => rank(a) - rank(b));
        if (moveAll(block, to, childSearch(roots)).length === 0) {
            return null;
        }
        const inBlock: Set<string> = new Set(block);
        const rest: string[] = bandIds(issues, assigned, to, bandOrder(to ?? "")).filter((x: string) => !inBlock.has(x));
        return { block, rest, parents };
    };
    // A block, a lone leaf included, lands directly under its nearest ancestor that shows in the
    // band, when there is one (D6, G13). With Alt+Shift+Up it lands after that ancestor's own rows.
    const underAnchor = (id: string, parents: Map<string, string | null>, block: string[], rest: string[], end: boolean): string[] | null => {
        const anchor: string | null = anchorOf(parents, id, (x: string) => rest.includes(x));
        if (anchor === null) {
            return null;
        }
        const under = (x: string): boolean => anchorOf(parents, x, (y: string) => y === anchor) === anchor;
        return placeBlock(rest, block, anchor, under, end);
    };
    // A dropped block lands at the top of its new band (D8), or under its anchor (epic #143, D6).
    // True when an issue moved.
    const moveTo = (id: string, to: string | null, roots?: string[], from?: string[], end = false): boolean => {
        const moved = moveBlock(id, to, roots, from);
        if (moved === null) {
            return false;
        }
        const { block, rest, parents } = moved;
        setBandOrder(to ?? "", underAnchor(id, parents, block, rest, end) ?? placeBlock(rest, block, null, () => false, false));
        return true;
    };
    // Even an unchanged gap can pull loaded descendants into their parent's band (G23).
    const reorder = (id: string, band: string | null, header: boolean, placed: GapPlacement): boolean => {
        if (placed.kind === "refused") return false;
        const key = band ?? "";
        let order = placed.kind === "order" ? placed.order : null;
        // An ended sprint accepts only its existing rows (435:AC5).
        const ended = sync?.ok && sync.sprints.some((sprint) => sprint.id === band && sprint.end < localToday());
        if (!header && !ended) {
            const tree = buildTree(issues);
            const pulled = moveAll(subtreeOf(tree, id).filter((x) => assigned.has(x) && assigned.get(x) !== band), band);
            if (pulled.length > 0) {
                const parents = parentMap(tree);
                order ??= bandIds(issues, assigned, band, bandOrder(key));
                for (const child of pulled) {
                    order = underAnchor(child, parents, [child], order, true) ?? placeBlock(order, [child], null, () => false, true);
                }
            }
        }
        if (!order) return false;
        setBandOrder(key, order);
        return true;
    };
    return { moveTo, reorder };
}
