// The project read (epic #206, D3, D4): the backlog as the open issues of one GitHub project. It
// reads the project's items, page by page, as the signed-in lead, and keeps the items whose
// content is an open issue. It counts only when every page succeeded.
import type { GitHubGateway } from "./gateway.ts";
import type { SyncSource } from "./groomingsync.ts";
import { ITERATION, iterationOf } from "./sprintvalues.ts";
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
    type IterationValue,
    type LiveIssue,
} from "./backlogload.ts";
import { logTiming, span } from "./timing.ts";

const PAGE: number = 100;

// GitHub's own item filter, as in the project's views. It only narrows the read: every item is
// still checked below, so a wrong filter can drop items but never add one. Checked on real GitHub
// on 2026-12-06 on a project of 1,172 items: it returned 485 items, the 484 open issues and one
// draft, and no item with null content, though the read without the filter counted 4 items whose
// issue the lead cannot read. So with the filter GitHub leaves those items out, and the unreadable
// count below is 0 in practice. It still counts any such item GitHub does return.
export const PROJECT_FILTER: string = "is:open is:issue";

// A query issue names its parent by identity only; the parents still unknown after the last page
// are read in full by the ancestor rounds, as in the repository read (G12). With a sprint source,
// each item also carries its value of the source's field, read by the field's name.
function projectItems(sprint: boolean): string {
    return `query ProjectBacklog($project: ID!, $cursor: String, $filter: String${sprint ? ", $field: String!" : ""}) {
  node(id: $project) {
    ... on ProjectV2 {
      items(first: ${PAGE}, after: $cursor, query: $filter) {
        pageInfo { hasNextPage endCursor }
        nodes { content { __typename ... on Issue { ${QUERY_SELECTION} } }${sprint ? ` fieldValueByName(name: $field) { ${ITERATION} }` : ""} }
      }
    }
  }
}`;
}
const PROJECT_ITEMS: string = projectItems(false);
const PROJECT_ITEMS_WITH_SPRINT: string = projectItems(true);

// The sync source whose sprint values the project pages read inline: a source on the project the
// backlog reads, with a field name to read by. An issue has one item per project, so the item's
// value is the only one the sprint values step would keep. Any other source is left to that step.
export function inlineSprintSource(project: string, source: SyncSource | null): SyncSource | null {
    if (source === null || source.project !== project || source.fieldName === undefined || source.fieldName === "") {
        return null;
    }
    return source;
}

// GitHub answers an item whose issue the lead cannot see with null content and an error at that
// content: FORBIDDEN when Raiden's GitHub App is not installed on the issue's repository, NOT_FOUND
// when the lead cannot see it (seen on an organization project on 2026-12-05). That error is part
// of the answer, and the item counts as unreadable. The same error at such an item's field value
// is accepted too, as the item is not read (not yet seen on real GitHub). Any other error still
// fails the read.
export function itemDenied(error: Record<string, unknown>): boolean {
    const path: unknown = error.path;
    return (
        (error.type === "FORBIDDEN" || error.type === "NOT_FOUND") &&
        Array.isArray(path) &&
        path.length === 5 &&
        path[0] === "node" &&
        path[1] === "items" &&
        path[2] === "nodes" &&
        typeof path[3] === "number" &&
        (path[4] === "content" || path[4] === "fieldValueByName")
    );
}

// The project itself is unreadable: GitHub answers a null node with NOT_FOUND at the node.
export function projectMissing(error: Record<string, unknown>): boolean {
    return error.type === "NOT_FOUND" && Array.isArray(error.path) && error.path.length === 1 && error.path[0] === "node";
}

// With a source from inlineSprintSource, every query issue comes back with its sprint values, and
// the load names that source, so the sprint values step is skipped for it.
export async function loadProjectBacklog(gateway: GitHubGateway, project: string, source: SyncSource | null = null): Promise<BacklogLoad> {
    const sprint: SyncSource | null = inlineSprintSource(project, source);
    const query: string = sprint ? PROJECT_ITEMS_WITH_SPRINT : PROJECT_ITEMS;
    const variables: Record<string, unknown> = sprint ? { project, filter: PROJECT_FILTER, field: sprint.fieldName } : { project, filter: PROJECT_FILTER };
    const sprintValues: string = sprint ? "inline" : "separate";
    // Each query issue's sprint values, by issue identity. They are kept apart from `issues`, as
    // an ancestor round may read a query issue again as a parent.
    const values: Map<string, IterationValue[]> = new Map();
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
            const { data, errors } = await graphql(gateway, query, { ...variables, cursor }, (e) => itemDenied(e) || projectMissing(e));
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
                    if (sprint) {
                        // The same identity check as the sprint values step: the source's project and field.
                        const value: IterationValue | null = iterationOf(item.fieldValueByName, sprint, project);
                        values.set(content.id as string, value ? [value] : []);
                    }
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
            filter: PROJECT_FILTER,
            sprintValues,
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
        const all: LiveIssue[] = [...issues.values()];
        if (!sprint) {
            return { ok: true, issues: all, hidden: 0, unreadable };
        }
        const valued: LiveIssue[] = all.map((i) => (values.has(i.id) ? { ...i, iterations: values.get(i.id)! } : i));
        return { ok: true, issues: valued, hidden: 0, unreadable, sprintSource: sprint };
    } catch (error) {
        const cause: BacklogCause = error instanceof LoadFailed ? error.cause : "other";
        logTiming("backlog failed", { source: "project", sprintValues, cause, totalMs: loadDone(), pageMs: pageTimes, ancestorRounds: rounds });
        return { ok: false, cause };
    }
}
