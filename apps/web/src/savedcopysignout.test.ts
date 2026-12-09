// @vitest-environment jsdom
// Saved Grooming copies live and die with the stored sign-in (epic #253, story #256, D8, D9).
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedCopyStore } from "@raiden/app";
import { createGitHubClient } from "@raiden/shared";
import { webSavedCopies } from "./savedcopy.ts";
import { RECORD_KEY, sweepSavedCopies, webRecordStore, webSignInPort, type WebSignInDeps } from "./signin.ts";

const RETURN: string = "https://raiden.team.example/app/";
const settings = { clientId: "Iv1.x", backendUrl: "https://api.team.example" };
const key = (login: string, name: string): string => JSON.stringify([login, "acme", name, `https://github.com/acme/${name}`]);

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
const full = (): Memory => memory([key("ada", "widgets"), key("ada", "gadgets"), key("bob", "widgets")]);

function rig(saved: SavedCopyStore | undefined, keepFragment: boolean, seen?: { entries: number }) {
    const assign = vi.fn(() => {
        if (seen && saved) {
            void saved.keys().then((k: string[]) => (seen.entries = k.length));
        }
    });
    const reload = vi.fn();
    const deps: WebSignInDeps = {
        settings,
        returnUrl: RETURN,
        win: { location: { href: RETURN, assign, reload }, history: { replaceState: vi.fn() } },
        local: window.localStorage,
        session: window.sessionStorage,
        fetch: vi.fn() as unknown as typeof fetch,
        locks: null,
        keepFragment,
        saved,
    };
    return { deps, assign, reload };
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "ada" }));
});

describe("Sign out empties every saved copy (253:G15)", () => {
    it.each([
        ["the standalone web view", false],
        ["the web view framed in the Raiden tab", true],
    ])("leaves zero entries for any person in %s, before the page reloads", async (_name: string, framed: boolean) => {
        const saved = full();
        const r = rig(saved, framed);
        await webSignInPort(r.deps).signOut!();
        expect(saved.data.size).toBe(0);
        expect(r.assign.mock.calls.length + r.reload.mock.calls.length).toBe(1);
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
    });

    it("clears under the sign-in lock, before the reload, and still signs out when clearing fails", async () => {
        const saved = full();
        saved.clear = async () => {
            throw new Error("blocked");
        };
        const order: string[] = [];
        const r = rig(saved, false);
        r.deps.locks = { request: async (name: string, run: () => Promise<unknown>) => (order.push(name), run()) } as never;
        r.assign.mockImplementation(() => void order.push("reload"));
        await webSignInPort(r.deps).signOut!();
        expect(order).toEqual(["raiden:signin-refresh", "reload"]);
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
    });
});

describe("a refused renewal empties every saved copy (253:G16)", () => {
    it("removes the sign-in and the copies together when the renewal is refused", async () => {
        localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "ada", refreshToken: "rt", expiresAt: 1 }));
        const saved = full();
        const client = createGitHubClient({
            settings,
            records: webRecordStore(localStorage, saved),
            fetch: (async () => new Response(JSON.stringify({ error: "bad" }), { status: 400 })) as unknown as typeof fetch,
        });
        const result = await client.request({ to: "github", path: "/user" } as never);
        expect(result.ok).toBe(false);
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        expect(saved.data.size).toBe(0);
    });

    it("removes them when the token has no refresh token to renew with", async () => {
        localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: "ada", expiresAt: 1 }));
        const saved = full();
        const client = createGitHubClient({ settings, records: webRecordStore(localStorage, saved), fetch: vi.fn() as never });
        await client.request({ to: "github", path: "/user" } as never);
        expect(saved.data.size).toBe(0);
    });

    it("keeps them when a renewal succeeds", async () => {
        const saved = full();
        await webRecordStore(localStorage, saved).set({ accessToken: "new", login: "ada" });
        expect(saved.data.size).toBe(3);
    });
});

