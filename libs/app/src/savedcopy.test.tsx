// @vitest-environment jsdom
// The saved Grooming copy (epic #253, story #254): the last fresh answers of each person and
// repository, kept in the host's browser database and shown at once on the next visit.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import type { GitHubGateway } from "./gateway.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import { MOVE_PATH } from "./moves.ts";
import { clearGroomingCache, type StateOk, type SyncOk } from "./groomingcache.ts";
import { MAX_COPIES, readSaved, removeSaved, savedKey, writeSaved, type SavedCopyStore } from "./savedcopy.ts";
import { dragOnto } from "./testing/drag.ts";
import { currentSprint, localToday } from "./progress.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const sprint = (id: string): Record<string, unknown> => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start: "2026-10-05", end: "2026-10-18", origin: "github" });
const issues = (title: string): FakeIssue[] => [
    { n: 1, title, sprints: [["P", "F", "a"]] },
    { n: 3, title: "Loose" },
];
const backend = (title: string, goals: Record<string, string> = {}): FakeGitHub =>
    fakeGitHub({ issues: issues(title), sync: { source: { project: "P", field: "F" }, sprints: [sprint("a")], milestones: [], goals, mayEdit: true } });

// A store that keeps what it is given the way a browser database does: by structured copy.
interface Memory extends SavedCopyStore {
    data: Map<string, unknown>;
    puts: number;
    broken: boolean;
}
function memory(build: string = "build-1", data: Map<string, unknown> = new Map()): Memory {
    const gate = (): void => {
        if (store.broken) {
            throw new Error("storage blocked");
        }
    };
    const store: Memory = {
        build,
        data,
        puts: 0,
        broken: false,
        async get(key: string): Promise<unknown> {
            gate();
            return data.has(key) ? structuredClone(data.get(key)) : undefined;
        },
        async put(key: string, value: unknown): Promise<void> {
            gate();
            store.puts += 1;
            data.set(key, structuredClone(value));
        },
        async delete(key: string): Promise<void> {
            gate();
            data.delete(key);
        },
        async keys(): Promise<string[]> {
            gate();
            return [...data.keys()];
        },
        async clear(): Promise<void> {
            gate();
            data.clear();
        },
    };
    return store;
}

const sync = (goal: string = "g"): SyncOk => ({
    ok: true,
    backlogProject: "P",
    source: { project: "P", field: "F" },
    sprints: [sprint("a")],
    milestones: [],
    goals: { a: goal },
    objectives: {},
    objectiveLimit: 3,
    orders: new Map([["a", ["x"]]]),
    mayEdit: true,
    current: sprint("a"),
}) as unknown as SyncOk;
const state = (title: string = "t"): StateOk => ({ ok: true, issues: [{ id: "i1", title }], hidden: 0 }) as unknown as StateOk;

// A seeded generator, so a failing property run can be repeated.
function random(seed: number): () => number {
    let x: number = seed;
    return (): number => {
        x = (x * 1664525 + 1013904223) % 4294967296;
        return x / 4294967296;
    };
}
const repoNamed = (n: number): Repo => ({ owner: "acme", name: `r${n}`, url: `https://github.com/acme/r${n}` });

