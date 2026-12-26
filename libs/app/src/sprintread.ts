// The Active Sprint page's read (epic #363, stories #384 and #385, D2, D3): every open and closed issue in the
// current sprint. A sprint from the linked project is read from the project's items. Any other
// sprint is read from Raiden's saved assignments, by issue identity. Both apply Grooming's
// placement rule, then reads the issues above each one, and the answer counts only when every
// request succeeded. No issue is read until Raiden has said that the person may read the repository's
// updates (epic #393, D3).
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { syncGrooming, type Sprint, type SyncLoad, type SyncSource } from "./groomingsync.ts";
import { graphql, isRecord, LoadFailed, QUERY_SELECTION, readAncestors, readIssue, type IterationValue, type LiveIssue } from "./backlogload.ts";
import { itemDenied, projectMissing } from "./projectbacklog.ts";
import { ITERATION, iterationOf, projectItemsSelection, readValues } from "./sprintvalues.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import { currentSprint, sprintFilter } from "./progress.ts";
import type { LoadCause } from "./livebacklog.tsx";
import { askAccess } from "./updatesread.ts";

const PAGE: number = 100;

export type SyncAnswer = Extract<SyncLoad, { ok: true }>;

// `sprint` is null when no sprint includes today; `next` then names the one that starts next.
// `unreadable` counts the sprint's issues GitHub reported but would not show. `above` holds the
// issues outside the sprint that sit above its issues. `today` is the lead's date of this load.
// "not-a-member" is a public repository whose updates the person may not read.
export type ActiveLoad =
    | { ok: true; sync: SyncAnswer; sprint: Sprint | null; next: Sprint | null; issues: LiveIssue[]; above: LiveIssue[]; unreadable: number; today: string }
    | { ok: false; cause: LoadCause }
    | { ok: false; cause: "not-a-member" };

interface SprintRead {
    // Every issue the read found that the backlog would list, with its iteration values.
    candidates: LiveIssue[];
    unreadable: number;
}

export function nextSprint(sprints: Sprint[], today: string): Sprint | null {
    const later: Sprint[] = sprints.filter((s) => s.start > today).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
    return later[0] ?? null;
}

// The candidates Grooming's rule places in the sprint, each once, in sprint order.
function inSprint(candidates: LiveIssue[], sprint: Sprint, sync: SyncAnswer): LiveIssue[] {
    const byId: Map<string, LiveIssue> = new Map(candidates.map((i) => [i.id, i]));
    const issues: LiveIssue[] = [...byId.values()];
    const bands: Map<string, string | null> = shownBands(assignBands(issues, sync.sprints, sync.source), sync.sprints, sync.assignments, sync.source !== null);
    const members = issues.filter((i) => bands.get(i.id) === sprint.id);
    // Project reads already follow GitHub item order. Assignment reads carry no rank.
    if (!sync.source || !sprint.synced) {
        members.sort((a, b) => a.number - b.number || a.repo.localeCompare(b.repo));
    }
    const order = sync.orders.get(sprint.id);
    if (!order) {
        return members;
    }
    // Stable sort keeps the fallback order for issues Raiden hasn't ranked.
    const rank = new Map(order.map((id, index) => [id, index]));
    return members.sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}

// With no backlog project, Grooming lists the repository's own issues only.
function ofRepo(issue: LiveIssue, repo: Repo): boolean {
    return issue.repo.toLowerCase() === `${repo.owner}/${repo.name}`.toLowerCase();
}

// The project's items, open and closed, archived ones included. An archived item counts only when
// its issue is closed, as Grooming never lists an archived open issue.
function itemsQuery(byName: boolean): string {
    const value: string = byName ? `fieldValueByName(name: $field) { ${ITERATION} }` : `fieldValues(first: 50) { pageInfo { hasNextPage } nodes { ${ITERATION} } }`;
    return `query ActiveSprintItems($project: ID!, $cursor: String, $filter: String${byName ? ", $field: String!" : ""}) {
  node(id: $project) {
    ... on ProjectV2 {
      items(first: ${PAGE}, after: $cursor, query: $filter, archivedStates: [ARCHIVED, NOT_ARCHIVED]) {
        pageInfo { hasNextPage endCursor }
        nodes { type isArchived content { __typename ... on Issue { ${QUERY_SELECTION} } } ${value} }
      }
    }
  }
}`;
}

function itemValues(item: Record<string, unknown>, source: SyncSource, byName: boolean): IterationValue[] {
    let raw: unknown[] = [item.fieldValueByName];
    if (!byName) {
        const values: unknown = item.fieldValues;
        // A value GitHub would not show is null, like the item's content.
        if (values === null) {
            return [];
        }
        if (!isRecord(values) || !isRecord(values.pageInfo) || values.pageInfo.hasNextPage !== false || !Array.isArray(values.nodes)) {
            throw new LoadFailed("other");
        }
        raw = values.nodes;
    }
    return raw.map((v) => iterationOf(v, source, source.project)).filter((v): v is IterationValue => v !== null);
}

