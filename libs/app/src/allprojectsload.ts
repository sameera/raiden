// The All Projects loads (epic #337, story #339). Discovery asks Raiden's backend which of the
// person's reachable repositories already hold sprint records (D4). Each one then runs the same
// Grooming sync and the same backlog and sprint-value reads its own page runs (D5), at most four at
// once (D10). Repositories that name the same backlog project form one origin, read once through
// its lead repository (D6). The loads only read: the sync is the one backend write, and only for
// records a repository already has (G17).
import type { GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { syncGrooming, type SyncLoad } from "./groomingsync.ts";
import { graphql, isRecord, loadBacklog, type BacklogLoad, type LiveIssue } from "./backlogload.ts";
import { loadProjectBacklog } from "./projectbacklog.ts";
import { loadSprintValues } from "./sprintvalues.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import { sameSource } from "./syncmemory.ts";
import { logTiming, span } from "./timing.ts";

export const RECORDS_PATH: string = "/grooming/records";
// Repositories loaded at once (D10).
export const LOAD_LIMIT: number = 4;

type SyncOk = Extract<SyncLoad, { ok: true }>;

// Both All Projects pages find, drop, group, name and order by the rules exported here (epic #458, D2).
export const keyOf = (r: Repo): string => `${r.owner}/${r.name}`;
const lower = (r: Repo): string => keyOf(r).toLowerCase();
export const byAddress = (a: Repo, b: Repo): number => a.owner.localeCompare(b.owner) || a.name.localeCompare(b.name);
export const byName = (a: { name: string; key: string }, b: { name: string; key: string }): number =>
    a.name.localeCompare(b.name) || a.key.localeCompare(b.key);

export type Discovery = { ok: true; repos: Repo[] } | { ok: false };

// The reachable repositories that hold sprint records in Raiden. The backend names a repository
// only after GitHub confirmed, as the person, that they can read it (G6). Only repositories asked
// for are taken from the answer, so nothing else can enter the view (G7).
export async function findRepositories(gateway: GitHubGateway, reachable: Repo[]): Promise<Discovery> {
    if (reachable.length === 0) {
        return { ok: true, repos: [] };
    }
    let result: GitHubResult;
    try {
        result = await gateway.request({
            to: "backend",
            path: RECORDS_PATH,
            method: "POST",
            body: { repositories: reachable.map((r) => ({ owner: r.owner, name: r.name })) },
        });
    } catch {
        return { ok: false };
    }
    if (!result.ok || !isRecord(result.body) || !Array.isArray(result.body.repositories)) {
        return { ok: false };
    }
    const asked: Map<string, Repo> = new Map(reachable.map((r) => [lower(r), r]));
    const found: Map<string, Repo> = new Map();
    for (const row of result.body.repositories as unknown[]) {
        if (!isRecord(row) || typeof row.owner !== "string" || typeof row.name !== "string") {
            return { ok: false };
        }
        const repo: Repo | undefined = asked.get(`${row.owner}/${row.name}`.toLowerCase());
        if (repo) {
            found.set(lower(repo), repo);
        }
    }
    return { ok: true, repos: [...found.values()].sort(byAddress) };
}

// The reads one repository or origin needs. The defaults are the reads the single-repository
// Grooming page runs, so each origin matches its own page by construction (D5, G12).
export interface Reads {
    sync(gateway: GitHubGateway, repo: Repo): Promise<SyncLoad>;
    backlog(gateway: GitHubGateway, repo: Repo, sync: SyncOk): Promise<BacklogLoad>;
    sprintValues(gateway: GitHubGateway, issues: LiveIssue[], sync: SyncOk): Promise<BacklogLoad>;
    // The project's title as the person sees it, or null when it cannot be read.
    projectTitle(gateway: GitHubGateway, project: string): Promise<string | null>;
}

const TITLE_QUERY: string = `query ProjectTitle($id: ID!) { node(id: $id) { ... on ProjectV2 { title } } }`;

export const defaultReads: Reads = {
    sync: syncGrooming,
    backlog: (gateway, repo, sync) =>
        sync.backlogProject !== null ? loadProjectBacklog(gateway, sync.backlogProject, sync.source) : loadBacklog(gateway, repo),
    async sprintValues(gateway, issues, sync) {
        const read = await loadSprintValues(gateway, issues, sync.source!);
        return read.ok ? { ok: true, issues: read.issues, hidden: 0 } : read;
    },
    async projectTitle(gateway, project) {
        try {
            const { data } = await graphql(gateway, TITLE_QUERY, { id: project });
            return isRecord(data.node) && typeof data.node.title === "string" ? data.node.title : null;
        } catch {
            return null;
        }
    },
};

// A repository whose sync answered with at least one sprint.
export interface SyncedRepo {
    repo: Repo;
    sync: SyncOk;
}

// One origin: the backlog project the sync names, or the repository itself (D6). Everything in it
// is read once, through the lead repository.
export interface Origin {
    key: string;
    name: string;
    project: string | null;
    lead: Repo;
    repos: Repo[];
    sync: SyncOk;
    issues: LiveIssue[];
    // Each query issue's band: a sprint id, or null for no sprint, by Grooming's own rule (G12).
    bands: Map<string, string | null>;
}

export interface Loaded {
    synced: SyncedRepo[];
    origins: Origin[];
    // Repositories that failed for a reason other than GitHub refusing them (G19).
    failed: Repo[];
}

export const NOTHING_LOADED: Loaded = { synced: [], origins: [], failed: [] };

// Runs the tasks, at most `limit` at once, and keeps their order in the answer.
export async function pool<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
    const out: R[] = new Array(items.length);
    let next: number = 0;
    const worker = async (): Promise<void> => {
        while (next < items.length) {
            const at: number = next++;
            out[at] = await run(items[at]!);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
}

type SyncOutcome = { kind: "synced"; value: SyncedRepo } | { kind: "dropped" } | { kind: "failed" };

// One repository's sync. GitHub refusing the person drops it with no trace (G8). A repository whose
// sync shows no sprint is dropped too: it is not included (G9).
async function syncOne(gateway: GitHubGateway, repo: Repo, reads: Reads): Promise<SyncOutcome> {
    let sync: SyncLoad;
    try {
        sync = await reads.sync(gateway, repo);
    } catch {
        return { kind: "failed" };
    }
    const verdict: SyncVerdict = verdictOf(sync);
    return sync.ok && verdict === "synced" ? { kind: "synced", value: { repo, sync } } : { kind: verdict === "dropped" ? "dropped" : "failed" };
}

export type SyncVerdict = "synced" | "dropped" | "failed";

export function verdictOf(sync: SyncLoad): SyncVerdict {
    if (!sync.ok) {
        return sync.cause === "cannot-read" ? "dropped" : "failed";
    }
    return sync.sprints.length === 0 ? "dropped" : "synced";
}

export interface ProjectGroup {
    key: string;
    project: string | null;
    members: SyncedRepo[];
}

// The repository's own address, or the project's title. Null when the title cannot be read.
export async function projectName(gateway: GitHubGateway, project: string | null, first: Repo, reads: Pick<Reads, "projectTitle">): Promise<string | null> {
    return project === null ? keyOf(first) : reads.projectTitle(gateway, project);
}

// Groups the synced repositories into origins. The lead is the first repository, in owner/name
// order, that names the project (D6).
export function groupOrigins(synced: SyncedRepo[]): ProjectGroup[] {
    const groups: Map<string, ProjectGroup> = new Map();
    for (const s of [...synced].sort((a, b) => byAddress(a.repo, b.repo))) {
        const project: string | null = s.sync.backlogProject;
        const key: string = project !== null ? `project:${project}` : `repo:${lower(s.repo)}`;
        const group = groups.get(key);
        if (group) {
            group.members.push(s);
        } else {
            groups.set(key, { key, project, members: [s] });
        }
    }
    return [...groups.values()];
}

// Each issue's band as its own page shows it, so each issue sits in the same sprint (G12).
export function bandsOf(issues: LiveIssue[], sync: SyncOk): Map<string, string | null> {
    const github: Map<string, string | null> = assignBands(issues, sync.sprints, sync.source);
    return shownBands(github, sync.sprints, sync.assignments, sync.source !== null);
}

type OriginOutcome = { kind: "built"; origin: Origin } | { kind: "dropped" } | { kind: "failed" };

async function buildOrigin(
    gateway: GitHubGateway,
    group: ProjectGroup,
    reads: Reads,
): Promise<OriginOutcome> {
    const lead: SyncedRepo = group.members[0]!;
    let issues: LiveIssue[];
    let name: string;
    try {
        let backlog: BacklogLoad = await reads.backlog(gateway, lead.repo, lead.sync);
        // The sprint values step, skipped when the project read already carried them (as on the page).
        if (backlog.ok && lead.sync.source !== null && !sameSource(backlog.sprintSource, lead.sync.source)) {
            backlog = await reads.sprintValues(gateway, backlog.issues, lead.sync);
        }
        if (!backlog.ok) {
            return backlog.cause === "cannot-read" ? { kind: "dropped" } : { kind: "failed" };
        }
        issues = backlog.issues;
        const title: string | null = await projectName(gateway, group.project, lead.repo, reads);
        if (title === null) {
            return { kind: "failed" };
        }
        name = title;
    } catch {
        return { kind: "failed" };
    }
    return {
        kind: "built",
        origin: {
            key: group.key,
            name,
            project: group.project,
            lead: lead.repo,
            repos: group.members.map((m) => m.repo),
            sync: lead.sync,
            issues,
            bands: bandsOf(issues, lead.sync),
        },
    };
}

const sameRepos = (a: Repo[], b: Repo[]): boolean => a.length === b.length && a.every((r, i) => lower(r) === lower(b[i]!));

// Loads `repos` and joins them to what `previous` already holds. On a first load `repos` is every
// discovered repository. On "Try again" it is only the failed ones, and an origin whose members
// did not change is kept as it was (G19). `onProgress` counts repositories whose sync has answered (D10).
export async function loadRepositories(
    gateway: GitHubGateway,
    repos: Repo[],
    previous: Loaded = NOTHING_LOADED,
    onProgress: (loaded: number, total: number) => void = () => {},
    reads: Reads = defaultReads,
): Promise<Loaded> {
    const total: number = repos.length;
    // R1: the load grows with the repositories. With timing on (see timing.ts) it logs the whole load
    // and its two steps, so the load of ten repositories can be read against the ten-second line.
    const loadDone: () => number = span("all projects");
    let answered: number = 0;
    const answer = (n: number): void => {
        answered += n;
        onProgress(answered, total);
    };
    onProgress(0, total);
    const redo: Set<string> = new Set(repos.map(lower));
    const kept: SyncedRepo[] = previous.synced.filter((s) => !redo.has(lower(s.repo)));
    const syncDone: () => number = span("all projects sync");
    const outcomes: SyncOutcome[] = await pool(repos, LOAD_LIMIT, async (repo) => {
        const outcome: SyncOutcome = await syncOne(gateway, repo, reads);
        answer(1);
        return outcome;
    });
    const syncMs: number = syncDone();
    const failed: Repo[] = repos.filter((_, i) => outcomes[i]!.kind === "failed");
    const fresh: SyncedRepo[] = outcomes.flatMap((o) => (o.kind === "synced" ? [o.value] : []));
    const synced: SyncedRepo[] = [...kept, ...fresh];
    const freshKeys: Set<string> = new Set(fresh.map((s) => lower(s.repo)));
    const heldOrigins: Map<string, Origin> = new Map(previous.origins.map((o) => [o.key, o]));
    const groups = groupOrigins(synced);
    const results: OriginOutcome[] = await pool(groups, LOAD_LIMIT, async (group) => {
        const members: Repo[] = group.members.map((m) => m.repo);
        const held: Origin | undefined = heldOrigins.get(group.key);
        const changed: boolean = group.members.some((m) => freshKeys.has(lower(m.repo)));
        if (held && !changed && sameRepos(held.repos, members)) {
            return { kind: "built", origin: held } as OriginOutcome;
        }
        return buildOrigin(gateway, group, reads);
    });
    const origins: Origin[] = [];
    const keptSynced: SyncedRepo[] = [];
    results.forEach((r, i) => {
        const members: SyncedRepo[] = groups[i]!.members;
        if (r.kind === "built") {
            origins.push(r.origin);
            keptSynced.push(...members);
        } else if (r.kind === "failed") {
            failed.push(...members.map((m) => m.repo));
        }
    });
    origins.sort(byName);
    logTiming("all projects", { repositories: total, syncMs, totalMs: loadDone(), origins: origins.length, failed: failed.length });
    return { synced: keptSynced, origins, failed: failed.sort(byAddress) };
}
