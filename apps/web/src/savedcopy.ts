import type { SavedCopyStore } from "@raiden/app";

const DATABASE: string = "raiden-grooming";
const TABLE: string = "copies";

// The web view's saved Grooming copies live in its own browser database, beside the stored
// sign-in, so a sign-out reaches them (epic #253, D1). Entries are cleared in place: deleting the
// database would wait on every other open tab. A missing or blocked database reads as empty and a
// failed write is dropped, so Grooming works as it does without a saved copy (G5).
export function webSavedCopies(build: string, factory?: IDBFactory): SavedCopyStore {
    let opened: Promise<IDBDatabase> | undefined;
    const open = (): Promise<IDBDatabase> => {
        opened ??= new Promise<IDBDatabase>((resolve, reject) => {
            const idb: IDBFactory | undefined = factory ?? globalThis.indexedDB;
            if (idb === undefined) {
                reject(new Error("no browser database"));
                return;
            }
            const request: IDBOpenDBRequest = idb.open(DATABASE, 1);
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
    return {
        build,
        get: (key: string): Promise<unknown> => run("readonly", (table: IDBObjectStore) => table.get(key)),
        put: async (key: string, value: unknown): Promise<void> => {
            await run("readwrite", (table: IDBObjectStore) => table.put(value, key));
        },
        delete: async (key: string): Promise<void> => {
            await run("readwrite", (table: IDBObjectStore) => table.delete(key));
        },
        keys: async (): Promise<string[]> => (await run("readonly", (table: IDBObjectStore) => table.getAllKeys())).map(String),
    };
}