const valueDenied = (error: Record<string, unknown>): boolean => {
    const path: unknown = error.path;
    return Array.isArray(path) && itemDenied({ ...error, path: path.map((p) => (p === "fieldValues" ? "fieldValueByName" : p)) });
};

async function readProjectSprint(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, source: SyncSource, sprint: Sprint): Promise<SprintRead> {
    const byName: boolean = source.fieldName !== undefined && source.fieldName !== "";
    const filter: string | null = sprintFilter(source, sprint);
    const query: string = itemsQuery(byName);
    const candidates: LiveIssue[] = [];
    let unreadable: number = 0;
    let cursor: string | null = null;
    const seen: Set<string> = new Set();
    for (;;) {
        const variables: Record<string, unknown> = { project: source.project, cursor, filter, ...(byName ? { field: source.fieldName } : {}) };
        const { data, errors } = await graphql(gateway, query, variables, (e) => valueDenied(e) || projectMissing(e));
        if (data.node === null) {
            throw new LoadFailed("cannot-read");
        }
        const list: unknown = isRecord(data.node) ? data.node.items : null;
        if (errors.some(projectMissing) || !isRecord(list) || !Array.isArray(list.nodes) || !isRecord(list.pageInfo)) {
            throw new LoadFailed("other");
        }
        const nodes: unknown[] = list.nodes;
        // An accepted item error, at the content or at a value, must point at an item whose content
        // really is null. Otherwise a readable issue would be taken to have no sprint.
        for (const error of errors) {
            const path: unknown[] = error.path as unknown[];
            const item: unknown = nodes[path[3] as number];
            if (!isRecord(item) || item.content !== null) {
                throw new LoadFailed("other");
            }
        }
        for (const item of nodes) {
            if (!isRecord(item)) {
                throw new LoadFailed("other");
            }
            const values: IterationValue[] = itemValues(item, source, byName);
            const content: unknown = item.content;
            if (content === null) {
                // Under the filter GitHub has already said the item is in the sprint. A hidden pull
                // request is no missing issue, but only that type says so: a REDACTED item counts.
                if (item.type !== "PULL_REQUEST" && (filter !== null || values.some((v) => v.field === sprint.field && v.iteration === sprint.iteration))) {
                    unreadable++;
                }
                continue;
            }
            if (!isRecord(content) || typeof content.__typename !== "string") {
                throw new LoadFailed("other");
            }
            if (content.__typename !== "Issue" || (item.isArchived === true && content.state !== "CLOSED")) {
                continue;
            }
            const read: Map<string, LiveIssue> = new Map();
            readIssue(content, true, read, new Set());
            const issue: LiveIssue = read.get(content.id as string)!;
            if (sync.backlogProject !== null || ofRepo(issue, repo)) {
                candidates.push({ ...issue, iterations: values });
            }
        }
        if (list.pageInfo.hasNextPage !== true) {
            return { candidates, unreadable };
        }
        const next: unknown = list.pageInfo.endCursor;
        if (typeof next !== "string" || seen.has(next) || nodes.length === 0) {
            throw new LoadFailed("other");
        }
        seen.add(next);
        cursor = next;
    }
}

// The assigned issues by identity. Their project items are asked for only when there is a backlog
// project, so a Raiden Project sends GitHub no project read.
function assignedQuery(items: boolean, byName: boolean): string {
    return `query ActiveSprintAssigned($ids: [ID!]!${items && byName ? ", $field: String!" : ""}) {
  nodes(ids: $ids) { ... on Issue { ${QUERY_SELECTION}${items ? ` ${projectItemsSelection(byName, true)}` : ""} } }
}`;
}

// Whether Grooming would list the issue from the backlog project: it holds an item for it, and an
// open issue's item is not archived.
function listedIn(node: Record<string, unknown>, project: string, closed: boolean): boolean {
    const items: unknown = isRecord(node.projectItems) ? node.projectItems.nodes : null;
    if (!Array.isArray(items) || !isRecord(node.projectItems) || !isRecord(node.projectItems.pageInfo) || node.projectItems.pageInfo.hasNextPage !== false) {
        throw new LoadFailed("other");
    }
    return items.some((item) => isRecord(item) && isRecord(item.project) && item.project.id === project && (closed || item.isArchived !== true));
}

