// @vitest-environment jsdom
// The copy of people and teams lives in its own browser database and goes with the sign-in
// (epic #265, story #281, D8, D10).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedCopyStore } from "@raiden/app";
import { createGitHubClient } from "@raiden/shared";
import { webPeopleCopies, webSavedCopies } from "./savedcopy.ts";
import { RECORD_KEY, sweepSavedCopies, webRecordStore, webSignInPort, type WebSignInDeps } from "./signin.ts";

const RETURN: string = "https://raiden.team.example/app/";
const settings = { clientId: "Iv1.x", backendUrl: "https://api.team.example" };
const key = (login: string, name: string): string => JSON.stringify([login, "acme", name, `https://github.com/acme/${name}`]);

// The smallest browser database the web store needs, one per name, so two stores can be told apart.
function fakeDatabases(): { factory: IDBFactory; opened: string[]; tables: Map<string, Map<string, unknown>> } {
    const tables: Map<string, Map<string, unknown>> = new Map();
    const opened: string[] = [];
    const done = (tx: Record<string, unknown>): void => void queueMicrotask(() => (tx.oncomplete as () => void)());
    const request = <T>(value: T): IDBRequest<T> => ({ result: value }) as IDBRequest<T>;
    const factory = {
        open: (name: string, version: number) => {
            opened.push(`${name}@${version}`);
            const table: Map<string, unknown> = tables.get(name) ?? new Map();
            tables.set(name, table);
            const db = {
                createObjectStore: () => undefined,
                transaction: () => {
                    const tx: Record<string, unknown> = {};
                    tx.objectStore = () => ({
                        get: (k: string) => (done(tx), request(table.get(k))),
                        put: (v: unknown, k: string) => (table.set(k, v), done(tx), request(k)),
                        delete: (k: string) => (table.delete(k), done(tx), request(undefined)),
                        clear: () => (table.clear(), done(tx), request(undefined)),
                        getAllKeys: () => (done(tx), request([...table.keys()])),
                    });
                    return tx;
                },
            };
            const req: Record<string, unknown> = { result: db };
            queueMicrotask(() => {
                (req.onupgradeneeded as () => void)();
                (req.onsuccess as () => void)();
            });
            return req;
        },
    } as unknown as IDBFactory;
    return { factory, opened, tables };
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "ada" }));
});

describe("the people copy has a database of its own, separate from the Grooming copy (265:G29)", () => {
    it("opens its own database and leaves the Grooming database and its version alone", async () => {
        const dbs = fakeDatabases();
        const people = webPeopleCopies(dbs.factory);
        const grooming = webSavedCopies("build-1", dbs.factory);
        await people.put(key("ada", "widgets"), { n: 1 });
        await grooming.put(key("ada", "widgets"), { n: 2 });
        expect(new Set(dbs.opened).size).toBe(2);
        expect([...dbs.tables.keys()].sort()).toEqual(["raiden-grooming", "raiden-people"]);
        // Clearing one leaves the other.
        await people.clear();
        expect(await grooming.keys()).toHaveLength(1);
    });

    it("carries no build stamp, so a new release never drops a valid copy", async () => {
        const dbs = fakeDatabases();
        await webPeopleCopies(dbs.factory).put(key("ada", "widgets"), { n: 1 });
        const later = webPeopleCopies(dbs.factory);
        expect(await later.get(key("ada", "widgets"))).toEqual({ n: 1 });
    });
});

describe("a copy is written only while the stored sign-in names its person (265:G28)", () => {
    const guarded = (locks: unknown = null) => webPeopleCopies(fakeDatabases().factory, { records: webRecordStore(localStorage), locks: locks as never });

    it("lands a write exactly when the stored sign-in names the entry's person, for any mix of people (property)", async () => {
        let x: number = 41;
        const rand = (): number => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
        const people: string[] = ["ada", "bob", "carol"];
        for (let round = 0; round < 40; round++) {
            const signedIn: string | null = rand() < 0.25 ? null : people[Math.floor(rand() * 2)]!;
            if (signedIn === null) {
                localStorage.removeItem(RECORD_KEY);
            } else {
                localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: signedIn }));
            }
            const store = guarded();
            const writer: string = people[Math.floor(rand() * people.length)]!;
            await store.put(key(writer, `r${round}`), { n: round });
            expect((await store.keys()).includes(key(writer, `r${round}`))).toBe(signedIn === writer);
        }
    });

    it("checks the sign-in inside the lock, so a write queued behind a sign-out lands nothing", async () => {
        let release: () => void = () => undefined;
        const held: Promise<void> = new Promise((r) => (release = r));
        let tail: Promise<unknown> = Promise.resolve();
        const locks = { request: (_n: string, run: () => Promise<unknown>) => (tail = tail.then(run)) };
        const store = guarded(locks);
        void locks.request("raiden:signin-refresh", async () => {
            await held;
            localStorage.removeItem(RECORD_KEY);
        });
        const write: Promise<void> = store.put(key("ada", "widgets"), { n: 1 });
        release();
        await write;
        expect(await store.keys()).toEqual([]);
    });
});

