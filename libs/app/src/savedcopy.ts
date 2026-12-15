// The last fresh Grooming answers of each signed-in person and repository, kept in the host's
// browser database so a later visit shows them at once (epic #253, D1, D2). The host supplies the
// store; a host without one behaves as before. The copy holds no sign-in data (G14). While no GitHub
// project supplies sprints, the lead's changes are saved in the copy too (syncToSave).
import type { Repo } from "./repo.tsx";
import { currentSprint, localToday } from "./progress.ts";
import type { StateOk, SyncOk } from "./groomingcache.ts";

// A small key-value database. The host owns where it lives and which build it belongs to.
export interface SavedCopyStore {
    // The identity of the running build. A copy written by another build is not used (D3).
    build: string;
    get(key: string): Promise<unknown>;
    put(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
    keys(): Promise<string[]>;
    // Removes every entry, in place, for every person (epic #253, D8).
    clear(): Promise<void>;
}

// One saved entry: the three answers together, the may-edit flag, the build stamp and the time the
// repository was last opened. Nothing here grants access (D2).
export interface SavedEntry {
    login: string;
    repo: string;
    build: string;
    openedAt: number;
    mayEdit: boolean;
    sync: SavedSync;
    state: StateOk;
}

// The sync as stored. Whether the repository is on a Raiden Project, and whether a user owns it, are
// never written to browser storage (epic #291, D8, G23).
export type SavedSync = Omit<SyncOk, "onRaiden" | "ownerUser">;

const withoutChoice = (sync: SavedSync): SavedSync => {
    const { onRaiden: _onRaiden, ownerUser: _ownerUser, ...rest } = sync as SavedSync & { onRaiden?: unknown; ownerUser?: unknown };
    return rest;
};

export const MAX_COPIES: number = 5;

export const savedKey = (login: string, repo: Repo): string => JSON.stringify([login, repo.owner, repo.name, repo.url]);

// How many times each copy of each store was removed. A read that saw a removal since it began
// neither writes the copy back nor returns it, so a refusal is never undone by a read in flight.
const removals: WeakMap<SavedCopyStore, Map<string, number>> = new WeakMap();
const removedCount = (store: SavedCopyStore, key: string): number => removals.get(store)?.get(key) ?? 0;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function valid(value: unknown, key: string, build: string): value is SavedEntry {
    if (!isObject(value) || value.build !== build || typeof value.openedAt !== "number" || typeof value.mayEdit !== "boolean") {
        return false;
    }
    if (JSON.stringify([value.login, ...(JSON.parse(key) as string[]).slice(1)]) !== key) {
        return false;
    }
    const sync: unknown = value.sync;
    const state: unknown = value.state;
    return (
        isObject(sync) && sync.ok === true && Array.isArray(sync.sprints) && Array.isArray(sync.milestones) && isObject(sync.goals) && isObject(sync.objectives) && typeof sync.objectiveLimit === "number" && sync.orders instanceof Map &&
        isObject(state) && state.ok === true && Array.isArray(state.issues) && typeof state.hidden === "number"
    );
}

// The saved answers for this person and repository, or null. A copy from another build, or one
// that cannot be read, is deleted and reads as no copy (D3, G4). A store that fails reads as no copy (G5).
// Reading counts as opening the repository. The current sprint is found again from today's date,
// and no progress value is ever read from a copy (G3).
export async function readSaved(
    store: SavedCopyStore,
    login: string,
    repo: Repo,
    now: number,
): Promise<{ sync: SyncOk; state: StateOk; mayEdit: boolean } | null> {
    const key: string = savedKey(login, repo);
    const removed: number = removedCount(store, key);
    try {
        const raw: unknown = await store.get(key);
        if (raw === undefined) {
            return null;
        }
        if (!valid(raw, key, store.build)) {
            await store.delete(key);
            return null;
        }
        if (removedCount(store, key) !== removed) {
            return null;
        }
        const clean: SavedEntry = { ...raw, sync: withoutChoice(raw.sync), openedAt: now };
        await store.put(key, clean).catch(() => undefined);
        if (removedCount(store, key) !== removed) {
            await store.delete(key).catch(() => undefined);
            return null;
        }
        // The choice fields are placeholders: the page takes the choice from its page-memory read (G23).
        return { sync: { ...clean.sync, placements: clean.sync.placements ?? new Map(), onRaiden: false, ownerUser: false, current: currentSprint(clean.sync.sprints, localToday()) }, state: raw.state, mayEdit: raw.mayEdit };
    } catch {
        await store.delete(key).catch(() => undefined);
        return null;
    }
}

// Saves a complete fresh set, then drops the least recently opened entries beyond five (D9). A full
// store or a failed write is ignored.
export async function writeSaved(
    store: SavedCopyStore,
    login: string,
    repo: Repo,
    fresh: { sync: SyncOk; state: StateOk },
    now: number,
): Promise<void> {
    const key: string = savedKey(login, repo);
    try {
        const entry: SavedEntry = {
            login,
            repo: key,
            build: store.build,
            openedAt: now,
            mayEdit: fresh.sync.mayEdit,
            sync: { ...withoutChoice(fresh.sync), current: null },
            state: { ok: true, issues: fresh.state.issues, hidden: fresh.state.hidden, ...(fresh.state.unreadable === undefined ? {} : { unreadable: fresh.state.unreadable }) },
        };
        await store.put(key, entry);
        const opened: Array<[string, number]> = [];
        for (const other of await store.keys()) {
            const value: unknown = await store.get(other);
            opened.push([other, isObject(value) && typeof value.openedAt === "number" ? value.openedAt : -1]);
        }
        opened.sort((a, b) => b[1] - a[1]);
        for (const [stale] of opened.slice(MAX_COPIES)) {
            await store.delete(stale);
        }
    } catch {
        // Storage is missing, blocked or full: the page works as it does today.
    }
}

// Removes the copy of one repository, for example after GitHub refused access to it.
export async function removeSaved(store: SavedCopyStore, login: string, repo: Repo): Promise<void> {
    const key: string = savedKey(login, repo);
    const counts: Map<string, number> = removals.get(store) ?? new Map();
    counts.set(key, (counts.get(key) ?? 0) + 1);
    removals.set(store, counts);
    await store.delete(key).catch(() => undefined);
}
