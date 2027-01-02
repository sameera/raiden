// The Active Sprint page's read (epic #363, stories #384 and #385, D2, D3; epic #414, stories #415 and #417, D1 to D4, D9):
// every open and closed issue in the current sprint, and every open issue whose sprint ended before
// today, with or without a current sprint. A current sprint from the linked project is read from the project's items, and any other from
// Raiden's saved assignments, by issue identity. Carried issues come from the project's open items when
// it supplies sprints, and otherwise from the same assignment read. The answers are joined by issue and
// Grooming's placement rule runs once over them. The read then reads the issues above each listed one,
// and the answer counts only when every request succeeded. No issue is read until Raiden has said that the person may read the repository's
// updates (epic #393, D3).
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { syncGrooming, type Sprint, type SyncLoad, type SyncSource } from "./groomingsync.ts";
import { graphql, isRecord, LoadFailed, QUERY_SELECTION, readAncestors, readIssue, type IterationValue, type LiveIssue } from "./backlogload.ts";
import { itemDenied, PROJECT_FILTER, projectMissing } from "./projectbacklog.ts";
import { ITERATION, iterationOf, projectItemsSelection, readValues } from "./sprintvalues.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import { currentSprint, sprintFilter } from "./progress.ts";
import type { LoadCause } from "./livebacklog.tsx";
import { askAccess } from "./updatesread.ts";
import { bySprintDate } from "./timelinelogic.ts";

const PAGE: number = 100;

export type SyncAnswer = Extract<SyncLoad, { ok: true }>;

// `sprint` is null when no sprint includes today; `next` then names the one that starts next.
// `issues` holds the current sprint's issues, then the carried ones, latest ended sprint first; `placed`
// names each one's sprint. `unreadable` counts the current sprint's issues GitHub reported but would not
// show, and `unreadableEnded` those of ended sprints, which may be closed. `above` holds the unlisted
// issues that sit above the listed ones. `today` is the lead's date of this load.
// "not-a-member" is a public repository whose updates the person may not read.
export type ActiveLoad =
    | { ok: true; sync: SyncAnswer; sprint: Sprint | null; next: Sprint | null; issues: LiveIssue[]; placed: Map<string, Sprint>; above: LiveIssue[]; unreadable: number; unreadableEnded: number; today: string }
    | { ok: false; cause: LoadCause }
    | { ok: false; cause: "not-a-member" };

// Which note a hidden issue counts in: the current sprint's, or the ended sprints'.
type HiddenIn = "current" | "ended";

interface SprintRead {
    // Every issue the read found that the backlog would list, with its iteration values.
    candidates: LiveIssue[];
    // The hidden issues, by the project item's ID or, in an assignment read, the issue's.
    hidden: Map<string, HiddenIn>;
}

export function nextSprint(sprints: Sprint[], today: string): Sprint | null {
    const later: Sprint[] = sprints.filter((s) => s.start > today).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
    return later[0] ?? null;
}

// Grooming's rule, run once over both reads' answers. Listed are the current sprint's issues, open and
// closed, then the open issues of each ended sprint, the latest sprint first. When both reads have an
// issue, the current-sprint read's copy is kept whole.
function listIssues(current: LiveIssue[], open: LiveIssue[], sprint: Sprint | null, ended: Sprint[], sync: SyncAnswer): { issues: LiveIssue[]; placed: Map<string, Sprint> } {
    // The keys keep the open items' order, which is the project's order for an ended project sprint.
    const byId: Map<string, LiveIssue> = new Map([...open, ...current].map((i) => [i.id, i]));
    const all: LiveIssue[] = [...byId.values()];
    const bands: Map<string, string | null> = shownBands(assignBands(all, sync.sprints, sync.source), sync.sprints, sync.assignments, sync.source !== null);
    const at: Map<string, number> = new Map(current.map((i, index) => [i.id, index]));
    const issues: LiveIssue[] = [];
    const placed: Map<string, Sprint> = new Map();
    for (const to of [...(sprint ? [sprint] : []), ...[...ended].sort(bySprintDate).reverse()]) {
        const members: LiveIssue[] = all.filter((i) => bands.get(i.id) === to.id && (to.id === sprint?.id || i.state === "OPEN"));
        // Project reads already follow GitHub item order. Assignment reads carry no rank.
        if (!sync.source || !to.synced) {
            members.sort((a, b) => a.number - b.number || a.repo.localeCompare(b.repo));
        } else if (to.id === sprint?.id) {
            members.sort((a, b) => (at.get(a.id) ?? current.length) - (at.get(b.id) ?? current.length));
        }
        // Stable sort keeps the fallback order for issues Raiden hasn't ranked.
        const rank: Map<string, number> = new Map((sync.orders.get(to.id) ?? []).map((id, index) => [id, index]));
        members.sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size));
        for (const issue of members) {
            issues.push(issue);
            placed.set(issue.id, to);
        }
    }
    return { issues, placed };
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
        nodes { id type isArchived content { __typename ... on Issue { ${QUERY_SELECTION} } } ${value} }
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