describe("the saved copy store policy", () => {
    it("never returns a copy written for another person or repository (253:G2)", async () => {
        const rand = random(7);
        for (let round = 0; round < 40; round++) {
            const store = memory();
            const writer: string = `p${Math.floor(rand() * 3)}`;
            const repo: Repo = repoNamed(Math.floor(rand() * 3));
            await writeSaved(store, writer, repo, { sync: sync(), state: state() }, 1);
            for (const login of ["p0", "p1", "p2"]) {
                for (let r = 0; r < 3; r++) {
                    const found = await readSaved(store, login, repoNamed(r), 2);
                    expect(found !== null).toBe(login === writer && repoNamed(r).name === repo.name);
                }
            }
        }
    });

    it("keeps no progress value in a copy and finds the current sprint again (253:G3)", async () => {
        const store = memory();
        await writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1);
        const entry = store.data.get(savedKey("ada", WIDGETS)) as Record<string, unknown>;
        expect(Object.keys(entry).sort()).toEqual(["build", "login", "mayEdit", "openedAt", "repo", "state", "sync"]);
        expect(JSON.stringify([...store.data.values()])).not.toMatch(/progress/i);
        expect(((entry.sync as SyncOk).current)).toBeNull();
        const read = await readSaved(store, "ada", WIDGETS, 2);
        expect(read!.sync.orders.get("a")).toEqual(["x"]);
    });

    it("stores neither onRaiden nor ownerUser, and returns neither as a fact (291:G23)", async () => {
        const store = memory();
        const fresh: SyncOk = { ...sync(), onRaiden: true, ownerUser: true } as SyncOk;
        await writeSaved(store, "ada", WIDGETS, { sync: fresh, state: state() }, 1);
        const entry = store.data.get(savedKey("ada", WIDGETS)) as { sync: Record<string, unknown> };
        expect("onRaiden" in entry.sync).toBe(false);
        expect("ownerUser" in entry.sync).toBe(false);
        expect(JSON.stringify([...store.data.values()])).not.toMatch(/onRaiden|ownerUser/);
        const read = await readSaved(store, "ada", WIDGETS, 2);
        expect(read!.sync.onRaiden).toBe(false);
        expect(read!.sync.ownerUser).toBe(false);
    });

    it("drops the choice from an older stored entry when it is read, and writes it back without (291:G23)", async () => {
        const store = memory();
        await writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1);
        const key: string = savedKey("ada", WIDGETS);
        const old = store.data.get(key) as { sync: Record<string, unknown> };
        old.sync.onRaiden = true;
        old.sync.ownerUser = true;
        const read = await readSaved(store, "ada", WIDGETS, 2);
        expect(read!.sync.onRaiden).toBe(false);
        expect(read!.sync.ownerUser).toBe(false);
        expect(JSON.stringify(store.data.get(key))).not.toMatch(/onRaiden|ownerUser/);
    });

    it("never draws a current sprint or progress value from a copy, whatever the saved sprints (253:G3)", async () => {
        const rand = random(19);
        const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
        for (let round = 0; round < 30; round++) {
            const store = memory();
            const sprints = Array.from({ length: 1 + Math.floor(rand() * 4) }, (_: unknown, i: number) => {
                const from: number = Math.floor(rand() * 40) - 20;
                return { ...sprint(`s${round}-${i}`), start: day(from), end: day(from + 13) };
            });
            const stale = { ...sprint("gone"), start: "2020-01-01", end: "2020-01-14" };
            const fresh: SyncOk = { ...sync(), sprints, current: stale } as unknown as SyncOk;
            await writeSaved(store, "ada", WIDGETS, { sync: fresh, state: state() }, round + 1);
            const entry = store.data.get(savedKey("ada", WIDGETS)) as Record<string, unknown> & { sync: SyncOk };
            expect(entry.sync.current).toBeNull();
            expect(JSON.stringify([...store.data.values()])).not.toMatch(/progress/i);
            const read = await readSaved(store, "ada", WIDGETS, round + 2);
            expect(read!.sync.current).toEqual(currentSprint(read!.sync.sprints, localToday()));
            expect(read!.sync.current?.id).not.toBe("gone");
        }
    });

    it("deletes a copy of another build or one that cannot be read, and loads as on a first visit (253:G4)", async () => {
        const rand = random(11);
        const bad: unknown[] = [null, 5, "text", {}, { build: "build-1" }, { build: "build-1", openedAt: 1, mayEdit: true, login: "ada", sync: {}, state: {} }];
        for (let round = 0; round < 30; round++) {
            const store = memory("build-1");
            await writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1);
            const key: string = savedKey("ada", WIDGETS);
            if (rand() < 0.5) {
                store.data.set(key, { ...(store.data.get(key) as object), build: `build-${2 + Math.floor(rand() * 5)}` });
            } else {
                store.data.set(key, bad[Math.floor(rand() * bad.length)]);
            }
            expect(await readSaved(store, "ada", WIDGETS, 2)).toBeNull();
            expect(store.data.has(key)).toBe(false);
        }
    });

    it("treats a missing, blocked or full store as no saved copy (253:G5)", async () => {
        const store = memory();
        store.broken = true;
        await expect(writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1)).resolves.toBeUndefined();
        await expect(readSaved(store, "ada", WIDGETS, 1)).resolves.toBeNull();
        await expect(removeSaved(store, "ada", WIDGETS)).resolves.toBeUndefined();
    });

    it("holds no sign-in data and at most five copies, dropping the least recently opened first (253:G14)", async () => {
        const rand = random(3);
        for (let round = 0; round < 25; round++) {
            const store = memory();
            const opened: Map<number, number> = new Map();
            let clock: number = 1;
            for (let step = 0; step < 14; step++) {
                const n: number = Math.floor(rand() * 8);
                clock += 1;
                if (rand() < 0.5 || !opened.has(n)) {
                    await writeSaved(store, "ada", repoNamed(n), { sync: sync(), state: state() }, clock);
                    opened.set(n, clock);
                } else if ((await readSaved(store, "ada", repoNamed(n), clock)) !== null) {
                    opened.set(n, clock);
                }
                const kept: number[] = [...opened.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_COPIES).map(([r]) => r);
                for (const r of [...opened.keys()]) {
                    if (!kept.includes(r)) {
                        opened.delete(r);
                    }
                }
                expect(store.data.size).toBeLessThanOrEqual(MAX_COPIES);
                expect([...store.data.keys()].sort()).toEqual(kept.map((r) => savedKey("ada", repoNamed(r))).sort());
            }
            expect(JSON.stringify([...store.data.values()])).not.toMatch(/token|expiry|refresh/i);
        }
    });

    it("removes the copy of a repository that GitHub refused (253:G13)", async () => {
        const store = memory();
        await writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1);
        await writeSaved(store, "ada", GADGETS, { sync: sync(), state: state() }, 2);
        await removeSaved(store, "ada", WIDGETS);
        expect([...store.data.keys()]).toEqual([savedKey("ada", GADGETS)]);
    });

    it("never writes back or returns a copy GitHub refused while it was being read (253:G13)", async () => {
        for (const during of ["get", "put"] as const) {
            const store = memory();
            await writeSaved(store, "ada", WIDGETS, { sync: sync(), state: state() }, 1);
            const step = store[during].bind(store) as (key: string, value?: unknown) => Promise<unknown>;
            let refused: boolean = false;
            store[during] = (async (key: string, value?: unknown): Promise<unknown> => {
                if (!refused) {
                    refused = true;
                    await removeSaved(store, "ada", WIDGETS);
                }
                return step(key, value);
            }) as never;
            expect(await readSaved(store, "ada", WIDGETS, 9)).toBeNull();
            expect(store.data.has(savedKey("ada", WIDGETS))).toBe(false);
        }
    });
});

