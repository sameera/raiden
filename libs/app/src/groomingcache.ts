// The last finished Grooming load of each signed-in person and repository, kept in module memory.
// It lives as long as the page and is lost on reload. A host may also keep the fresh answers in its
// saved copy (savedcopy.ts), which seeds this memory on the next visit. Its edits are never saved.
import type { Milestone, Objective, Sprint, SyncLoad, SyncSource } from "./groomingsync.ts";
import type { LoadState } from "./livebacklog.tsx";
import type { SprintProgress } from "./bands.tsx";
import { currentSprint, localToday } from "./progress.ts";
import type { Repo } from "./repo.tsx";

export type SyncOk = Extract<SyncLoad, { ok: true }> & { current: Sprint | null };
export type StateOk = Extract<LoadState, { ok: true }>;
export type CurrentProgress = { sprint: string; progress: SprintProgress };

// A change the lead made on the page, with the time it was saved (page clock, milliseconds). A
// change is kept on top of every answer that was read before it was saved.
export type Edit =
    | { kind: "sprint"; at: number; sprint: Sprint }
    | { kind: "milestone"; at: number; milestone: Milestone }
    | { kind: "goal"; at: number; sprint: string; text: string }
    // The list the store confirmed after an objective change, and the limit a goal editor saved (epic #263, D10).
    | { kind: "objectives"; at: number; sprint: string; items: Objective[] }
    | { kind: "limit"; at: number; limit: number }
    // The repository was switched to a Raiden Project (epic #291, story #292).
    | { kind: "raiden"; at: number }
    | { kind: "order"; at: number; band: string; ids: string[] }
    // The milestone Raiden confirmed for a dragged sprint (epic #311, story #313).
    | { kind: "place"; at: number; sprint: string; milestone: string | null }
    // The band Raiden confirmed for an issue, and its GitHub sprint when GitHub was written too.
    | { kind: "move"; at: number; id: string; band: string | null; github?: string | null };

export type EditInput = Edit extends infer E ? (E extends Edit ? Omit<E, "at"> : never) : never;

// One finished load, and the changes made since it was read that it may not contain.
export interface Finished {
    sync: SyncOk;
    state: StateOk;
    progress: CurrentProgress | null;
    edits: Edit[];
    // Read from the saved copy, which holds no Raiden Project choice: onRaiden and ownerUser are
    // placeholders until the page's choice read or a fresh sync answers (epic #291, D8, G23).
    fromSaved?: true;
}

const NO_EDITS: Edit[] = [];
// By person, then by repository.
const finished: Map<string, Map<string, Finished>> = new Map();

const repoKey = (repo: Repo): string => JSON.stringify([repo.owner, repo.name, repo.url]);

export function finishedFor(login: string, repo: Repo): Finished | undefined {
    return finished.get(login)?.get(repoKey(repo));
}

function put(login: string, repo: Repo, entry: Finished): void {
    const person: Map<string, Finished> = finished.get(login) ?? new Map();
    person.set(repoKey(repo), entry);
    finished.set(login, person);
}

// Replaces the entry with a load that just finished. `startedAt` is when that load began: a change
// saved before it is in the answer, so only later changes stay. Returns true when changes were dropped.
export function storeFinished(login: string, repo: Repo, load: Omit<Finished, "edits">, startedAt: number): boolean {
    const was: Edit[] = finishedFor(login, repo)?.edits ?? NO_EDITS;
    const kept: Edit[] = was.filter((edit: Edit) => edit.at >= startedAt);
    put(login, repo, { ...load, edits: kept.length === was.length ? was : kept });
    return kept.length !== was.length;
}

// Adds a change to the entry, so the next visit starts from it. Without an entry there is nothing to update.
export function recordEdit(login: string, repo: Repo, edit: Edit): void {
    const entry: Finished | undefined = finishedFor(login, repo);
    if (entry !== undefined) {
        put(login, repo, { ...entry, edits: [...entry.edits, edit] });
    }
}

// Puts an entry read from the saved copy in place, only when nothing of this load is there yet.
// Returns the entry now held, or undefined when a load of this visit already stored its own.
export function seedFinished(login: string, repo: Repo, load: Omit<Finished, "edits">): Finished | undefined {
    if (finishedFor(login, repo) !== undefined) {
        return undefined;
    }
    put(login, repo, { ...load, edits: NO_EDITS });
    return finishedFor(login, repo);
}