const inIteration = (values: IterationValue[], sprint: Sprint): boolean => values.some((v) => v.field === sprint.field && v.iteration === sprint.iteration);

// The project's items under one filter. `hiddenIn` says which note a hidden item counts in, if any,
// going by the iteration values GitHub still shows.
async function readProjectItems(
    gateway: GitHubGateway,
    repo: Repo,
    sync: SyncAnswer,
    source: SyncSource,
    filter: string | null,
    hiddenIn: (values: IterationValue[]) => HiddenIn | null,
): Promise<SprintRead> {
    const byName: boolean = source.fieldName !== undefined && source.fieldName !== "";
    const query: string = itemsQuery(byName);
    const candidates: LiveIssue[] = [];
    const hidden: Map<string, HiddenIn> = new Map();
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
                // A hidden pull request is no missing issue, but only that type says so: a REDACTED
                // item counts.
                const to: HiddenIn | null = item.type === "PULL_REQUEST" ? null : hiddenIn(values);
                if (to !== null) {
                    if (typeof item.id !== "string") {
                        throw new LoadFailed("other");
                    }
                    hidden.set(item.id, to);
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
            return { candidates, hidden };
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
// project, so a Raiden Project sends GitHub no project read. Their sprint values are asked for only
// when that project supplies sprints: 50 values of 50 items of each issue cost much of GitHub's limit.
function assignedQuery(items: boolean, values: boolean, byName: boolean): string {
    const selection: string = values ? projectItemsSelection(byName, true) : "projectItems(first: 50) { pageInfo { hasNextPage } nodes { isArchived project { id } } }";
    return `query ActiveSprintAssigned($ids: [ID!]!${items && byName ? ", $field: String!" : ""}) {
  nodes(ids: $ids) { ... on Issue { ${QUERY_SELECTION}${items ? ` ${selection}` : ""} } }
}`;
}

// Whether Grooming would list the issue from the backlog project: it holds an item for it, and an
// open issue's item is not archived. A project holds an issue once, so the items GitHub left out
// matter only when the project is not among the ones it gave.
function listedIn(node: Record<string, unknown>, project: string, closed: boolean): boolean {
    const items: unknown = isRecord(node.projectItems) ? node.projectItems.nodes : null;
    if (!Array.isArray(items) || !isRecord(node.projectItems) || !isRecord(node.projectItems.pageInfo)) {
        throw new LoadFailed("other");
    }
    const item: unknown = items.find((i) => isRecord(i) && isRecord(i.project) && i.project.id === project);
    if (!isRecord(item)) {
        if (node.projectItems.pageInfo.hasNextPage !== false) {
            throw new LoadFailed("other");
        }
        return false;
    }
    return closed || item.isArchived !== true;
}

// The issues Raiden has saved for any of the sprints. A hidden one counts for the sprint it is saved for.
async function readAssigned(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, sprints: Set<string>, current: string | null): Promise<SprintRead> {
    const ids: string[] = [...sync.assignments].filter(([, to]) => to !== null && sprints.has(to)).map(([id]) => id);
    const source: SyncSource | null = sync.source;
    const project: string | null = sync.backlogProject;
    const byName: boolean = source?.fieldName !== undefined && source.fieldName !== "";
    const query: string = assignedQuery(project !== null, source !== null, byName);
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
    const hiddenIssues: Map<string, HiddenIn> = new Map();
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
                hiddenIssues.set(batch[at]!, sync.assignments.get(batch[at]!) === current ? "current" : "ended");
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
    return { candidates, hidden: hiddenIssues };
}

const inEnded = (values: IterationValue[], ended: Sprint[]): boolean => ended.some((s) => s.synced && inIteration(values, s));

// The current sprint's read: the project's items for a project sprint, and otherwise the saved
// assignments, which without a linked project also bring the ended sprints' issues. With no current
// sprint, only those are left to read here.
async function readCurrent(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, sprint: Sprint | null, ended: Sprint[]): Promise<SprintRead> {
    const source: SyncSource | null = sync.source;
    if (source === null || !sprint?.synced) {
        const sprints: Sprint[] = [...(sprint ? [sprint] : []), ...(source === null ? ended : [])];
        return readAssigned(gateway, repo, sync, new Set(sprints.map((s) => s.id)), sprint?.id ?? null);
    }
    // The filter matches by name, which another sprint can share, so an iteration GitHub still shows
    // decides. With none shown, the filter's word stands. Without a filter the read holds every item. So
    // it can report hidden issues of ended sprints too, and the open items may leave those out.
    const filter: string | null = sprintFilter(source, sprint);
    return readProjectItems(gateway, repo, sync, source, filter, (values) => {
        if ((filter !== null && values.length === 0) || inIteration(values, sprint)) {
            return "current";
        }
        return inEnded(values, ended) ? "ended" : null;
    });
}

// With a linked project, the carried issues are among its open items, those of Raiden's ended sprints
// included. A hidden one counts only when it names an ended sprint: the read holds every open item.
async function readOpen(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, ended: Sprint[]): Promise<SprintRead> {
    if (sync.source === null || ended.length === 0) {
        return { candidates: [], hidden: new Map() };
    }
    return readProjectItems(gateway, repo, sync, sync.source, PROJECT_FILTER, (values) => (inEnded(values, ended) ? "ended" : null));
}

// Why a read failed. `project` says that it was a read of the project's items.
function causeOfRead(error: unknown, project: boolean): LoadCause {
    if (!(error instanceof LoadFailed)) {
        return "other";
    }
    // The only thing a project read cannot read is the project itself.
    return error.cause === "cannot-read" && project ? "cannot-read-project" : error.cause;
}

// The unlisted issues that sit above the listed ones, level by level until each chain ends.
async function readAbove(gateway: GitHubGateway, issues: LiveIssue[]): Promise<LiveIssue[]> {
    const known: Map<string, LiveIssue> = new Map(issues.map((i) => [i.id, i]));
    const unknown: Set<string> = new Set(issues.map((i) => i.parentId).filter((id): id is string => id !== null && !known.has(id)));
    const listed: Set<string> = new Set(known.keys());
    await readAncestors(gateway, known, unknown, [], true);
    return [...known.values()].filter((i) => !listed.has(i.id));
}

// One load of the page's list: the Grooming sync and the access question at once, the current and carried issues, then what is above them.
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
    return listActiveSprint(gateway, repo, answer, today);
}

// The list from a sync the caller already has, for a person the access question has already answered
// yes. All Projects starts here for each project's section (epic #458, D1).
export async function listActiveSprint(gateway: GitHubGateway, repo: Repo, answer: SyncAnswer, today: string): Promise<ActiveLoad> {
    // A Raiden Project reads no GitHub project, whatever else the answer carries.
    const sync: SyncAnswer = answer.onRaiden ? { ...answer, source: null, backlogProject: null } : answer;
    const sprint: Sprint | null = currentSprint(sync.sprints, today);
    const ended: Sprint[] = sync.sprints.filter((s) => s.end < today);
    // Both reads are awaited, so the current sprint's cause wins whichever fails first.
    const [now, open] = await Promise.allSettled([readCurrent(gateway, repo, sync, sprint, ended), readOpen(gateway, repo, sync, ended)]);
    if (now.status === "rejected") {
        return { ok: false, cause: causeOfRead(now.reason, sync.source !== null && sprint?.synced === true) };
    }
    if (open.status === "rejected") {
        return { ok: false, cause: causeOfRead(open.reason, true) };
    }
    try {
        const { issues, placed } = listIssues(now.value.candidates, open.value.candidates, sprint, ended, sync);
        // An item both reads report counts once, by the current-sprint read, as a listed issue does.
        const hidden: HiddenIn[] = [...new Map([...open.value.hidden, ...now.value.hidden]).values()];
        const unreadable: number = hidden.filter((to) => to === "current").length;
        return { ok: true, sync, sprint, next: sprint ? null : nextSprint(sync.sprints, today), issues, placed, above: await readAbove(gateway, issues), unreadable, unreadableEnded: hidden.length - unreadable, today };
    } catch (error) {
        return { ok: false, cause: error instanceof LoadFailed ? error.cause : "other" };
    }
}
