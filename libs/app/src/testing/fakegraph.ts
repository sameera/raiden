// A fake GitHub GraphQL endpoint for backlog tests. It answers the backlog's search, its
// batched ancestor reads and the sprint values read from a list of issues, the way GitHub shapes
// them: each issue comes with its ancestor chain to the depth the query text asks for, and the
// next ancestor as an identity only.
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "../gateway.ts";

export interface FakeIssue {
    n: number;
    title?: string;
    issueType?: string;
    labels?: string[];
    // The parent: a number in the same repository, or "owner/name#n" for another repository.
    parent?: number | string;
    state?: "OPEN" | "CLOSED";
    // "owner/name". Defaults to the fake's current repository.
    repo?: string;
    // Whether the search returns it. Defaults to true for an open issue in the current repository.
    inQuery?: boolean;
    // The parent cannot be read: GitHub answers no parent and no error at this issue (R2).
    hiddenParent?: boolean;
    // The issue's iteration values on its project items: [project, field, iteration].
    sprints?: [string, string, string][];
    // GitHub reports that not all of the issue's project items were returned: in the sprint values
    // read, and in the progress read's field values.
    moreValues?: boolean;
    // GitHub reports that not all of one project item's field values were returned, in the sprint
    // values read that reads every value.
    moreFieldValues?: boolean;
    // GitHub counts one more sub-issue of this issue than it lists (epic #373).
    moreChildren?: boolean;
}

// One item of a project: an issue of the current repository (a number), an issue of another
// repository ("owner/name#n"), a draft item, a pull request, or an issue the lead cannot read.
export type FakeItem = number | string | { draft: true } | { pull: true } | { unreadable: true };