// A gateway in front of a fake. While held, each read is answered only on release.
function remote(first: FakeGitHub) {
    const flags = { backing: first, hold: null as Promise<void> | null, release: (): void => undefined, refuse: false, failSync: false };
    const gateway: GitHubGateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (flags.failSync && request.to === "backend" && request.path === SYNC_PATH) {
                return { ok: false, kind: "network" } as GitHubResult;
            }
            if (flags.refuse && request.to !== "backend") {
                return { ok: false, kind: "permission" } as GitHubResult;
            }
            if (request.to === "backend" && request.path === MOVE_PATH) {
                return flags.backing.request(request);
            }
            const answer: Promise<GitHubResult> = flags.backing.request(request);
            if (flags.hold !== null) {
                await flags.hold;
            }
            return answer;
        },
    };
    return {
        gateway,
        flags,
        use: (next: FakeGitHub): void => void (flags.backing = next),
        hold: (): void => void (flags.hold = new Promise<void>((resolve) => (flags.release = resolve))),
        release: (): void => {
            flags.release();
            flags.hold = null;
        },
    };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}
beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
});

// A visit after a reload: nothing of the last visit is left in page memory, only the saved copy.
async function visit(gateway: GitHubGateway, saved: SavedCopyStore | undefined, o: { login?: string; repo?: Repo } = {}): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    clearGroomingCache();
    const login: string = o.login ?? "ada";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            saved,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(o.repo ?? WIDGETS),
        });
    });
    await settle();
}
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const titles = (): string => $$(".rd-lb-row .rd-ref__title").map((e) => e.textContent).join("|");
const notes = (): string => $$(".rd-bands__tools [role=status]").map((e) => e.textContent).join(" ");
const loadingText = (): string => root.querySelector(".rd-lb-status")?.textContent ?? "";
const goalOfA = (): string =>
    root.querySelector<HTMLTextAreaElement>('textarea[aria-label="Sprint goal for Sprint a"]')?.value ?? root.querySelector(".rd-band[data-sprint=\"a\"] .rd-band__goal")?.textContent ?? "";

