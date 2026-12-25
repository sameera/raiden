// The children the backlog did not load (epic #373, stories #375, #376). After a move to another band the
// page reads the sub-issues from GitHub as the lead, level by level (D4), and applies the rule the
// listed rows follow (D1). This file holds that walk, and what the page remembers between moves.
import { graphql, isRecord, type LiveIssue } from "./backlogload.ts";
import type { GitHubGateway } from "./gateway.ts";
import type { SyncSource } from "./groomingsync.ts";
import { loadSprintValues, SPRINT_BATCH } from "./sprintvalues.ts";
import type { MoveBook } from "./moves.ts";
import { createLimiter, type Limiter } from "./subtree.ts";
import { now } from "./timing.ts";

// The most saves the page runs at once (epic #143, D3, G8).
export const SAVE_LIMIT: number = 4;
// Parents per sub-issue read, and the most sub-issues GitHub allows a parent.
const PARENTS: number = 100;
const PER_PARENT: number = 100;

const CHILDREN: string = `query MoveChildren($ids: [ID!]!) {
  nodes(ids: $ids) { ... on Issue { id subIssues(first: ${PER_PARENT}) { totalCount nodes { id number title state repository { nameWithOwner } } } } }
}`;

// An open issue below a moved one that was in step with its nearest open parent.
export interface Follower {
    id: string;
    number: number;
    // "owner/name" of the issue's own repository.
    repo: string;
    // Its sprint before the move.
    sprint: string | null;
}

export interface FollowRead {
    gateway: GitHubGateway;
    // Null with no linked project: then no project is read, and saved sprints decide (D2, G15).
    source: SyncSource | null;
    // The moved issues, each with its sprint before the move.
    roots: { id: string; sprint: string | null }[];
    // Whether the backlog shows the issue as a row.
    listed: (id: string) => boolean;
    // The sprint the page knows the issue had before the move, or undefined when it must be read.
    known: (id: string) => string | null | undefined;
    // The sprint of an issue the backlog did not load, with its iterations when a project was read (D2).
    sprintOfRead: (issue: LiveIssue) => string | null;
    // False once the person who moved is gone: no further read is sent (G16).
    alive: () => boolean;
}

export interface FollowFound {
    followers: Follower[];
    // Some child, sprint or line of parents could not be read (D7).
    incomplete: boolean;
}

interface Parent {
    id: string;
    // The sprint of this issue, or of its nearest open parent when it is closed.
    sprint: string | null;
}

interface Below {
    issue: LiveIssue;
    parent: string | null;
}

function chunks<T>(all: T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
}

function readChild(node: unknown, parentId: string): LiveIssue | null {
    if (!isRecord(node) || typeof node.id !== "string" || typeof node.number !== "number" || typeof node.title !== "string" || typeof node.state !== "string") {
        return null;
    }
    if (!isRecord(node.repository) || typeof node.repository.nameWithOwner !== "string") {
        return null;
    }
    return { id: node.id, number: node.number, title: node.title, state: node.state, repo: node.repository.nameWithOwner, parentId, inQuery: true };
}

// One read of the sub-issues of up to PARENTS issues. What could be read is returned also when the
// rest could not.
async function readLevel(gateway: GitHubGateway, parents: Parent[]): Promise<{ below: Below[]; incomplete: boolean }> {
    const below: Below[] = [];
    let incomplete: boolean = false;
    try {
        const { data, errors } = await graphql(gateway, CHILDREN, { ids: parents.map((p: Parent) => p.id) }, () => true);
        incomplete = errors.length > 0;
        const nodes: unknown[] = Array.isArray(data.nodes) ? data.nodes : [];
        parents.forEach((parent: Parent, at: number) => {
            const node: unknown = nodes[at];
            const subs: unknown = isRecord(node) && node.id === parent.id ? node.subIssues : null;
            if (!isRecord(subs) || typeof subs.totalCount !== "number" || !Array.isArray(subs.nodes)) {
                incomplete = true;
                return;
            }
            const read: LiveIssue[] = subs.nodes.map((n: unknown) => readChild(n, parent.id)).filter((i): i is LiveIssue => i !== null);
            incomplete ||= subs.totalCount > read.length;
            below.push(...read.map((issue: LiveIssue) => ({ issue, parent: parent.sprint })));
        });
    } catch {
        incomplete = true;
    }
    return { below, incomplete };
}