interface Memory extends SavedCopyStore {
    data: Map<string, unknown>;
}
function memory(entries: string[]): Memory {
    const data: Map<string, unknown> = new Map(entries.map((k: string) => [k, { openedAt: 1 }]));
    return {
        build: "b",
        data,
        get: async (k: string) => data.get(k),
        put: async (k: string, v: unknown) => void data.set(k, v),
        delete: async (k: string) => void data.delete(k),
        keys: async () => [...data.keys()],
        clear: async () => data.clear(),
    };
}
const copies = (): Memory => memory([key("ada", "widgets"), key("ada", "gadgets"), key("bob", "widgets")]);

function rig(saved: SavedCopyStore | undefined, people: SavedCopyStore | undefined, framed: boolean) {
    const assign = vi.fn();
    const reload = vi.fn();
    const deps: WebSignInDeps = {
        settings,
        returnUrl: RETURN,
        win: { location: { href: RETURN, assign, reload }, history: { replaceState: vi.fn() } },
        local: window.localStorage,
        session: window.sessionStorage,
        fetch: vi.fn() as unknown as typeof fetch,
        locks: null,
        keepFragment: framed,
        saved,
        people,
    };
    return { deps, assign, reload };
}

describe("Sign out removes every copy of people and teams before the page reloads (265:G27)", () => {
    it.each([
        ["the standalone web view", false],
        ["the web view framed in the Raiden tab", true],
    ])("leaves zero people entries for any person in %s, with the Grooming copies", async (_name, framed) => {
        const saved = copies();
        const people = copies();
        let seen: number = -1;
        const r = rig(saved, people, framed);
        r.assign.mockImplementation(() => void (seen = people.data.size));
        r.reload.mockImplementation(() => void (seen = people.data.size));
        await webSignInPort(r.deps).signOut!();
        expect(people.data.size).toBe(0);
        expect(saved.data.size).toBe(0);
        expect(seen).toBe(0);
    });

    it("still signs out and clears the Grooming copies when clearing the people copies fails", async () => {
        const saved = copies();
        const people = copies();
        people.clear = async () => {
            throw new Error("blocked");
        };
        const r = rig(saved, people, false);
        await webSignInPort(r.deps).signOut!();
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        expect(saved.data.size).toBe(0);
    });

    it("clears the people copies when a renewal is refused", async () => {
        localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "ada", refreshToken: "rt", expiresAt: 1 }));
        const people = copies();
        const client = createGitHubClient({
            settings,
            records: webRecordStore(localStorage, copies(), people),
            fetch: (async () => new Response(JSON.stringify({ error: "bad" }), { status: 400 })) as unknown as typeof fetch,
        });
        await client.request({ to: "github", path: "/user" } as never);
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        expect(people.data.size).toBe(0);
    });

    it("keeps the copies when a renewal succeeds", async () => {
        const people = copies();
        await webRecordStore(localStorage, undefined, people).set({ accessToken: "new", login: "ada" });
        expect(people.data.size).toBe(3);
    });

    it("clears any copy left behind at a start with no stored sign-in, and keeps it while one is stored", async () => {
        const people = copies();
        await sweepSavedCopies(rig(undefined, people, false).deps);
        expect(people.data.size).toBe(3);
        localStorage.removeItem(RECORD_KEY);
        await sweepSavedCopies(rig(undefined, people, false).deps);
        expect(people.data.size).toBe(0);
    });

    it("clears them when only the people store is present and the Grooming one fails", async () => {
        localStorage.removeItem(RECORD_KEY);
        const saved = copies();
        saved.clear = async () => {
            throw new Error("blocked");
        };
        const people = copies();
        await sweepSavedCopies(rig(saved, people, false).deps);
        expect(people.data.size).toBe(0);
    });
});
