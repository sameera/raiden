// The Active Sprint load under All Projects (epic #458, story #459). The repositories are found,
// dropped, grouped, named and ordered by the rules All Projects on Grooming uses (D2). Each one
// answers its sync and its access question together. A project is read through the first of its
// repositories whose updates the person may read, with the single-repository page's list read (D1,
// D3). A project nobody may read is explained by name alone (D4). At most four repositories load at
// once, then at most four projects, and a load that was left starts no further reads (D5).
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import { byAddress, byName, defaultReads, groupOrigins, keyOf, LOAD_LIMIT, pool, projectName, verdictOf, type ProjectGroup, type Reads, type SyncedRepo, type SyncVerdict } from "./allprojectsload.ts";
import { syncGrooming, type SyncCause, type SyncLoad } from "./groomingsync.ts";
import { listActiveSprint, type ActiveLoad, type SyncAnswer } from "./sprintread.ts";
import { askAccess } from "./updatesread.ts";

// Null when the person may read the repository's updates, or why that is not so.
export type Access = SyncCause | "not-a-member" | null;

export interface ActiveReads extends Pick<Reads, "sync" | "projectTitle"> {
    access(gateway: GitHubGateway, repo: Repo, today: string): Promise<Access>;
    list(gateway: GitHubGateway, repo: Repo, sync: SyncAnswer, today: string): Promise<ActiveLoad>;
}

export const defaultActiveReads: ActiveReads = {
    sync: syncGrooming,
    access: askAccess,
    list: listActiveSprint,
    projectTitle: defaultReads.projectTitle,
};

export interface ProjectSection {
    key: string;
    name: string;
    // The reading repository and what it lists, or null for a section that only explains that the
    // person is not a member.
    content: { repo: Repo; load: Extract<ActiveLoad, { ok: true }> } | null;
}

export interface ActiveProjects {
    sections: ProjectSection[];
    // Repositories that failed for a reason other than GitHub refusing them.
    failed: Repo[];
}

// A synced repository and its answer to the access question.
interface Answered extends SyncedRepo {
    access: Access;
}

// What one page holds between its first load and each Try again: the sections it shows, and what the
// repositories that synced had answered.
export interface ActiveMemory {
    sections: ProjectSection[];
    synced: Map<string, Answered>;
}

export const activeMemory = (): ActiveMemory => ({ sections: [], synced: new Map() });

type RepoOutcome =
    | { kind: "synced"; value: SyncedRepo; access: Access }
    // The sync failed and the person is not a member: its project cannot be known.
    | { kind: "unplaced" }
    | { kind: "dropped" }
    | { kind: "failed" };

const repoKey = (repo: Repo): string => `repo:${keyOf(repo).toLowerCase()}`;
const explained = (repo: Repo): ProjectSection => ({ key: repoKey(repo), name: keyOf(repo), content: null });

async function loadRepository(gateway: GitHubGateway, repo: Repo, today: string, reads: ActiveReads): Promise<RepoOutcome> {
    const [sync, access] = await Promise.all([
        reads.sync(gateway, repo).catch((): SyncLoad => ({ ok: false, cause: "other" })),
        reads.access(gateway, repo, today).catch((): Access => "other"),
    ]);
    const verdict: SyncVerdict = verdictOf(sync);
    // GitHub's refusal comes before every other rule.
    if (access === "cannot-read" || verdict === "dropped") {
        return { kind: "dropped" };
    }
    if (!sync.ok) {
        return access === "not-a-member" ? { kind: "unplaced" } : { kind: "failed" };
    }
    return { kind: "synced", value: { repo, sync }, access };
}

interface ProjectOutcome {
    sections: ProjectSection[];
    failed: Repo[];
    // GitHub refused the project, so none of its repositories is named.
    refused?: Repo[];
}