describe("the page with a saved copy", () => {
    it("shows the saved lists before any read of this visit finishes and marks them as refreshing (253:G1, 253:G8)", async () => {
        const server = remote(backend("Old title", { a: "Old goal" }));
        const saved = memory();
        await visit(server.gateway, saved);
        expect(titles()).toContain("Old title");
        expect(saved.data.size).toBe(1);

        server.use(backend("New title", { a: "New goal" }));
        server.hold();
        await visit(server.gateway, saved);
        expect(titles()).toContain("Old title");
        expect(goalOfA()).toBe("Old goal");
        expect(loadingText()).toBe("");
        expect(notes()).toContain("Refreshing");
        server.release();
    });

    it("replaces the saved lists with the fresh ones in one update, with no loading state between (253:G7)", async () => {
        const server = remote(backend("Old title"));
        const saved = memory();
        await visit(server.gateway, saved);
        server.use(backend("New title"));
        server.hold();
        await visit(server.gateway, saved);
        const seen: string[] = [];
        const watch = new MutationObserver(() => seen.push(`${loadingText()}#${titles()}`));
        watch.observe(root, { childList: true, subtree: true, characterData: true });
        server.release();
        await settle();
        watch.disconnect();
        expect(titles()).toContain("New title");
        expect(seen.filter((s) => s.startsWith("Loading"))).toEqual([]);
        expect(seen.filter((s) => /Old title/.test(s) && /New title/.test(s))).toEqual([]);
        expect(notes()).not.toContain("Refreshing");
    });

    it("never shows a copy of another repository or person, also on the first render (253:G2)", async () => {
        const server = remote(backend("Secret title"));
        const saved = memory();
        await visit(server.gateway, saved);
        for (const other of [{ repo: GADGETS }, { login: "grace" }]) {
            server.hold();
            await visit(server.gateway, saved, other);
            expect($$(".rd-lb-row")).toHaveLength(0);
            expect(loadingText()).toContain("Loading");
            server.release();
            await settle();
        }
    });

    it("loads as on a first visit when the copy came from another build (253:G4)", async () => {
        const server = remote(backend("Old title"));
        const first = memory("build-1");
        await visit(server.gateway, first);
        const next = memory("build-2", first.data);
        server.hold();
        await visit(server.gateway, next);
        expect($$(".rd-lb-row")).toHaveLength(0);
        expect(loadingText()).toContain("Loading");
        expect(next.data.size).toBe(0);
        server.release();
        await settle();
        expect(titles()).toContain("Old title");
    });

    it("loads and works as today when browser storage fails (253:G5, 253:G19)", async () => {
        const server = remote(backend("Plain title"));
        const saved = memory();
        saved.broken = true;
        server.hold();
        await visit(server.gateway, saved);
        expect(loadingText()).toContain("Loading");
        server.release();
        await settle();
        expect(titles()).toContain("Plain title");
        const without = remote(backend("Plain title"));
        await visit(without.gateway, undefined);
        expect(titles()).toContain("Plain title");
    });

    it("saves only a complete fresh set, once, and not after a move when a GitHub project supplies sprints (253:G6)", async () => {
        const server = remote(backend("Old title"));
        const saved = memory();
        server.flags.failSync = true;
        await visit(server.gateway, saved);
        expect(saved.puts).toBe(0);

        server.flags.failSync = false;
        server.hold();
        await visit(server.gateway, saved);
        expect(saved.puts).toBe(0);
        server.release();
        await settle();
        expect(saved.puts).toBe(1);
        const before: string = JSON.stringify([...saved.data.entries()]);

        const loose = root.querySelector<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        const bandA = root.querySelector<HTMLElement>('.rd-band[data-sprint="a"]')!;
        await dragOnto(loose, bandA, settle);
        expect(saved.puts).toBe(1);
        expect(JSON.stringify([...saved.data.entries()])).toBe(before);
    });

    describe("when Raiden's own records hold the sprints", () => {
        const own = (): ReturnType<typeof remote> =>
            remote(
                fakeGitHub({
                    issues: [{ n: 1, title: "One" }, { n: 3, title: "Loose" }],
                    sync: {
                        source: null, onRaiden: true, ownerUser: true, mayEdit: true, milestones: [],
                        sprints: ["r", "s"].map((x) => ({ id: `raiden:${x}`, field: "", iteration: "", name: x, start: "2026-10-05", end: "2026-10-18", origin: "raiden" })),
                        assignments: { [idOf("acme/widgets", 1)]: "raiden:r" },
                    } as never,
                }),
            );
        const rowsOf = (id: string): (string | undefined)[] => $$<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-lb-row`).map((e) => e.dataset.num);
        const drop = async (num: number, id: string): Promise<void> => {
            await dragOnto(root.querySelector<HTMLElement>(`.rd-lb-row[data-num="${num}"]`)!, root.querySelector<HTMLElement>(`.rd-band[data-sprint="${id}"]`)!, settle);
        };

        it("shows moved issues in their sprints at once after a reload, before and after the refresh", async () => {
            const server = own();
            const saved = memory();
            await visit(server.gateway, saved);
            await drop(3, "raiden:s");
            await drop(1, "raiden:s");
            server.hold();
            await visit(server.gateway, saved);
            expect(notes()).toContain("Refreshing");
            expect(rowsOf("raiden:r")).toEqual([]);
            expect(rowsOf("raiden:s")).toEqual(["1", "3"]);
            server.release();
            await settle();
            expect(notes()).not.toContain("Refreshing");
            expect(rowsOf("raiden:s")).toEqual(["1", "3"]);
        });

        it("keeps moved issues in their sprint when the refresh after a reload fails", async () => {
            const server = own();
            const saved = memory();
            await visit(server.gateway, saved);
            await drop(3, "raiden:s");
            server.flags.failSync = true;
            await visit(server.gateway, saved);
            expect(notes()).toContain("The refresh failed");
            expect(rowsOf("raiden:s")).toEqual(["3"]);
        });

        it("does not save a move the backend refused", async () => {
            const server = own();
            const saved = memory();
            await visit(server.gateway, saved);
            const real = server.flags.backing.request.bind(server.flags.backing);
            server.flags.backing.request = async (r: GitHubRequest): Promise<GitHubResult> => (r.path === MOVE_PATH ? ({ ok: false, kind: "network" } as GitHubResult) : real(r));
            await drop(3, "raiden:s");
            server.flags.failSync = true;
            await visit(server.gateway, saved);
            expect(rowsOf("raiden:s")).toEqual([]);
        });
    });

    it("keeps the lists, names the cause, keeps edits off and offers Try again when a refresh fails for a passing cause (253:G12)", async () => {
        const server = remote(backend("Old title"));
        const saved = memory();
        await visit(server.gateway, saved);
        const writes: string[] = [];
        const spy: GitHubGateway = {
            async request(request: GitHubRequest): Promise<GitHubResult> {
                if (request.to === "backend" && request.path === MOVE_PATH) {
                    writes.push(request.path);
                }
                return server.gateway.request(request);
            },
        };
        server.use(backend("New title"));
        server.flags.failSync = true;
        await visit(spy, saved);
        expect(titles()).toContain("Old title");
        expect(notes()).toContain("The refresh failed");
        expect(notes()).toContain("backend is not available");
        const loose = root.querySelector<HTMLElement>('.rd-lb-row[data-num="3"]')!;
        const bandA = root.querySelector<HTMLElement>('.rd-band[data-sprint="a"]')!;
        await dragOnto(loose, bandA, settle);
        expect(writes).toEqual([]);
        const retry: HTMLButtonElement = $$<HTMLButtonElement>(".rd-bands__tools button").find((b) => b.textContent === "Try again")!;

        server.flags.failSync = false;
        await act(async () => retry.click());
        await settle();
        expect(titles()).toContain("New title");
        expect(notes()).not.toContain("The refresh failed");
        expect(saved.data.size).toBe(1);
    });

    it("removes the lists and the saved copy when GitHub refuses access (253:G13)", async () => {
        const server = remote(backend("Old title"));
        const saved = memory();
        await visit(server.gateway, saved);
        expect(saved.data.size).toBe(1);

        server.flags.refuse = true;
        await visit(server.gateway, saved);
        expect(saved.data.size).toBe(0);
        expect($$(".rd-lb-row")).toHaveLength(0);
        expect(titles()).not.toContain("Old title");
        expect(root.querySelector(".rd-lb-failed")).not.toBeNull();
        expect(notes()).not.toContain("The refresh failed");
    });

    it("sends no issue title to the backend (253:G21)", async () => {
        const server = remote(backend("Private title"));
        const sent: string[] = [];
        const spy: GitHubGateway = {
            async request(request: GitHubRequest): Promise<GitHubResult> {
                if (request.to === "backend") {
                    sent.push(JSON.stringify(request));
                }
                return server.gateway.request(request);
            },
        };
        await visit(spy, memory());
        await visit(spy, memory(), {});
        expect(sent.join("")).not.toContain("Private title");
    });
});

// The saved copy holds no Raiden Project choice (epic #291, D8, G23): the page takes it from the
// shell's choice read, and shows nothing that depends on it until that read answers.
describe("the saved copy and the Raiden Project choice", () => {
    const RAIDEN_SPRINT = { id: "raiden:r", field: "", iteration: "", name: "Old", start: "2026-10-01", end: "2026-10-14", origin: "raiden" };
    const project = (extra: Record<string, unknown> = {}): FakeGitHub =>
        fakeGitHub({
            issues: [{ n: 1, title: "One" }, { n: 3, title: "Loose" }],
            sync: { source: null, sprints: [RAIDEN_SPRINT], milestones: [], mayEdit: true, ownerUser: false, ...extra } as never,
        });
    // Holds the sync, and the choice read too when asked, so only the saved copy is on the page.
    function held(backing: FakeGitHub, holdChoice: boolean, failChoice: boolean = false): GitHubGateway {
        const never: Promise<void> = new Promise<void>(() => undefined);
        return {
            async request(request: GitHubRequest): Promise<GitHubResult> {
                if (request.to === "backend" && request.path === SYNC_PATH) {
                    await never;
                }
                if (request.to === "backend" && request.path === "/grooming/choice") {
                    if (holdChoice) {
                        await never;
                    }
                    if (failChoice) {
                        return { ok: false, kind: "network" } as GitHubResult;
                    }
                }
                return backing.request(request);
            },
        };
    }
    const warning = (): HTMLElement | null => root.querySelector<HTMLElement>(".rd-bands__sync-warning");
    const marks = (): string[] => $$<HTMLElement>(".rd-lb-flag").map((e) => e.textContent ?? "");
    const progressBars = (): number => $$(".rd-band__progress").length;
    const GITHUB = { source: { project: "P", field: "F" }, sprints: [sprint("a"), RAIDEN_SPRINT], assignments: { [idOf("acme/widgets", 1)]: "raiden:r" } };
    const withGitHub = (): FakeGitHub =>
        fakeGitHub({
            issues: [{ n: 1, title: "One" }, { n: 3, title: "Loose" }],
            sync: { ...GITHUB, milestones: [], mayEdit: true, ownerUser: false } as never,
        });

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date(2026, 9, 7, 12, 0, 0));
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows no banner from the saved copy, whatever the choice read says, until the fresh sync answers (291:G23)", async () => {
        const saved = memory();
        await visit(remote(project()).gateway, saved);
        expect(warning()).not.toBeNull();
        expect(JSON.stringify([...saved.data.values()])).not.toMatch(/onRaiden|ownerUser/);

        await visit(held(project(), true), saved);
        expect(titles()).toContain("One");
        expect(warning()).toBeNull();

        await visit(held(project(), true, true), saved);
        expect(warning()).toBeNull();

        await visit(held(project(), false), saved);
        expect(titles()).toContain("One");
        expect(warning()).toBeNull();

        await visit(remote(project()).gateway, saved);
        expect(warning()?.textContent).toContain("GitHub iteration updates are unavailable.");
    });

    it("never shows a personal repository's banner without its button from the saved copy (291:G23)", async () => {
        const saved = memory();
        await visit(remote(project({ ownerUser: true })).gateway, saved);
        expect(warning()?.querySelector("button")).not.toBeNull();

        await visit(held(project({ ownerUser: true }), false), saved);
        expect(titles()).toContain("One");
        expect(warning()).toBeNull();
    });

    it("shows no banner from the saved copy when the choice reads on (291:G23)", async () => {
        const saved = memory();
        await visit(remote(project()).gateway, saved);
        expect(warning()).not.toBeNull();
        await visit(held(project({ onRaiden: true }), false), saved);
        expect(titles()).toContain("One");
        expect(warning()).toBeNull();
    });

    it("shows no GitHub comparison mark and no progress while the choice is unknown, and the marks once it reads off (291:G23)", async () => {
        const saved = memory();
        await visit(remote(withGitHub()).gateway, saved);
        expect(marks()).toEqual(["In GitHub: no sprint"]);

        await visit(held(withGitHub(), true), saved);
        expect(titles()).toContain("One");
        expect(marks()).toEqual([]);
        expect(progressBars()).toBe(0);

        await visit(held(withGitHub(), false), saved);
        expect(marks()).toEqual(["In GitHub: no sprint"]);
    });

    it("shows no comparison mark from the saved copy when the choice reads on (291:G23)", async () => {
        const saved = memory();
        await visit(remote(withGitHub()).gateway, saved);
        const on: FakeGitHub = withGitHub();
        on.onRaiden = true;
        await visit(held(on, false), saved);
        expect(titles()).toContain("One");
        expect(marks()).toEqual([]);
    });
});