// One repository's entry of one person is removed, when GitHub refused access to it.
export function dropFinished(login: string, repo: Repo): void {
    finished.get(login)?.delete(repoKey(repo));
}

// Sign-out: nothing of this person stays.
export function dropPerson(login: string): void {
    finished.delete(login);
}

export function clearGroomingCache(): void {
    finished.clear();
}

// The list with each saved record in place of the one with its identity, or added.
export function merged<T extends { id: string }>(list: T[], saved: T[]): T[] {
    const ids: Set<string> = new Set(saved.map((x: T) => x.id));
    return [...list.filter((x: T) => !ids.has(x.id)), ...saved];
}

// The sync answer with the changes applied in the order they were made. The current sprint is found
// again over the whole list, so the earliest start still wins (G24).
export function applyEdits(sync: SyncOk, edits: Edit[]): SyncOk {
    let sprints: Sprint[] = sync.sprints;
    let milestones: Milestone[] = sync.milestones;
    let goals: Record<string, string> = sync.goals;
    let orders: Map<string, string[]> = sync.orders;
    let placements: Map<string, string | null> = sync.placements;
    let objectives: Record<string, Objective[]> = sync.objectives;
    let objectiveLimit: number = sync.objectiveLimit;
    let onRaiden: boolean = sync.onRaiden;
    let source: SyncSource | null = sync.source;
    let backlogProject: string | null = sync.backlogProject;
    let changed: boolean = false;
    for (const edit of edits) {
        if (edit.kind === "sprint") {
            sprints = merged(sprints, [edit.sprint]);
        } else if (edit.kind === "milestone") {
            milestones = merged(milestones, [edit.milestone]);
        } else if (edit.kind === "goal") {
            goals = { ...goals, [edit.sprint]: edit.text };
        } else if (edit.kind === "objectives") {
            objectives = { ...objectives, [edit.sprint]: edit.items };
        } else if (edit.kind === "limit") {
            objectiveLimit = edit.limit;
        } else if (edit.kind === "raiden") {
            // Story #293, D4, D5: the repository now ignores any GitHub project. Its leftover synced
            // sprints and their goals stop showing, as they do after the next sync.
            onRaiden = true;
            source = null;
            backlogProject = null;
            sprints = sprints.filter((sprint: Sprint) => !sprint.synced);
            goals = Object.fromEntries(Object.entries(goals).filter(([id]) => sprints.some((sprint: Sprint) => sprint.id === id)));
        } else if (edit.kind === "order") {
            orders = new Map(orders).set(edit.band, edit.ids);
        } else if (edit.kind === "place") {
            placements = new Map(placements).set(edit.sprint, edit.milestone);
        } else {
            continue;
        }
        changed = true;
    }
    return changed ? { ...sync, sprints, milestones, goals, objectives, objectiveLimit, orders, placements, onRaiden, source, backlogProject, current: currentSprint(sprints, localToday()) } : sync;
}

// The confirmed band of each moved issue, the last move winning.
export function movedBands(edits: Edit[]): Map<string, string | null> {
    const out: Map<string, string | null> = new Map();
    for (const edit of edits) {
        if (edit.kind === "move") {
            out.set(edit.id, edit.band);
        }
    }
    return out;
}

// The GitHub sprint of each issue whose move wrote GitHub.
export function writtenSprints(edits: Edit[]): Map<string, string | null> {
    const out: Map<string, string | null> = new Map();
    for (const edit of edits) {
        if (edit.kind === "move" && edit.github !== undefined) {
            out.set(edit.id, edit.github);
        }
    }
    return out;
}

// The sync answer the host's saved copy keeps. With no GitHub project supplying sprints, Raiden's own
// records hold the whole plan, so the lead's changes are put on top and a reload shows the plan as
// the lead left it. With one, GitHub decides each issue's sprint and the copy keeps the fresh answer.
export function syncToSave(entry: Finished): SyncOk {
    const sync: SyncOk = applyEdits(entry.sync, entry.edits);
    if (sync.source !== null) {
        return entry.sync;
    }
    return { ...sync, assignments: new Map([...(sync.assignments ?? []), ...movedBands(entry.edits)]) };
}