async function loadProject(
    gateway: GitHubGateway,
    group: ProjectGroup,
    access: Map<string, Access>,
    held: ProjectSection | undefined,
    today: string,
    reads: ActiveReads,
): Promise<ProjectOutcome> {
    const members: Repo[] = group.members.map((m) => m.repo);
    const failed: ProjectOutcome = { sections: [], failed: members };
    const reading: SyncedRepo | undefined = group.members.find((m) => access.get(keyOf(m.repo)) === null);
    if (!reading) {
        const unanswered: Repo[] = members.filter((repo) => access.get(keyOf(repo)) !== "not-a-member");
        // An explanation already shown stays until a readable repository of the project loads (D6).
        if (held) {
            return { sections: [], failed: unanswered };
        }
        if (unanswered.length > 0) {
            return failed;
        }
        const name: string | null = await projectName(gateway, group.project, members[0]!, reads).catch(() => null);
        return { sections: name === null ? members.map(explained) : [{ key: group.key, name, content: null }], failed: [] };
    }
    try {
        const load: ActiveLoad = await reads.list(gateway, reading.repo, reading.sync, today);
        if (!load.ok) {
            return load.cause === "cannot-read" || load.cause === "cannot-read-project" ? { sections: [], failed: [], refused: members } : failed;
        }
        const name: string | null = await projectName(gateway, group.project, reading.repo, reads);
        return name === null ? failed : { sections: [{ key: group.key, name, content: { repo: reading.repo, load } }], failed: [] };
    } catch {
        return failed;
    }
}

// `repos` is every found repository on a first load, and only the failed ones on Try again, with the
// `memory` of the load before. `alive` answers false once the load has been left. Nothing is read from
// then on. `onProgress` counts the repositories that have answered both questions.
export async function loadActiveProjects(
    gateway: GitHubGateway,
    repos: Repo[],
    today: string,
    reads: ActiveReads = defaultActiveReads,
    alive: () => boolean = () => true,
    memory: ActiveMemory = activeMemory(),
    onProgress: (loaded: number, total: number) => void = () => {},
): Promise<ActiveProjects> {
    const gated: GitHubGateway = {
        request: (request) => (alive() ? gateway.request(request) : Promise.reject(new Error("the load was left"))),
    };
    let loaded: number = 0;
    onProgress(loaded, repos.length);
    const outcomes: RepoOutcome[] = await pool(repos, LOAD_LIMIT, async (repo) => {
        if (!alive()) {
            return { kind: "dropped" };
        }
        const outcome: RepoOutcome = await loadRepository(gated, repo, today, reads);
        onProgress(++loaded, repos.length);
        return outcome;
    });
    const synced: Map<string, Answered> = new Map(memory.synced);
    const fresh: Set<string> = new Set();
    // The explanations this attempt adds for repositories whose project could not be read.
    const added: ProjectSection[] = [];
    const failed: Map<string, Repo> = new Map();
    const fail = (repo: Repo): void => void failed.set(keyOf(repo), repo);
    outcomes.forEach((outcome, at) => {
        const repo: Repo = repos[at]!;
        synced.delete(keyOf(repo));
        if (outcome.kind === "failed") {
            fail(repo);
        } else if (outcome.kind === "unplaced") {
            added.push(explained(repo));
        } else if (outcome.kind === "synced") {
            fresh.add(keyOf(repo));
            synced.set(keyOf(repo), { ...outcome.value, access: outcome.access });
            if (outcome.access !== null && outcome.access !== "not-a-member") {
                fail(repo);
            }
        }
    });
    const access: Map<string, Access> = new Map([...synced].map(([key, s]) => [key, s.access]));
    const held: Map<string, ProjectSection> = new Map(memory.sections.map((s) => [s.key, s]));
    // Only a project with a repository loaded now, and no reading repository yet, is looked at.
    const groups: ProjectGroup[] = groupOrigins([...synced.values()]).filter(
        (group) => !held.get(group.key)?.content && group.members.some((m) => fresh.has(keyOf(m.repo))),
    );
    const projects: ProjectOutcome[] = await pool(groups, LOAD_LIMIT, async (group) =>
        alive() ? loadProject(gated, group, access, held.get(group.key), today, reads) : { sections: [], failed: [] },
    );
    // The explanations that a project's section, now readable, takes the place of.
    const filled: Set<string> = new Set();
    projects.forEach((project, at) => {
        added.push(...project.sections);
        project.failed.forEach(fail);
        project.refused?.forEach((repo) => {
            failed.delete(keyOf(repo));
            synced.delete(keyOf(repo));
        });
        if (project.sections.some((s) => s.content)) {
            groups[at]!.members.forEach((m) => filled.add(repoKey(m.repo)));
        }
    });
    added.forEach((section) => filled.add(section.key));
    const sections: ProjectSection[] = [...memory.sections.filter((s) => s.content || !filled.has(s.key)), ...added].sort(byName);
    memory.sections = sections;
    memory.synced = synced;
    // A repository this attempt did not load keeps the explanation it has and is not named.
    const tried: Set<string> = new Set(repos.map(keyOf));
    return { sections, failed: [...failed.values()].filter((repo) => tried.has(keyOf(repo))).sort(byAddress) };
}