describe("a start with no sign-in empties leftover copies (253:G17)", () => {
    it("clears them once startup finishes", async () => {
        localStorage.removeItem(RECORD_KEY);
        const saved = full();
        await sweepSavedCopies(rig(saved, false).deps);
        expect(saved.data.size).toBe(0);
    });

    it("keeps them while a sign-in is stored, and does nothing without a store", async () => {
        const saved = full();
        await sweepSavedCopies(rig(saved, false).deps);
        expect(saved.data.size).toBe(3);
        localStorage.removeItem(RECORD_KEY);
        await expect(sweepSavedCopies(rig(undefined, false).deps)).resolves.toBeUndefined();
    });

    it("works as today when storage fails", async () => {
        localStorage.removeItem(RECORD_KEY);
        const saved = full();
        saved.clear = async () => {
            throw new Error("blocked");
        };
        await expect(sweepSavedCopies(rig(saved, false).deps)).resolves.toBeUndefined();
    });
});

// The smallest browser database the web store needs: one table, get, put, delete, clear and keys.
function fakeDatabase(): IDBFactory {
    const table: Map<string, unknown> = new Map();
    const done = (tx: Record<string, unknown>): void => void queueMicrotask(() => (tx.oncomplete as () => void)());
    const request = <T>(value: T): IDBRequest<T> => ({ result: value }) as IDBRequest<T>;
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
    return {
        open: () => {
            const req: Record<string, unknown> = { result: db };
            queueMicrotask(() => {
                (req.onupgradeneeded as () => void)();
                (req.onsuccess as () => void)();
            });
            return req;
        },
    } as unknown as IDBFactory;
}

describe("a copy is written only while the stored sign-in names its person, under the lock (253:G18)", () => {
    const guarded = (locks: unknown) =>
        webSavedCopies("b", fakeDatabase(), { records: webRecordStore(localStorage), locks: locks as never });

    it("writes for the signed-in person and drops a write for anyone else", async () => {
        const store = guarded(null);
        await store.put(key("ada", "widgets"), { n: 1 });
        await store.put(key("bob", "widgets"), { n: 2 });
        expect(await store.keys()).toEqual([key("ada", "widgets")]);
    });

    it("lands a write exactly when the stored sign-in names the entry's person, for any mix of people (253:G18)", async () => {
        let x: number = 29;
        const rand = (): number => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
        const people: string[] = ["ada", "bob", "carol"];
        for (let round = 0; round < 40; round++) {
            const signedIn: string | null = rand() < 0.25 ? null : people[Math.floor(rand() * 2)]!;
            if (signedIn === null) {
                localStorage.removeItem(RECORD_KEY);
            } else {
                localStorage.setItem(RECORD_KEY, JSON.stringify({ accessToken: "at", login: signedIn }));
            }
            const store = guarded(null);
            const writer: string = people[Math.floor(rand() * people.length)]!;
            const name: string = `r${round}`;
            await store.put(key(writer, name), { n: round });
            expect((await store.keys()).includes(key(writer, name))).toBe(signedIn === writer);
        }
    });

    it("drops every write once the sign-in is gone", async () => {
        const store = guarded(null);
        localStorage.removeItem(RECORD_KEY);
        await store.put(key("ada", "widgets"), { n: 1 });
        expect(await store.keys()).toEqual([]);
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

    it("clears every entry in place", async () => {
        const store = guarded(null);
        await store.put(key("ada", "widgets"), { n: 1 });
        await store.clear();
        expect(await store.keys()).toEqual([]);
    });
});

describe("Sign out stays as it was (253:G22)", () => {
    it("sends no request, and a renewal queued behind it never writes a sign-in back", async () => {
        const saved = full();
        const r = rig(saved, false);
        await webSignInPort(r.deps).signOut!();
        expect(r.deps.fetch).not.toHaveBeenCalled();
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        const client = createGitHubClient({
            settings,
            records: webRecordStore(localStorage, saved),
            now: () => 10,
            fetch: vi.fn(async () => Response.json({ access_token: "new", expires_in: 28_800, refresh_token: "rt2", login: "ada" })) as unknown as typeof fetch,
        });
        expect(await client.status()).toBeNull();
        expect(localStorage.getItem(RECORD_KEY)).toBeNull();
        expect(saved.data.size).toBe(0);
    });
});
