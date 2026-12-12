import type { SavedCopyStore } from "@raiden/app";
import type { RecordStore } from "@raiden/shared";

const DATABASE: string = "raiden-grooming";
// The copy of people and teams has a database of its own (epic #265, D8): a second table here would
// need a version upgrade that any tab still open on an older release would block.
const PEOPLE_DATABASE: string = "raiden-people";
const TABLE: string = "copies";

// The web view's saved Grooming copies live in its own browser database, beside the stored
// sign-in, so a sign-out reaches them (epic #253, D1). Entries are cleared in place: deleting the
// database would wait on every other open tab. A missing or blocked database reads as empty and a
// failed write is dropped, so Grooming works as it does without a saved copy (G5).
export const SIGN_IN_LOCK: string = "raiden:signin-refresh";

interface LockManagerLike {
    request<T>(name: string, run: () => Promise<T>): Promise<T>;
}

// Where the stored sign-in lives, so a write can check it. A write runs under the sign-in lock and
// only while the stored sign-in names the entry's person (epic #253, D8, G18).
export interface SignInGuard {
    records: RecordStore;
    // The browser's lock manager. Null or absent means none.
    locks?: LockManagerLike | null;
}

export function webSavedCopies(build: string, factory?: IDBFactory, guard?: SignInGuard): SavedCopyStore {
    return webStore(DATABASE, build, factory, guard);
}

// The people and teams copy of each signed-in person and repository (epic #265, D8). It carries no
// build stamp, because a new release keeps a valid copy. Sign-out clears it with the Grooming copies.
export function webPeopleCopies(factory?: IDBFactory, guard?: SignInGuard): SavedCopyStore {
    return webStore(PEOPLE_DATABASE, "", factory, guard);
}

function webStore(database: string, build: string, factory?: IDBFactory, guard?: SignInGuard): SavedCopyStore {
    let opened: Promise<IDBDatabase> | undefined;
    const open = (): Promise<IDBDatabase> => {
        opened ??= new Promise<IDBDatabase>((resolve, reject) => {
            const idb: IDBFactory | undefined = factory ?? globalThis.indexedDB;
            if (idb === undefined) {
                reject(new Error("no browser database"));
                return;
            }
            const request: IDBOpenDBRequest = idb.open(database, 1);
            request.onupgradeneeded = (): void => {
                request.result.createObjectStore(TABLE);
            };
            request.onsuccess = (): void => resolve(request.result);
            request.onerror = (): void => reject(request.error);
            request.onblocked = (): void => reject(new Error("blocked"));
        });
        opened.catch(() => {
            opened = undefined;
        });
        return opened;
    };
    const run = async <T>(mode: IDBTransactionMode, act: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
        const db: IDBDatabase = await open();
        return new Promise<T>((resolve, reject) => {
            const tx: IDBTransaction = db.transaction(TABLE, mode);
            const request: IDBRequest<T> = act(tx.objectStore(TABLE));
            tx.oncomplete = (): void => resolve(request.result);
            tx.onerror = (): void => reject(tx.error);
            tx.onabort = (): void => reject(tx.error);
        });
    };
    const write = async (key: string, value: unknown): Promise<void> => {
        if (guard !== undefined) {
            const record = await guard.records.get();
            let login: unknown;
            try {
                login = (JSON.parse(key) as unknown[])[0];
            } catch {
                login = undefined;
            }
            if (record === null || record.login !== login) {
                return;
            }
        }
        await run("readwrite", (table: IDBObjectStore) => table.put(value, key));
    };
    return {
        build,
        get: (key: string): Promise<unknown> => run("readonly", (table: IDBObjectStore) => table.get(key)),
        put: (key: string, value: unknown): Promise<void> => {
            const locks: LockManagerLike | null | undefined = guard === undefined ? null : guard.locks === undefined ? (globalThis.navigator?.locks as LockManagerLike | undefined) : guard.locks;
            return locks ? locks.request(SIGN_IN_LOCK, () => write(key, value)) : write(key, value);
        },
        // Clears the entries in place. It takes no lock: it runs inside Sign out and a refused renewal, which hold it.
        clear: async (): Promise<void> => {
            await run("readwrite", (table: IDBObjectStore) => table.clear());
        },
        delete: async (key: string): Promise<void> => {
            await run("readwrite", (table: IDBObjectStore) => table.delete(key));
        },
        keys: async (): Promise<string[]> => (await run("readonly", (table: IDBObjectStore) => table.getAllKeys())).map(String),
    };
}