async function readAssignedSprint(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, sprint: Sprint): Promise<SprintRead> {
    const ids: string[] = [...sync.assignments].filter(([, to]) => to === sprint.id).map(([id]) => id);
    const source: SyncSource | null = sync.source;
    const project: string | null = sync.backlogProject;
    const byName: boolean = source?.fieldName !== undefined && source.fieldName !== "";
    const query: string = assignedQuery(project !== null, byName);
    const batches: string[][] = [];
    for (let at = 0; at < ids.length; at += PAGE) {
        batches.push(ids.slice(at, at + PAGE));
    }
    const answers = await Promise.all(
        batches.map((batch) =>
            graphql(gateway, query, project !== null && byName ? { ids: batch, field: source!.fieldName } : { ids: batch }, (e) =>
                (e.type === "NOT_FOUND" || e.type === "FORBIDDEN") && Array.isArray(e.path) && e.path.length === 2 && e.path[0] === "nodes" && typeof e.path[1] === "number",
            ),
        ),
    );
    const candidates: LiveIssue[] = [];
    let unreadable: number = 0;
    answers.forEach(({ data, errors }, b) => {
        const nodes: unknown = data.nodes;
        const batch: string[] = batches[b]!;
        if (!Array.isArray(nodes) || nodes.length !== batch.length) {
            throw new LoadFailed("other");
        }
        const hidden: Set<number> = new Set(errors.map((e) => (e.path as unknown[])[1] as number));
        nodes.forEach((node: unknown, at: number) => {
            if (hidden.has(at)) {
                if (node !== null) {
                    throw new LoadFailed("other");
                }
                unreadable++;
                return;
            }
            // Null with no error, or anything that is not an issue, is nothing Grooming would list.
            if (!isRecord(node) || node.id === undefined) {
                return;
            }
            const read: Map<string, LiveIssue> = new Map();
            readIssue(node, true, read, new Set());
            const issue: LiveIssue = read.get(node.id as string)!;
            const listed: boolean = project !== null ? listedIn(node, project, issue.state === "CLOSED") : ofRepo(issue, repo);
            if (listed) {
                candidates.push(source !== null && project !== null ? { ...issue, iterations: readValues(node, issue.id, source, byName) } : issue);
            }
        });
    });
    return { candidates, unreadable };
}

// The issues outside the sprint that sit above its issues, level by level until each chain ends.
async function readAbove(gateway: GitHubGateway, issues: LiveIssue[]): Promise<LiveIssue[]> {
    const known: Map<string, LiveIssue> = new Map(issues.map((i) => [i.id, i]));
    const unknown: Set<string> = new Set(issues.map((i) => i.parentId).filter((id): id is string => id !== null && !known.has(id)));
    const listed: Set<string> = new Set(known.keys());
    await readAncestors(gateway, known, unknown, [], true);
    return [...known.values()].filter((i) => !listed.has(i.id));
}

// One load of the page's list: the Grooming sync and the access question at once, the current sprint's issues, then what is above them.
export async function loadActiveSprint(gateway: GitHubGateway, repo: Repo, today: string): Promise<ActiveLoad> {
    const syncing: Promise<SyncLoad> = syncGrooming(gateway, repo);
    const access = await askAccess(gateway, repo, today);
    // The refusal wins over any other failure, so it does not wait for the sync.
    if (access === "not-a-member") {
        return { ok: false, cause: access };
    }
    const answer: SyncLoad = await syncing;
    if (!answer.ok) {
        return answer;
    }
    if (access !== null) {
        return { ok: false, cause: access };
    }
    // A Raiden Project reads no GitHub project, whatever else the answer carries.
    const sync: SyncAnswer = answer.onRaiden ? { ...answer, source: null, backlogProject: null } : answer;
    const sprint: Sprint | null = currentSprint(sync.sprints, today);
    if (!sprint) {
        return { ok: true, sync, sprint: null, next: nextSprint(sync.sprints, today), issues: [], above: [], unreadable: 0, today };
    }
    let issues: LiveIssue[];
    let unreadable: number;
    try {
        const read: SprintRead =
            sync.source !== null && sprint.synced ? await readProjectSprint(gateway, repo, sync, sync.source, sprint) : await readAssignedSprint(gateway, repo, sync, sprint);
        issues = inSprint(read.candidates, sprint, sync);
        unreadable = read.unreadable;
    } catch (error) {
        if (!(error instanceof LoadFailed)) {
            return { ok: false, cause: "other" };
        }
        // The only thing the project read cannot read is the project itself.
        return { ok: false, cause: error.cause === "cannot-read" && sync.source !== null && sprint.synced ? "cannot-read-project" : error.cause };
    }
    try {
        return { ok: true, sync, sprint, next: null, issues, above: await readAbove(gateway, issues), unreadable, today };
    } catch (error) {
        return { ok: false, cause: error instanceof LoadFailed ? error.cause : "other" };
    }
}
