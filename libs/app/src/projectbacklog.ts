// The project read (epic #206, D3, D4): the backlog as the open issues of one GitHub project. It
// reads every item of the project, page by page, as the signed-in lead, and keeps the items whose
// content is an open issue. It counts only when every page succeeded.
import type { GitHubGateway } from "./gateway.ts";
import {
    graphql,
    isRecord,
    LoadFailed,
    QUERY_SELECTION,
    readAncestors,
    readIssue,
    type AncestorRound,
    type BacklogCause,
    type BacklogLoad,
    type LiveIssue,
} from "./backlogload.ts";
import { logTiming, span } from "./timing.ts";

const PAGE: number = 100;

// A query issue names its parent by identity only; the parents still unknown after the last page
// are read in full by the ancestor rounds, as in the repository read (G12).
const PROJECT_ITEMS: string = `query ProjectBacklog($project: ID!, $cursor: String) {
  node(id: $project) {
    ... on ProjectV2 {
      items(first: ${PAGE}, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { content { __typename ... on Issue { ${QUERY_SELECTION} } } }
      }
    }
  }
}`;

// GitHub answers an item whose issue the lead cannot see with null content and an error at that
// content: FORBIDDEN when Raiden's GitHub App is not installed on the issue's repository, NOT_FOUND
// when the lead cannot see it (seen on an organization project on 2026-12-05). That error is part
// of the answer, and the item counts as unreadable. Any other error still fails the read.
function itemDenied(error: Record<string, unknown>): boolean {
    const path: unknown = error.path;
    return (
        (error.type === "FORBIDDEN" || error.type === "NOT_FOUND") &&
        Array.isArray(path) &&
        path.length === 5 &&
        path[0] === "node" &&
        path[1] === "items" &&
        path[2] === "nodes" &&
        typeof path[3] === "number" &&
        path[4] === "content"
    );
}

// The project itself is unreadable: GitHub answers a null node with NOT_FOUND at the node.
function projectMissing(error: Record<string, unknown>): boolean {
    return error.type === "NOT_FOUND" && Array.isArray(error.path) && error.path.length === 1 && error.path[0] === "node";
}

export async function loadProjectBacklog(gateway: GitHubGateway, project: string): Promise<BacklogLoad> {
    const issues: Map<string, LiveIssue> = new Map();
    const unknown: Set<string> = new Set();
    const rounds: AncestorRound[] = [];
    const pageTimes: number[] = [];
    const loadDone: () => number = span("backlog");
    try {
        let cursor: string | null = null;
        let unreadable: number = 0;
        let items: number = 0;
        const seen: Set<string> = new Set();
        for (;;) {
            const pageDone: () => number = span(`backlog project page ${pageTimes.length + 1}`);
            const { data, errors } = await graphql(gateway, PROJECT_ITEMS, { project, cursor }, (e) => itemDenied(e) || projectMissing(e));
            pageTimes.push(pageDone());
            if (data.node === null) {
                // The backend named this project, so a node the lead cannot read is a failed read.
                return { ok: false, cause: "cannot-read" };
            }
            if (errors.some(projectMissing)) {
                throw new LoadFailed("other");
            }
            const list: unknown = isRecord(data.node) ? data.node.items : null;
            if (!isRecord(list) || !Array.isArray(list.nodes) || !isRecord(list.pageInfo)) {
                return { ok: false, cause: "other" };
            }
            // An accepted item error must point at an item whose content really is null.
            const nodes: unknown[] = list.nodes;
            if (errors.some((e) => { const item: unknown = nodes[(e.path as unknown[])[3] as number]; return !isRecord(item) || item.content !== null; })) {
                throw new LoadFailed("other");
            }
            for (const item of list.nodes as unknown[]) {
                items++;
                if (!isRecord(item)) {
                    throw new LoadFailed("other");
                }
                const content: unknown = item.content;
                if (content === null) {
                    // An item with no readable content is an issue in a repository the lead cannot see.
                    unreadable++;
                } else if (!isRecord(content) || typeof content.__typename !== "string") {
                    throw new LoadFailed("other");
                } else if (content.__typename === "Issue" && content.state === "OPEN") {
                    readIssue(content, true, issues, unknown);
                }
            }
            if (list.pageInfo.hasNextPage !== true) {
                break;
            }
            const next: unknown = list.pageInfo.endCursor;
            if (typeof next !== "string" || seen.has(next) || list.nodes.length === 0) {
                throw new LoadFailed("other");
            }
            seen.add(next);
            cursor = next;
        }
        const ancestors: () => number = span("backlog ancestors");
        const missing: number = unknown.size;
        await readAncestors(gateway, issues, unknown, rounds);
        logTiming("backlog", {
            source: "project",
            totalMs: loadDone(),
            pageMs: pageTimes,
            ancestorMs: ancestors(),
            missingParents: missing,
            ancestorRounds: rounds,
            items,
            queryIssues: [...issues.values()].filter((i) => i.inQuery).length,
            unreadable,
            allIssues: issues.size,
        });
        return { ok: true, issues: [...issues.values()], hidden: 0, unreadable };
    } catch (error) {
        const cause: BacklogCause = error instanceof LoadFailed ? error.cause : "other";
        logTiming("backlog failed", { source: "project", cause, totalMs: loadDone(), pageMs: pageTimes, ancestorRounds: rounds });
        return { ok: false, cause };
    }
}