export interface FakeOptions {
    repo?: string;
    issues: FakeIssue[];
    // The items of each project, by project identity, for the project read (epic #206, story #208).
    projectItems?: Record<string, FakeItem[]>;
    // The total GitHub reports. Defaults to the number of query issues.
    total?: number;
    // Answers the request at this index instead of the fake, when it returns a result.
    override?: (index: number, request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // The repository is unreadable: GitHub answers NOT_FOUND on the repository field.
    cannotRead?: boolean;
    // Each project field's name, by field identity, for a read by name. Defaults to the sync
    // source's field name for its field, and to the identity itself for any other field.
    fieldNames?: Record<string, string>;
    // What Raiden's backend answers to the Grooming sync. Defaults to an empty partition.
    sync?: FakeSync | ((request: GitHubRequest) => GitHubResult | Promise<GitHubResult>);
    // What Raiden's backend answers to a goal write, when it returns a result. Otherwise the write
    // is saved in `goals`, which every later sync answer of this fake returns.
    goal?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a move write, when it returns a result. Otherwise the move
    // is saved in `assignments`, which every later sync answer of this fake returns (story #114).
    move?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a sprint write, when it returns a result. Otherwise the
    // sprint is saved in `sprints`, which every later sync answer of this fake returns (story #122).
    sprint?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a milestone create, when it returns a result. Otherwise the
    // milestone is saved and every later sync answer of this fake returns it (story #216).
    milestone?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a band order write, when it returns a result. Otherwise the
    // order is saved in `orders`, which every later sync answer returns (epic #149).
    order?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a sprint placement write, when it returns a result. Otherwise
    // the choice is saved in `placements`, which every later sync answer returns (epic #311).
    place?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to an objective change or a limit write, when it returns a
    // result. Otherwise the change is applied to `objectives` or `limit` (epic #263).
    objective?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a switch to a Raiden Project, when it returns a result.
    // Otherwise the choice is saved and every later sync answer of this fake says so (story #292).
    switch?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // Answers a sub-issue read after a move instead of the fake, when it returns a result (epic #373).
    children?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
    // What Raiden's backend answers to a choice read, when it returns a result. Otherwise it answers
    // whether the fake holds the planning choice (story #294).
    choice?: (request: GitHubRequest) => GitHubResult | undefined | Promise<GitHubResult | undefined>;
}

export interface FakeSync {
    source?: { project: string; field: string; fieldName?: string } | null;
    // The project the backend names for the backlog (epic #206, D1).
    backlogProject?: string | null;
    sprints?: Record<string, unknown>[];
    milestones?: Record<string, unknown>[];
    // Saved goals, by sprint id.
    goals?: Record<string, string>;
    // Saved sprint assignments, by issue identity; null is the no-sprint mark (story #114).
    assignments?: Record<string, string | null>;
    // Saved band orders; a null band is the no-sprint band (epic #149).
    orders?: { band: string | null; issues: string[] }[];
    // Saved sprint placements by sprint id: a milestone id, or null for "no milestone" (epic #311).
    placements?: Record<string, string | null>;
    // Saved objectives by sprint id, in rank order, and the repository's objective limit (epic #263).
    objectives?: Record<string, { id: string; text: string; owner?: unknown }[]>;
    objectiveLimit?: number;
    mayEdit?: boolean;
    // Whether a user account owns the repository, and whether it is already on a Raiden Project (story #292).
    ownerUser?: boolean;
    onRaiden?: boolean;
}

export interface FakeGitHub extends GitHubGateway {
    // Requests to GitHub's API.
    requests: GitHubRequest[];
    // The sub-issue reads after a move, kept apart like `backend` (epic #373).
    childReads: GitHubRequest[];
    // Requests to Raiden's backend, kept apart so GitHub request indexes stay as they were.
    backend: GitHubRequest[];
    // Choice reads sent to Raiden's backend, kept apart from `backend` for the same reason (story #294).
    choiceReads: GitHubRequest[];
    // The goals the fake backend holds, by sprint id.
    goals: Record<string, string>;
    // The sprint assignments the fake backend holds, by issue identity.
    assignments: Record<string, string | null>;
    // The Raiden sprints the fake backend's sprint write saved, in the sync answer's form.
    sprints: Record<string, unknown>[];
    // The milestones the fake backend's milestone create saved, in the sync answer's form.
    milestones: Record<string, unknown>[];
    // The band orders the fake backend holds, by band key ("" for no sprint).
    orders: Map<string, string[]>;
    // The sprint placements the fake backend holds, by sprint id (epic #311).
    placements: Record<string, string | null>;
    // The objectives and the limit the fake backend holds.
    objectives: Record<string, { id: string; text: string; owner?: unknown }[]>;
    limit: number;
    // Whether the fake backend holds the planning choice (story #292).
    onRaiden: boolean;
}

// How many ancestor levels the query asks for in full: one less than its `parent {` selections,
// because the last one asks for the identity only.
function inlineDepth(query: string): number {
    return Math.max(0, (query.match(/parent \{/g) ?? []).length - 1);
}

export function idOf(repo: string, n: number): string {
    return `I_${repo}#${n}`;
}

export function fakeGitHub(o: FakeOptions): FakeGitHub {
    const current: string = o.repo ?? "acme/widgets";
    const byId: Map<string, FakeIssue & { repo: string }> = new Map();
    for (const issue of o.issues) {
        const full = { ...issue, repo: issue.repo ?? current };
        byId.set(idOf(full.repo, full.n), full);
    }
    const parentId = (issue: FakeIssue & { repo: string }): string | null => {
        if (issue.parent === undefined) {
            return null;
        }
        if (typeof issue.parent === "number") {
            return idOf(issue.repo, issue.parent);
        }
        const [repo, n] = issue.parent.split("#");
        return idOf(repo!, Number(n));
    };
    const errors: unknown[] = [];
    let inline: number = 0;
    const node = (issue: FakeIssue & { repo: string }, level: number, path: (string | number)[]): Record<string, unknown> => {
        const out: Record<string, unknown> = {
            id: idOf(issue.repo, issue.n),
            number: issue.n,
            title: issue.title ?? `Issue ${issue.n}`,
            issueType: issue.issueType ? { name: issue.issueType } : null,
            labels: { nodes: (issue.labels ?? []).map((name) => ({ name })) },
            state: issue.state ?? "OPEN",
            url: `https://github.com/${issue.repo}/issues/${issue.n}`,
            repository: { nameWithOwner: issue.repo },
        };
        const pid: string | null = parentId(issue);
        if (issue.hiddenParent) {
            // What GitHub really answers for a parent the viewer cannot read: no parent and no
            // error (seen on 2026-11-26 for elastic/kibana#307949, whose parent search reports).
            out.parent = null;
        } else if (!pid || !byId.has(pid)) {
            out.parent = null;
        } else if (level < inline) {
            out.parent = node(byId.get(pid)!, level + 1, [...path, "parent"]);
        } else {
            out.parent = { id: pid };
        }
        return out;
    };
    const source = typeof o.sync === "object" ? o.sync.source : null;
    const nameOf = (field: string): string => o.fieldNames?.[field] ?? (source && source.field === field && source.fieldName ? source.fieldName : field);
    // One issue as the sprint values read asks for it: its identity and project items. Each fake
    // value is the only iteration value on its own project item.
    const sprintNode = (issue: FakeIssue & { repo: string }, name: string | null): Record<string, unknown> => ({
        id: idOf(issue.repo, issue.n),
        projectItems: {
            pageInfo: { hasNextPage: issue.moreValues === true },
            nodes: (issue.sprints ?? []).map(([project, field, iteration]) => {
                const value = { iterationId: iteration, field: { id: field } };
                return name === null
                    ? { project: { id: project }, fieldValues: { pageInfo: { hasNextPage: issue.moreFieldValues === true }, nodes: [{}, value] } }
                    : { project: { id: project }, fieldValueByName: nameOf(field) === name ? value : null };
            }),
        },
    });
    const queryIssues = (): (FakeIssue & { repo: string })[] =>
        [...byId.values()].filter((i) => i.inQuery ?? (i.repo === current && (i.state ?? "OPEN") === "OPEN"));

    const gateway: FakeGitHub = {
        requests: [],
        backend: [],
        childReads: [],
        choiceReads: [],
        goals: typeof o.sync === "object" ? { ...(o.sync.goals ?? {}) } : {},
        assignments: typeof o.sync === "object" ? { ...(o.sync.assignments ?? {}) } : {},
        sprints: [],
        milestones: [],
        objectives: typeof o.sync === "object" ? structuredClone(o.sync.objectives ?? {}) : {},
        limit: typeof o.sync === "object" ? (o.sync.objectiveLimit ?? 3) : 3,
        onRaiden: typeof o.sync === "object" ? (o.sync.onRaiden ?? false) : false,
        orders: new Map((typeof o.sync === "object" ? (o.sync.orders ?? []) : []).map((x) => [x.band ?? "", x.issues])),
        placements: typeof o.sync === "object" ? { ...(o.sync.placements ?? {}) } : {},
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (request.to === "backend") {
                // Choice reads are kept apart too: every page opening sends one (story #294).
                (request.path === "/grooming/choice" ? gateway.choiceReads : gateway.backend).push(request);
                if (request.path === "/grooming/switch") {
                    const forced = await o.switch?.(request);
                    if (forced) {
                        return forced;
                    }
                    gateway.onRaiden = true;
                    return { ok: true, status: 200, body: { onRaiden: true } };
                }
                if (request.path === "/grooming/choice") {
                    const forced = await o.choice?.(request);
                    return forced ?? { ok: true, status: 200, body: { onRaiden: gateway.onRaiden } };
                }
                if (request.path === "/grooming/goal") {
                    const forced = await o.goal?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { sprint: string; text: string; ifEmpty?: boolean };
                    if (b.ifEmpty && gateway.goals[b.sprint]) {
                        return { ok: true, status: 200, body: { sprint: b.sprint, text: gateway.goals[b.sprint] } };
                    }
                    if (b.text === "") {
                        delete gateway.goals[b.sprint];
                    } else {
                        gateway.goals[b.sprint] = b.text;
                    }
                    return { ok: true, status: 200, body: { sprint: b.sprint, text: b.text } };
                }
                if (request.path === "/grooming/objective" || request.path === "/grooming/limit") {
                    const forced = await o.objective?.(request);
                    if (forced) {
                        return forced;
                    }
                    if (request.path === "/grooming/limit") {
                        gateway.limit = (request.body as { limit: number }).limit;
                        return { ok: true, status: 200, body: { limit: gateway.limit } };
                    }
                    const b = request.body as { sprint: string; change: string; id: string; text?: string; after?: string; objectiveOwner?: unknown };
                    let list = [...(gateway.objectives[b.sprint] ?? [])];
                    if (b.change === "add" && !list.some((x) => x.id === b.id)) {
                        list.push({ id: b.id, text: b.text ?? "", ...(b.objectiveOwner ? { owner: b.objectiveOwner } : {}) });
                    } else if (b.change === "text" || b.change === "edit") {
                        list = list.map((x) => {
                            if (x.id !== b.id) {
                                return x;
                            }
                            const { owner: was, ...base } = x;
                            const owner = "objectiveOwner" in b ? b.objectiveOwner : was;
                            return { ...base, text: b.text ?? x.text, ...(owner ? { owner } : {}) };
                        });
                    } else if (b.change === "remove") {
                        list = list.filter((x) => x.id !== b.id);
                    } else if (b.change === "move") {
                        const moved = list.find((x) => x.id === b.id);
                        if (moved) {
                            const rest = list.filter((x) => x.id !== b.id);
                            const place = b.after === "top" ? 0 : rest.findIndex((x) => x.id === b.after) + 1;
                            list = [...rest.slice(0, place), moved, ...rest.slice(place)];
                        }
                    }
                    gateway.objectives[b.sprint] = list;
                    return { ok: true, status: 200, body: { sprint: b.sprint, objectives: list } };
                }
                if (request.path === "/grooming/move") {
                    const forced = await o.move?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { issue: string; sprint: string | null };
                    gateway.assignments[b.issue] = b.sprint;
                    // Epic #149: with a linked project the backend writes the issue's iteration in
                    // GitHub: set for a project sprint, cleared for any other target.
                    if (source) {
                        const target = (o.sync as FakeSync).sprints?.find((x) => x.id === b.sprint && x.origin === "github");
                        const issue = byId.get(b.issue);
                        if (issue) {
                            const others = (issue.sprints ?? []).filter(([p, f]) => !(p === source.project && f === source.field));
                            issue.sprints = target ? [...others, [source.project, source.field, String(target.iteration)]] : others;
                        }
                        return { ok: true, status: 200, body: { issue: b.issue, sprint: b.sprint, github: target ? b.sprint : null } };
                    }
                    return { ok: true, status: 200, body: { issue: b.issue, sprint: b.sprint } };
                }
                if (request.path === "/grooming/place") {
                    const forced = await o.place?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { sprint: string; milestone: string };
                    gateway.placements[b.sprint] = b.milestone;
                    return { ok: true, status: 200, body: { sprint: b.sprint, milestone: b.milestone } };
                }
                if (request.path === "/grooming/order") {
                    const forced = await o.order?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { band: string | null; issues: string[] };
                    gateway.orders.set(b.band ?? "", b.issues);
                    return { ok: true, status: 200, body: b };
                }
                if (request.path === "/grooming/sprint") {
                    const forced = await o.sprint?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { id?: string; title: string; start: string; end: string };
                    const id: string = b.id ?? `raiden:${gateway.sprints.length + 1}`;
                    const record = { id, field: "", iteration: "", name: b.title, start: b.start, end: b.end, origin: "raiden" };
                    gateway.sprints = [...gateway.sprints.filter((x) => x.id !== id), record];
                    return { ok: true, status: 200, body: record };
                }
                if (request.path === "/grooming/milestone") {
                    const forced = await o.milestone?.(request);
                    if (forced) {
                        return forced;
                    }
                    const b = request.body as { title: string; due: string; description: string };
                    const number: number = 100 + gateway.milestones.length;
                    const record = {
                        id: `MI_${number}`, number, title: b.title, due: b.due === "" ? "" : `${b.due}T08:00:00Z`,
                        description: b.description, state: "OPEN", origin: "github",
                    };
                    gateway.milestones = [...gateway.milestones, record];
                    return { ok: true, status: 200, body: record };
                }
                if (typeof o.sync === "function") {
                    return o.sync(request);
                }
                const sync: FakeSync = o.sync ?? {};
                return {
                    ok: true,
                    status: 200,
                    body: {
                        repository: 1,
                        // Story #293: on a Raiden Project the backend names no project, ignores a recorded
                        // source and hides a leftover synced sprint.
                        source: gateway.onRaiden ? null : (sync.source ?? null),
                        backlogProject: gateway.onRaiden ? null : (sync.backlogProject ?? null),
                        sprints: [...(sync.sprints ?? []), ...gateway.sprints].filter((x) => !gateway.onRaiden || x.origin !== "github"),
                        milestones: [...(sync.milestones ?? []), ...gateway.milestones],
                        goals: Object.entries(gateway.goals).map(([sprint, text]) => ({ sprint, text })),
                        objectives: Object.entries(gateway.objectives).map(([sprint, items]) => ({ sprint, items })),
                        objectiveLimit: gateway.limit,
                        assignments: Object.entries(gateway.assignments).map(([issue, sprint]) => ({ issue, sprint })),
                        orders: [...gateway.orders].map(([band, issues]) => ({ band: band === "" ? null : band, issues })),
                        placements: Object.entries(gateway.placements).map(([sprint, milestone]) => ({ sprint, milestone })),
                        mayEdit: sync.mayEdit ?? false,
                        ownerUser: sync.ownerUser ?? false,
                        onRaiden: gateway.onRaiden,
                    },
                };
            }
            // The issue sheet's read of one issue's parent and dependencies. The fake has no dependencies. It is not kept in `requests`, which holds
            // the backlog's reads.
            const asked = request.body as { query: string; variables: Record<string, unknown> };
            if (asked.query.startsWith("query IssueRelations")) {
                const issue = byId.get(idOf(`${asked.variables.owner}/${asked.variables.name}`, asked.variables.number as number));
                const pid: string | null = issue && !issue.hiddenParent ? parentId(issue) : null;
                const parent = pid !== null && byId.has(pid) ? node(byId.get(pid)!, 0, []) : null;
                const none = { totalCount: 0, nodes: [] };
                const relations = { parent, issueDependenciesSummary: { blockedBy: 0, totalBlockedBy: 0 }, blockedBy: none, blocking: none };
                return { ok: true, status: 200, body: { data: { repository: { issue: relations } } } };
            }
            if (asked.query.startsWith("query MoveChildren")) {
                gateway.childReads.push(request);
                const forcedRead = await o.children?.(request);
                if (forcedRead) {
                    return forcedRead;
                }
                const nodes = (asked.variables.ids as string[]).map((id) => {
                    const issue = byId.get(id);
                    if (!issue) {
                        return null;
                    }
                    const below = [...byId.values()].filter((c) => parentId(c) === id);
                    return {
                        id,
                        subIssues: {
                            totalCount: below.length + (issue.moreChildren ? 1 : 0),
                            nodes: below.map((c) => ({ id: idOf(c.repo, c.n), number: c.n, title: c.title ?? `Issue ${c.n}`, state: c.state ?? "OPEN", repository: { nameWithOwner: c.repo } })),
                        },
                    };
                });
                return { ok: true, status: 200, body: { data: { nodes } } };
            }
            const index: number = gateway.requests.length;
            gateway.requests.push(request);
            const forced = await o.override?.(index, request);
            if (forced) {
                return forced;
            }
            errors.length = 0;
            const body = request.body as { query: string; variables: Record<string, unknown> };
            const vars = body.variables;
            inline = inlineDepth(body.query);
            if (body.query.startsWith("query Progress")) {
                // Every item of the project: one per issue that has a value on it, open or closed.
                const items = [...byId.values()].flatMap((issue) =>
                    (issue.sprints ?? [])
                        .filter(([project]) => project === vars.project)
                        .map(([, field, iteration]) => ({
                            content: { state: issue.state ?? "OPEN", repository: { nameWithOwner: issue.repo } },
                            fieldValues: { pageInfo: { hasNextPage: issue.moreValues === true }, nodes: [{}, { iterationId: iteration, field: { id: field } }] },
                        })),
                );
                const start: number = vars.cursor ? Number(vars.cursor) : 0;
                const page = items.slice(start, start + 100);
                const end: number = start + page.length;
                return {
                    ok: true,
                    status: 200,
                    body: { data: { node: { items: { pageInfo: { hasNextPage: end < items.length, endCursor: String(end) }, nodes: page } } } },
                };
            }
            if (body.query.startsWith("query ProjectBacklog")) {
                const list = o.projectItems?.[vars.project as string];
                if (!list) {
                    return {
                        ok: true,
                        status: 200,
                        body: { data: { node: null }, errors: [{ type: "NOT_FOUND", path: ["node"], message: "Could not resolve to a node" }] },
                    };
                }
                // The fake ignores GitHub's item filter and returns every item, so the read's own
                // checks of each item stay under test. Real GitHub narrows the items by it.
                // With a field name, each item carries its value of the field by that name, the
                // way the sprint values read finds it.
                const name: string | null = typeof vars.field === "string" ? vars.field : null;
                const withValue = (out: Record<string, unknown>, issue?: FakeIssue): Record<string, unknown> => {
                    if (name === null) {
                        return out;
                    }
                    const own = (issue?.sprints ?? []).find(([project, field]) => project === vars.project && nameOf(field) === name);
                    return { ...out, fieldValueByName: own ? { iterationId: own[2], field: { id: own[1] } } : null };
                };
                const items = list.map((item) => {
                    if (typeof item === "object") {
                        return withValue({ content: "draft" in item ? { __typename: "DraftIssue" } : "pull" in item ? { __typename: "PullRequest" } : null });
                    }
                    const [repo, n] = typeof item === "number" ? [current, item] : item.split("#");
                    const issue = byId.get(idOf(repo!, Number(n)))!;
                    return withValue({ content: { __typename: "Issue", ...node(issue, 0, []) } }, issue);
                });
                const start: number = vars.cursor ? Number(vars.cursor) : 0;
                const page = items.slice(start, start + 100);
                const end: number = start + page.length;
                // Real GitHub answers an item it will not show with null content and a FORBIDDEN
                // error at that item's content (seen on an organization project on 2026-12-05).
                const denied = page.flatMap((item, at) =>
                    item.content === null
                        ? [{ type: "FORBIDDEN", path: ["node", "items", "nodes", at, "content"], message: "Resource not accessible by integration" }]
                        : [],
                );
                return {
                    ok: true,
                    status: 200,
                    body: {
                        data: { node: { items: { pageInfo: { hasNextPage: end < items.length, endCursor: String(end) }, nodes: page } } },
                        ...(denied.length ? { errors: denied } : {}),
                    },
                };
            }
            if (body.query.startsWith("query FoundIssue")) {
                const issue = byId.get(idOf(`${vars.owner}/${vars.name}`, vars.number as number));
                // Real GitHub answers a number with no issue, a pull request's included, this way.
                if (!issue) {
                    return {
                        ok: true,
                        status: 200,
                        body: { data: { repository: { issue: null } }, errors: [{ type: "NOT_FOUND", path: ["repository", "issue"], message: "Could not resolve to an Issue" }] },
                    };
                }
                const name: string | null = typeof vars.field === "string" ? vars.field : null;
                const found: Record<string, unknown> = { ...node(issue, 0, []), ...(body.query.includes("projectItems") ? sprintNode(issue, name) : {}) };
                delete found.parent;
                return { ok: true, status: 200, body: { data: { repository: { issue: found } } } };
            }
            if (body.query.startsWith("query SprintValues")) {
                const name: string | null = typeof vars.field === "string" ? vars.field : null;
                const nodes = (vars.ids as string[]).map((id) => (byId.has(id) ? sprintNode(byId.get(id)!, name) : null));
                return { ok: true, status: 200, body: { data: { nodes } } };
            }
            if (Array.isArray(vars.ids)) {
                const nodes = (vars.ids as string[]).map((id, i) => (byId.has(id) ? node(byId.get(id)!, 0, ["nodes", i]) : null));
                return { ok: true, status: 200, body: { data: { nodes }, ...(errors.length ? { errors: [...errors] } : {}) } };
            }
            const all = queryIssues();
            const start: number = vars.cursor ? Number(vars.cursor) : 0;
            const capped = all.slice(0, 1000);
            const page = capped.slice(start, start + 100);
            const end: number = start + page.length;
            const search = {
                issueCount: o.total ?? all.length,
                pageInfo: { hasNextPage: end < capped.length, endCursor: String(end) },
                nodes: page.map((issue, i) => node(issue, 0, ["search", "nodes", i])),
            };
            if (o.cannotRead) {
                return {
                    ok: true,
                    status: 200,
                    body: {
                        data: { repository: null, search: { issueCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] } },
                        errors: [{ type: "NOT_FOUND", path: ["repository"], message: "Could not resolve to a Repository" }],
                    },
                };
            }
            return {
                ok: true,
                status: 200,
                body: { data: { repository: { id: "R_1" }, search }, ...(errors.length ? { errors: [...errors] } : {}) },
            };
        },
    };
    return gateway;
}
