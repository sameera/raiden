// A small GitHub and backend for the Active Sprint tests: one repository, its sprints, Raiden's
// saved assignments and at most one linked project. It answers both the Active Sprint reads and
// Grooming's own reads from the same world, so the two can be compared.
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "../gateway.ts";

export interface FakeIssue {
    number: number;
    state?: "OPEN" | "CLOSED";
    repo?: string;
    // The sprint number of the issue's iteration on the linked project.
    iteration?: number | null;
    // Whether the linked project holds an item for the issue, and whether that item is archived.
    inProject?: boolean;
    archived?: boolean;
    // The issue is in more projects than one answer holds, so GitHub reports a next page of its items.
    moreProjects?: boolean;
    // GitHub reports the issue but will not show it.
    hidden?: boolean;
    // The entry is a hidden pull request that GitHub still types as one. Any other hidden item is REDACTED.
    hiddenPull?: boolean;
    // GitHub refuses the item's sprint value: a null value and an error at it in the items reads.
    valueRefused?: "FORBIDDEN" | "NOT_FOUND";
    title?: string;
    // The number of the issue above it, which need not be in the sprint.
    parent?: number;
    issueType?: string;
    labels?: string[];
    // The pull requests that will close the issue. Open unless a state says otherwise.
    pulls?: { draft: boolean; state?: "OPEN" | "MERGED" | "CLOSED" }[];
}

export interface FakeSprint {
    number: number;
    start: string;
    end: string;
    // From the linked project, or made in Raiden.
    origin?: "github" | "raiden";
    name?: string;
}

export interface FakeEntry {
    login: string;
    words?: string;
    blocked?: boolean;
    noChange?: boolean;
    savedAt?: string;
}

export interface FakeUpdates {
    day: string;
    entries: FakeEntry[];
    lastChange?: { day: string; entries: FakeEntry[] };
}

export interface FakeWorld {
    sprints: FakeSprint[];
    issues: FakeIssue[];
    orders?: { band: string; issues: string[] }[];
    // Saved assignments: issue number to sprint number, or null for the no-sprint mark.
    assignments?: [number, number | null][];
    // The linked project supplies sprints and lists the backlog.
    linked?: boolean;
    // A backlog project with no sprint source.
    backlogOnly?: boolean;
    onRaiden?: boolean;
    fieldName?: string;
    // The open-issues filter leaves hidden items out, as seen on real GitHub (projectbacklog.ts).
    openLeavesHidden?: boolean;
    // The backend's saved updates, by issue number, as the updates read answers them.
    updates?: Record<number, FakeUpdates>;
    // The public repositories, as "owner/name", where the person is not a member.
    notMemberOf?: string[];
    // Items or nodes per answer.
    pageSize?: number;
    // Fails a request: the answer it returns replaces the fake's.
    fail?: (request: GitHubRequest, operation: string) => GitHubResult | Promise<GitHubResult> | undefined;
}

export interface FakeSprintGitHub extends GitHubGateway {
    requests: GitHubRequest[];
    operations: string[];
    world: FakeWorld;
}

export const REPO: string = "acme/widgets";
export const PROJECT: string = "PVT_1";
export const FIELD: string = "F_1";

export const sprintId = (s: FakeSprint): string => (s.origin === "raiden" ? `R_${s.number}` : `${FIELD}#it${s.number}`);
export const sprintName = (s: FakeSprint): string => s.name ?? `Sprint ${s.number}`;
export const issueId = (number: number): string => `I_${number}`;

// "access" is the updates read that names no issue: it asks only whether the person may read updates.
function backendOperation(request: GitHubRequest): string {
    if (request.path === "/updates/read" && (request.body as { issues: string[] }).issues.length === 0) {
        return "access";
    }
    return request.path === "/grooming/sync" ? "sync" : request.path;
}

