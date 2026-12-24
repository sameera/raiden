// A parent-aware drop (epic #143). The pure parts: which issues move (D1), where they land (D6),
// how many saves run at once (D3) and how a drop's failures are worded (D5).
import type { LiveIssue, TreeNode } from "./backlogload.ts";
import { MOVE_CAUSE_TEXT, type MoveCause } from "./moves.ts";

// Each issue's parent in the drawn hierarchy, loops already cut. Parents the query did not return
// are in it too.
export function parentMap(tree: TreeNode[], parent: string | null = null, into: Map<string, string | null> = new Map()): Map<string, string | null> {
    for (const node of tree) {
        into.set(node.issue.id, parent);
        parentMap(node.children, node.issue.id, into);
    }
    return into;
}

function findNode(tree: TreeNode[], id: string): TreeNode | null {
    for (const node of tree) {
        if (node.issue.id === id) {
            return node;
        }
        const found: TreeNode | null = findNode(node.children, id);
        if (found !== null) {
            return found;
        }
    }
    return null;
}

// The dropped issue, then every returned issue below it, depth first in hierarchy order: what a drop
// on the parent's own band pulls in (epic #373, G17). The walk
// goes through parents the query did not return, and the tree has no loops, so each issue shows
// once (D1, G1, G4, G5).
export function subtreeOf(tree: TreeNode[], id: string): string[] {
    const root: TreeNode | null = findNode(tree, id);
    if (root === null) {
        return [id];
    }
    const out: string[] = [id];
    const walk = (nodes: TreeNode[]): void => {
        for (const node of nodes) {
            if (node.issue.inQuery) {
                out.push(node.issue.id);
            }
            walk(node.children);
        }
    };
    walk(root.children);
    return out;
}

// The moved issue, then every listed issue below it that was in step with its nearest open parent:
// the same sprint as that parent, or none (epic #373, D1). An open issue out of step stays, and so
// does everything below it. A closed issue is passed through, and an open issue the backlog did
// not list is compared like any other but not returned. `sprintOf` answers the sprint the page
// shows before the move (D2).
export function followersOf(tree: TreeNode[], id: string, sprintOf: (issue: LiveIssue) => string | null, listed: (id: string) => boolean): string[] {
    const root: TreeNode | null = findNode(tree, id);
    if (root === null) {
        return [id];
    }
    const out: string[] = [id];
    const walk = (nodes: TreeNode[], parent: string | null): void => {
        for (const node of nodes) {
            if (node.issue.state === "CLOSED") {
                walk(node.children, parent);
                continue;
            }
            const own: string | null = sprintOf(node.issue);
            if (own !== null && own !== parent) {
                continue;
            }
            if (listed(node.issue.id)) {
                out.push(node.issue.id);
            }
            walk(node.children, own);
        }
    };
    walk(root.children, sprintOf(root.issue));
    return out;
}

// The nearest ancestor of `id` that shows as a row in the target band, or null (D6).
export function anchorOf(parents: Map<string, string | null>, id: string, isRow: (id: string) => boolean): string | null {
    const seen: Set<string> = new Set([id]);
    let at: string | null = parents.get(id) ?? null;
    while (at !== null && !seen.has(at)) {
        if (isRow(at)) {
            return at;
        }
        seen.add(at);
        at = parents.get(at) ?? null;
    }
    return null;
}

// The band's order with the block placed (D6, G12, G13). `rest` is the band's order without the
// block. Without an anchor the block goes first, or last when `end`. With one it goes directly
// under the anchor: as its first rows, or, when `end`, after the anchor's own rows (`under`).
export function placeBlock(rest: string[], block: string[], anchor: string | null, under: (id: string) => boolean, end: boolean): string[] {
    const at: number = anchor === null ? -1 : rest.indexOf(anchor);
    if (at < 0) {
        return end ? [...rest, ...block] : [...block, ...rest];
    }
    let index: number = at + 1;
    if (end) {
        for (let i = at + 1; i < rest.length; i++) {
            if (under(rest[i]!)) {
                index = i + 1;
            }
        }
    }
    return [...rest.slice(0, index), ...block, ...rest.slice(index)];
}

// Runs jobs in the order given, never more than `limit` at once (D3, G8).
export interface Limiter {
    run<T>(job: () => Promise<T>): Promise<T>;
    active(): number;
}

export function createLimiter(limit: number): Limiter {
    let running: number = 0;
    const waiting: (() => void)[] = [];
    const next = (): void => {
        while (running < limit && waiting.length > 0) {
            running++;
            waiting.shift()!();
        }
    };
    return {
        run<T>(job: () => Promise<T>): Promise<T> {
            return new Promise<T>((resolve, reject) => {
                waiting.push(() => {
                    let started: Promise<T>;
                    try {
                        started = job();
                    } catch (e) {
                        started = Promise.reject(e);
                    }
                    started.then(resolve, reject).finally(() => {
                        running--;
                        next();
                    });
                });
                next();
            });
        },
        active: () => running,
    };
}

// One failed save of a drop: the issue's number, when known, and the cause.
export interface DropFailure {
    number: number | null;
    // The issue's repository, when it is not the one open in Grooming (epic #373, D9).
    repo?: string;
    cause: MoveCause;
}

function listOf(names: string[]): string {
    return names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// The drop notice: every unsaved issue of one drop, grouped by cause in the order they failed (D5, G11).
// `incomplete` adds that the page could not find every child (epic #373, D7).
export function dropNotice(failures: DropFailure[], incomplete: boolean = false): string {
    const byCause: Map<MoveCause, string[]> = new Map();
    for (const f of failures) {
        const names: string[] = byCause.get(f.cause) ?? [];
        names.push(f.number === null ? "the issue" : `#${f.number}${f.repo === undefined ? "" : ` (${f.repo})`}`);
        byCause.set(f.cause, names);
    }
    const sentences: string[] = [...byCause].map(([cause, names]) =>
        names.length === 1 ? `The move of ${names[0]} was not saved. ${MOVE_CAUSE_TEXT[cause]}` : `The moves of ${listOf(names)} were not saved. ${MOVE_CAUSE_TEXT[cause]}`,
    );
    return [...sentences, ...(incomplete ? ["Other children may have been left behind."] : [])].join(" ");
}