// Walks down from the moved issues. A closed issue is passed through. An open one out of step
// stays, and so does one whose sprint could not be read; neither is read below (D1, D7). Each
// issue is visited once, so a loop of parents ends.
export async function readFollowers({ gateway, source, roots, listed, known, sprintOfRead, alive }: FollowRead): Promise<FollowFound> {
    const followers: Follower[] = [];
    let incomplete: boolean = false;
    const seen: Set<string> = new Set(roots.map((r: Parent) => r.id));
    let level: Parent[] = roots;
    while (level.length > 0 && alive()) {
        const answers = await Promise.all(chunks(level, PARENTS).map((batch: Parent[]) => readLevel(gateway, batch)));
        incomplete ||= answers.some((a) => a.incomplete);
        const below: Below[] = answers
            .flatMap((a) => a.below)
            .filter(({ issue }: Below) => {
                const fresh: boolean = !seen.has(issue.id);
                seen.add(issue.id);
                return fresh;
            });
        const unknown: LiveIssue[] = below.map((b: Below) => b.issue).filter((i: LiveIssue) => i.state !== "CLOSED" && !listed(i.id) && known(i.id) === undefined);
        const sprints: Map<string, string | null> = new Map();
        if (source === null) {
            unknown.forEach((i: LiveIssue) => sprints.set(i.id, sprintOfRead(i)));
        } else if (alive()) {
            // One batch per call, so a failed batch leaves only its own issues unknown.
            await Promise.all(
                chunks(unknown, SPRINT_BATCH).map(async (batch: LiveIssue[]) => {
                    const read = await loadSprintValues(gateway, batch, source);
                    if (read.ok) {
                        read.issues.forEach((i: LiveIssue) => sprints.set(i.id, sprintOfRead(i)));
                    }
                }),
            );
        }
        level = [];
        for (const { issue, parent } of below) {
            if (issue.state === "CLOSED") {
                level.push({ id: issue.id, sprint: parent });
                continue;
            }
            const page: string | null | undefined = known(issue.id);
            const own: string | null | undefined = page !== undefined ? page : sprints.get(issue.id);
            if (own === undefined) {
                incomplete = true;
                continue;
            }
            if (own !== null && own !== parent) {
                continue;
            }
            followers.push({ id: issue.id, number: issue.number, repo: issue.repo, sprint: own });
            level.push({ id: issue.id, sprint: own });
        }
    }
    return { followers, incomplete };
}

// A sprint given to an issue on this page. `seq` orders it against the moves (D6). `outside` marks
// one the lead gave apart from a move in the bands.
export interface Given {
    seq: number;
    sprint: string | null;
    outside: boolean;
    // When its save was confirmed (page clock, milliseconds). Unset while the save is still to end.
    savedAt?: number;
    // Set once a load that began after the save finished: the moves made after this place read the
    // issue's sprint again, for someone else may have changed it (G2).
    forgotten?: number;
}

// Ends the record of a given sprint: its save was confirmed, or it failed or was never sent.
export interface Giving {
    confirm(): void;
    undo(): void;
}

export interface ChildStore {
    // Shared by every save of the bands, also across a visit to another page (G18).
    limiter: Limiter;
    nextSeq(): number;
    // The moves of the page now open, kept while the lead visits another page (G13).
    held: { key: string; book: MoveBook } | null;
    // Records the sprint, unless a later one is recorded.
    give(id: string, seq: number, sprint: string | null, outside?: boolean): Giving;
    // The newest sprint given: one whose save has not ended, else the last confirmed one.
    entry(id: string): Given | undefined;
    // The newest sprint given, as a move made at `seq` sees it: undefined when there is none, when it
    // was given later, or when a load has replaced it.
    sprintBefore(id: string, seq: number): string | null | undefined;
    // A load that began at `startedAt` finished: it holds every sprint confirmed before that.
    forget(startedAt: number): void;
    // Whether the issue was given a sprint after `seq`.
    givenAfter(id: string, seq: number): boolean;
    // Notes a save in flight, and waits for the issue's save in flight.
    track<T>(id: string, save: Promise<T>): Promise<T>;
    settled(id: string): Promise<void>;
    // Runs the jobs one after another, in the order given (D6).
    order(job: () => Promise<void>): void;
}

function createStore(): ChildStore {
    // Per issue, in the order given: at most one confirmed sprint, and those whose save has not ended.
    const given: Map<string, Given[]> = new Map();
    const newest = (id: string): Given | undefined => given.get(id)?.at(-1);
    const saves: Map<string, Promise<unknown>> = new Map();
    let seq: number = 0;
    let last: Promise<void> = Promise.resolve();
    return {
        limiter: createLimiter(SAVE_LIMIT),
        held: null,
        nextSeq: () => ++seq,
        give(id, at, sprint, outside = false) {
            if ((newest(id)?.seq ?? 0) > at) {
                return { confirm: () => {}, undo: () => {} };
            }
            const entry: Given = { seq: at, sprint, outside };
            given.set(id, [...(given.get(id) ?? []), entry]);
            const keep = (which: (g: Given) => boolean): void => void given.set(id, given.get(id)!.filter(which));
            return {
                confirm: () => {
                    entry.savedAt = now();
                    keep((g: Given) => g === entry || g.savedAt === undefined || g.seq > entry.seq);
                },
                undo: () => keep((g: Given) => g !== entry),
            };
        },
        entry: newest,
        sprintBefore: (id, at) => {
            const last: Given | undefined = newest(id);
            return last === undefined || last.seq >= at || (last.forgotten ?? at) < at ? undefined : last.sprint;
        },
        forget(startedAt) {
            const at: number = ++seq;
            for (const g of [...given.values()].flat()) {
                if (g.savedAt !== undefined && g.savedAt < startedAt) {
                    g.forgotten ??= at;
                }
            }
        },
        givenAfter: (id, at) => (newest(id)?.seq ?? 0) > at,
        track(id, save) {
            saves.set(id, save);
            return save;
        },
        settled: async (id) => {
            await saves.get(id)?.catch(() => {});
        },
        order(job) {
            last = last.then(job).catch(() => {});
        },
    };
}

const stores: WeakMap<object, ChildStore> = new WeakMap();

// One store per owner: the signed-in person's connection, so it outlives a visit to another page.
export function childStore(owner: object): ChildStore {
    const store: ChildStore = stores.get(owner) ?? createStore();
    stores.set(owner, store);
    return store;
}