export function fakeSprintGitHub(world: FakeWorld): FakeSprintGitHub {
    const requests: GitHubRequest[] = [];
    const operations: string[] = [];
    const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
    const size = (): number => world.pageSize ?? 100;
    const find = (id: string): FakeIssue | undefined => world.issues.find((i) => issueId(i.number) === id);
    const node = (i: FakeIssue): Record<string, unknown> => ({
        id: issueId(i.number), number: i.number, title: i.title ?? `Issue ${i.number}`, state: i.state ?? "OPEN",
        issueType: i.issueType ? { name: i.issueType } : null,
        labels: { nodes: (i.labels ?? []).map((name) => ({ name })) },
        repository: { nameWithOwner: i.repo ?? REPO },
        parent: i.parent === undefined ? null : { id: issueId(i.parent) },
    });
    const value = (i: FakeIssue): unknown => (i.iteration ? { iterationId: `it${i.iteration}`, field: { id: FIELD } } : null);
    const hasItem = (i: FakeIssue): boolean => i.inProject ?? true;
    const projectItems = (i: FakeIssue): unknown => ({
        pageInfo: { hasNextPage: i.moreProjects ?? false },
        nodes: hasItem(i) ? [{ project: { id: PROJECT }, isArchived: i.archived ?? false, fieldValueByName: value(i), fieldValues: { pageInfo: { hasNextPage: false }, nodes: value(i) ? [value(i)] : [] } }] : [],
    });
    const page = <T>(all: T[], cursor: unknown): { slice: T[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } => {
        const at: number = typeof cursor === "string" ? Number(cursor) : 0;
        const end: number = at + size();
        return { slice: all.slice(at, end), pageInfo: { hasNextPage: end < all.length, endCursor: end < all.length ? String(end) : null } };
    };
    // GitHub's item filter: `is:open`, and `<field>:"<sprint name>"`.
    const passes = (i: FakeIssue, filter: string): boolean => {
        if (filter.includes("is:open") && ((i.state ?? "OPEN") !== "OPEN" || (i.hidden && world.openLeavesHidden))) {
            return false;
        }
        const named: RegExpMatchArray | null = filter.match(/:"([^"]*)"/);
        if (!named) {
            return true;
        }
        const sprint: FakeSprint | undefined = world.sprints.find((s) => s.origin !== "raiden" && s.number === i.iteration);
        return sprint !== undefined && sprintName(sprint) === named[1];
    };
    const items = (query: string, variables: Record<string, unknown>, archived: boolean): GitHubResult => {
        // The value the query asks for, if it asks for one.
        const asked: "fieldValueByName" | "fieldValues" | null = query.includes("fieldValueByName(") ? "fieldValueByName" : query.includes("fieldValues(") ? "fieldValues" : null;
        const filter: string = typeof variables.filter === "string" ? variables.filter : "";
        const all: FakeIssue[] = world.issues.filter((i) => hasItem(i) && (archived || !i.archived) && passes(i, filter));
        const { slice, pageInfo } = page(all, variables.cursor);
        const errors: unknown[] = slice.flatMap((i, at) => [
            ...(i.hidden ? [{ type: "NOT_FOUND", path: ["node", "items", "nodes", at, "content"] }] : []),
            ...(i.valueRefused && asked ? [{ type: i.valueRefused, path: ["node", "items", "nodes", at, asked] }] : []),
        ]);
        const nodes: unknown[] = slice.map((i) => ({
            ...(query.includes("nodes { id type") ? { id: `PVTI_${i.number}` } : {}),
            type: i.hidden ? (i.hiddenPull ? "PULL_REQUEST" : "REDACTED") : "ISSUE",
            isArchived: i.archived ?? false,
            content: i.hidden ? null : { __typename: "Issue", ...node(i) },
            fieldValueByName: value(i),
            fieldValues: { pageInfo: { hasNextPage: false }, nodes: value(i) ? [value(i)] : [] },
            ...(i.valueRefused && asked ? { [asked]: null } : {}),
        }));
        return ok({ data: { node: { items: { pageInfo, nodes } } }, ...(errors.length ? { errors } : {}) });
    };
    const answer = (request: GitHubRequest, operation: string): GitHubResult => {
        const body = (request.body ?? {}) as { query?: string; variables?: Record<string, unknown> };
        const variables: Record<string, unknown> = body.variables ?? {};
        if (operation === "sync") {
            const linked: boolean = world.linked === true;
            return ok({
                source: linked ? { project: PROJECT, field: FIELD, fieldName: world.fieldName ?? "Sprint" } : null,
                backlogProject: linked || world.backlogOnly ? PROJECT : null,
                onRaiden: world.onRaiden === true,
                sprints: world.sprints.map((s) => ({
                    id: sprintId(s), name: sprintName(s), start: s.start, end: s.end, origin: s.origin ?? "github",
                    ...(s.origin === "raiden" ? {} : { field: FIELD, iteration: `it${s.number}` }),
                })),
                milestones: [],
                orders: world.orders,
                assignments: (world.assignments ?? []).map(([issue, sprint]) => ({
                    issue: issueId(issue),
                    sprint: sprint === null ? null : sprintId(world.sprints.find((s) => s.number === sprint)!),
                })),
            });
        }
        if (operation === "access" || operation === "/updates/read" || operation === "/updates/history") {
            const { owner, name } = request.body as { owner: string; name: string };
            if (world.notMemberOf?.includes(`${owner}/${name}`)) {
                return { ok: false, kind: "permission", reason: "not-a-member" };
            }
        }
        if (operation === "/updates/history") {
            return ok({ updates: [] });
        }
        if (operation === "access" || operation === "/updates/read") {
            const asked: string[] = (request.body as { issues: string[] }).issues;
            const full = (entries: FakeEntry[]): unknown[] => entries.map((e) => ({ words: "", blocked: false, noChange: false, ...e }));
            return ok({
                issues: asked.flatMap((id) => {
                    const found: FakeUpdates | undefined = world.updates?.[Number(id.slice(2))];
                    return found
                        ? [{ issue: id, day: found.day, entries: full(found.entries), ...(found.lastChange ? { lastChange: { day: found.lastChange.day, entries: full(found.lastChange.entries) } } : {}) }]
                        : [];
                }),
            });
        }
        if (operation === "/grooming/choice") {
            return ok({ onRaiden: world.onRaiden === true });
        }
        if (operation === "ActiveSprintPulls") {
            const nodes: unknown[] = (variables.ids as string[]).map((id) => ({
                id,
                closedByPullRequestsReferences: {
                    pageInfo: { hasNextPage: false },
                    nodes: (find(id)?.pulls ?? []).map((p) => ({ state: p.state ?? "OPEN", isDraft: p.draft })),
                },
            }));
            return ok({ data: { nodes } });
        }
        if (operation === "ActiveSprintItems") {
            return items(body.query!, variables, body.query!.includes("ARCHIVED, NOT_ARCHIVED"));
        }
        if (operation === "ProjectBacklog") {
            return items(body.query!, variables, false);
        }
        if (operation === "ActiveSprintAssigned" || operation === "SprintValues" || operation === "Ancestors") {
            const ids: string[] = variables.ids as string[];
            const errors: unknown[] = [];
            const nodes: unknown[] = ids.map((id, at) => {
                const i: FakeIssue | undefined = find(id);
                if (!i || i.hidden) {
                    errors.push({ type: "NOT_FOUND", path: ["nodes", at] });
                    return null;
                }
                return { ...node(i), projectItems: projectItems(i) };
            });
            return ok({ data: { nodes }, ...(errors.length ? { errors } : {}) });
        }
        if (operation === "Backlog") {
            const all: FakeIssue[] = world.issues.filter((i) => !i.hidden && (i.repo ?? REPO) === REPO && (i.state ?? "OPEN") === "OPEN");
            const { slice, pageInfo } = page(all, variables.cursor);
            return ok({ data: { repository: { id: "R" }, search: { issueCount: all.length, pageInfo, nodes: slice.map(node) } } });
        }
        // The issue sheet's REST reads and anything else.
        const rest: RegExpMatchArray | null = request.path.match(/^\/repos\/([^/]+\/[^/]+)\/issues\/(\d+)(\/sub_issues)?$/);
        if (rest) {
            const i: FakeIssue | undefined = world.issues.find((x) => x.number === Number(rest[2]));
            return ok(rest[3] ? [] : { node_id: issueId(Number(rest[2])), title: i?.title ?? `Issue ${rest[2]}`, state: (i?.state ?? "OPEN").toLowerCase(), body_html: "" });
        }
        return { ok: false, kind: "other" };
    };
    return {
        requests,
        operations,
        world,
        async request(request: GitHubRequest): Promise<GitHubResult> {
            const query: string = (request.body as { query?: string } | undefined)?.query ?? "";
            const operation: string = request.to === "backend" ? backendOperation(request) : (query.match(/query (\w+)/)?.[1] ?? "rest");
            requests.push(request);
            operations.push(operation);
            return (await world.fail?.(request, operation)) ?? answer(request, operation);
        },
    };
}
