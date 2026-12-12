// The copy of a repository's people and teams, kept in the lead's browser (epic #265, story #281).
import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SavedCopyStore } from "./savedcopy.ts";
import { freshness, loadPeople, peopleKey, PEOPLE_DAY, PEOPLE_EXPIRY, refreshPeople, type PeopleCopy } from "./peoplecopy.ts";

const ORG: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const PERSONAL: Repo = { owner: "ada", name: "toys", url: "https://github.com/ada/toys" };
const NOW: number = Date.UTC(2026, 11, 11);

interface Person {
    id: number;
    login: string;
    name: string | null;
}
interface Team {
    id: number;
    slug: string;
    name: string;
    repos: string[];
}
interface World {
    ownerType: "Organization" | "User";
    people: Person[];
    teams: Team[];
    // How GitHub answers the teams read.
    teamsRead?: "refused" | "http-refused" | "graphql-broken" | "fails-late";
    // The collaborators read fails on this page (1-based).
    peopleFailsOnPage?: number;
    // The per-team repository check, for the fallback.
    teamRepoFallbackFails?: boolean;
}

const people = (n: number, from: number = 1): Person[] => Array.from({ length: n }, (_, i) => ({ id: from + i, login: `user${from + i}`, name: i % 2 ? null : `User ${from + i}` }));
const team = (id: number, repos: string[] = ["acme/widgets"]): Team => ({ id, slug: `team-${id}`, name: `Team ${id}`, repos });

interface Rig {
    gateway: GitHubGateway;
    requests: GitHubRequest[];
    world: World;
    // Holds every answer until released, to test reads that overlap.
    hold?: Promise<void>;
}

function rig(world: World): Rig {
    const r = { requests: [], world } as unknown as Rig;
    const page = <T,>(all: T[], cursor: unknown): { nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor: string } } => {
        const from: number = typeof cursor === "string" ? Number(cursor) : 0;
        return { nodes: all.slice(from, from + 100), pageInfo: { hasNextPage: from + 100 < all.length, endCursor: String(from + 100) } };
    };
    r.gateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            r.requests.push(request);
            if (r.hold) {
                await r.hold;
            }
            const w: World = r.world;
            if (request.path !== "/graphql") {
                // The per-team fallback: the organization's teams, then one repository check per team.
                if (request.path === "/orgs/acme/teams") {
                    const from: number = (Number(request.query?.page ?? "1") - 1) * 100;
                    return { ok: true, status: 200, body: w.teams.slice(from, from + 100).map((t) => ({ id: t.id, slug: t.slug, name: t.name })) };
                }
                const m: RegExpMatchArray | null = request.path.match(/^\/orgs\/acme\/teams\/([^/]+)\/repos\/acme\/widgets$/);
                if (m && !w.teamRepoFallbackFails) {
                    const found: Team | undefined = w.teams.find((t) => t.slug === m[1]);
                    return found?.repos.includes("acme/widgets") ? { ok: true, status: 204, body: null } : { ok: false, kind: "permission" };
                }
                return { ok: false, kind: "other" };
            }
            const body = request.body as { query: string; variables: Record<string, unknown> };
            if (body.query.includes("mutation")) {
                return { ok: false, kind: "other" };
            }
            if (body.query.includes("collaborators")) {
                const n: number = Number(body.variables.cursor ?? 0) / 100 + 1;
                if (w.peopleFailsOnPage === n) {
                    return { ok: false, kind: "network" };
                }
                return { ok: true, status: 200, body: { data: { repository: { owner: { __typename: w.ownerType }, collaborators: (() => { const pg = page(w.people, body.variables.cursor); return { ...pg, nodes: pg.nodes.map((p) => ({ databaseId: p.id, login: p.login, name: p.name })) }; })() } } } };
            }
            // The teams read.
            if (w.teamsRead === "refused") {
                return { ok: true, status: 200, body: { data: { organization: null }, errors: [{ type: "FORBIDDEN", path: ["organization"] }] } };
            }
            if (w.teamsRead === "http-refused") {
                return { ok: false, kind: "permission" };
            }
            if (w.teamsRead === "graphql-broken") {
                return { ok: false, kind: "other" };
            }
            const n: number = Number(body.variables.cursor ?? 0) / 100 + 1;
            if (w.teamsRead === "fails-late" && n > 1) {
                return { ok: false, kind: "network" };
            }
            const teams = page(w.teams, body.variables.cursor);
            return {
                ok: true,
                status: 200,
                body: {
                    data: {
                        organization: {
                            teams: {
                                pageInfo: teams.pageInfo,
                                nodes: teams.nodes.map((t) => ({
                                    databaseId: t.id,
                                    slug: t.slug,
                                    name: t.name,
                                    repositories: { pageInfo: { hasNextPage: false }, nodes: t.repos.map((nameWithOwner) => ({ nameWithOwner })) },
                                })),
                            },
                        },
                    },
                },
            };
        },
    };
    return r;
}

function memory(): SavedCopyStore & { data: Map<string, unknown> } {
    const data: Map<string, unknown> = new Map();
    return {
        build: "release-1",
        data,
        get: async (k: string) => (data.has(k) ? structuredClone(data.get(k)) : undefined),
        put: async (k: string, v: unknown) => void data.set(k, structuredClone(v)),
        delete: async (k: string) => void data.delete(k),
        keys: async () => [...data.keys()],
        clear: async () => data.clear(),
    };
}

const world = (over: Partial<World> = {}): World => ({ ownerType: "Organization", people: people(3), teams: [team(10), team(11)], ...over });
const deps = (r: Rig, store: SavedCopyStore, now: number = NOW) => ({ store, gateway: r.gateway, now: () => now });
const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) {
        await Promise.resolve();
    }
};
const storedCopy = (store: ReturnType<typeof memory>, repo: Repo = ORG): PeopleCopy => store.data.get(peopleKey("ada", repo)) as PeopleCopy;
// Puts a copy of the given age in the store.
async function seed(store: SavedCopyStore, ageMs: number, over: Partial<PeopleCopy> = {}, repo: Repo = ORG): Promise<void> {
    await store.put(peopleKey("ada", repo), {
        v: 1,
        login: "ada",
        repo: peopleKey("ada", repo),
        readAt: NOW - ageMs,
        usedAt: NOW - ageMs,
        teamsMissing: false,
        entries: [{ kind: "person", id: 99, handle: "old", name: "Old Copy" }],
        ...over,
    });
}
const days = (n: number): number => n * PEOPLE_DAY;

describe("a repository owned by an organization lists every team with access and every person (story #281)", () => {
    it("reads every page of people and teams, keeps only teams with access, and gives each entry its kind, id, handle and name", async () => {
        const teams: Team[] = [...Array.from({ length: 130 }, (_, i) => team(100 + i, i % 2 ? ["acme/widgets", "acme/other"] : ["acme/other"])), team(7, ["acme/other", "acme/widgets"])];
        const r = rig(world({ people: people(250), teams }));
        const got = await loadPeople(deps(r, memory()), "ada", ORG);
        expect(got.ok).toBe(true);
        if (!got.ok) return;
        const persons = got.copy.entries.filter((e) => e.kind === "person");
        const withAccess = got.copy.entries.filter((e) => e.kind === "team");
        expect(persons).toHaveLength(250);
        expect(withAccess).toHaveLength(66);
        expect(persons[0]).toEqual({ kind: "person", id: 1, handle: "user1", name: "User 1" });
        expect(persons[1]).toEqual({ kind: "person", id: 2, handle: "user2", name: "" });
        expect(withAccess.find((e) => e.id === 7)).toEqual({ kind: "team", id: 7, handle: "acme/team-7", name: "Team 7" });
        expect(got.copy.teamsMissing).toBe(false);
    });

    it("falls back to a check of each team when the combined read does not work (R3)", async () => {
        const r = rig(world({ teamsRead: "graphql-broken", teams: [team(10), team(11, ["acme/other"])] }));
        const got = await loadPeople(deps(r, memory()), "ada", ORG);
        expect(got.ok && got.copy.entries.filter((e) => e.kind === "team").map((e) => e.id)).toEqual([10]);
        expect(r.requests.some((q) => q.path.startsWith("/orgs/acme/teams/"))).toBe(true);
    });

    it("fails the read, and saves nothing, when the fallback cannot answer", async () => {
        const store = memory();
        const r = rig(world({ teamsRead: "graphql-broken", teamRepoFallbackFails: true }));
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok).toBe(false);
        expect(store.data.size).toBe(0);
    });
});

describe("a repository owned by a personal account lists people only and sends no organization read (265:G22)", () => {
    it("sends no organization read and no read fails", async () => {
        const r = rig(world({ ownerType: "User", people: people(4), teams: [team(1)] }));
        const got = await loadPeople(deps(r, memory()), "ada", PERSONAL);
        expect(got.ok && got.copy.entries.every((e) => e.kind === "person")).toBe(true);
        expect(got.ok && got.copy.entries).toHaveLength(4);
        expect(got.ok && got.copy.teamsMissing).toBe(false);
        expect(r.requests.every((q) => q.path === "/graphql" && !JSON.stringify(q.body).includes("organization(") && !JSON.stringify(q.body).includes("teams("))).toBe(true);
    });

    it("holds for any number of people (property)", async () => {
        let x: number = 7;
        const rand = (): number => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
        for (let round = 0; round < 25; round++) {
            const n: number = Math.floor(rand() * 230);
            const r = rig(world({ ownerType: "User", people: people(n), teams: [team(1)] }));
            const got = await loadPeople(deps(r, memory()), "ada", PERSONAL);
            expect(got.ok && got.copy.entries.length).toBe(n);
            expect(r.requests.filter((q) => JSON.stringify(q.body).includes("teams(")).length).toBe(0);
        }
    });
});

describe("a refused teams read still gives a copy of people (265:G23)", () => {
    it.each(["refused", "http-refused"] as const)("keeps the people and marks the teams missing when GitHub's answer is %s", async (teamsRead) => {
        const store = memory();
        const r = rig(world({ teamsRead, people: people(5) }));
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok).toBe(true);
        if (!got.ok) return;
        expect(got.copy.entries).toHaveLength(5);
        expect(got.copy.teamsMissing).toBe(true);
        expect(storedCopy(store).teamsMissing).toBe(true);
    });

    it("checks a copy marked teams-missing again on every use, and shows it at once", async () => {
        const store = memory();
        await seed(store, 60_000, { teamsMissing: true });
        const r = rig(world({ teamsRead: "refused" }));
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok && got.copy.entries[0]!.handle).toBe("old");
        expect(got.ok && got.background).toBeDefined();
        if (got.ok) await got.background;
        expect(r.requests.length).toBeGreaterThan(0);
    });
});

describe("the one-day and 30-day rule (265:G24)", () => {
    it("classifies any age by the two limits (property)", () => {
        let x: number = 3;
        const rand = (): number => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296;
        let last: number = -1;
        const rank = { fresh: 0, ageing: 1, expired: 2 } as const;
        for (let i = 0; i < 2000; i++) {
            const age: number = Math.floor(rand() * days(60));
            const got = freshness(age);
            expect(got).toBe(age < PEOPLE_DAY ? "fresh" : age <= PEOPLE_EXPIRY ? "ageing" : "expired");
            if (i % 2) {
                expect(rank[freshness(age + 1)]).toBeGreaterThanOrEqual(rank[got]);
            }
            last = age;
        }
        expect(last).toBeGreaterThanOrEqual(0);
        expect(freshness(PEOPLE_DAY - 1)).toBe("fresh");
        expect(freshness(PEOPLE_DAY)).toBe("ageing");
        expect(freshness(PEOPLE_EXPIRY)).toBe("ageing");
        expect(freshness(PEOPLE_EXPIRY + 1)).toBe("expired");
        expect(PEOPLE_EXPIRY).toBe(days(30));
    });

    it("answers a fresh copy with no request to GitHub", async () => {
        const store = memory();
        await seed(store, days(1) - 1);
        const r = rig(world());
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok && got.copy.entries[0]!.handle).toBe("old");
        expect(got.ok && got.background).toBeUndefined();
        expect(r.requests).toHaveLength(0);
    });

    it("answers a copy of 1 to 30 days at once, asks GitHub in the background and replaces the copy", async () => {
        for (const age of [days(1), days(12), days(30)]) {
            const store = memory();
            await seed(store, age);
            const r = rig(world());
            const got = await loadPeople(deps(r, store), "ada", ORG);
            expect(got.ok && got.copy.entries[0]!.handle).toBe("old");
            if (!got.ok) return;
            expect(got.background).toBeDefined();
            const fresh: PeopleCopy | null = (await got.background) ?? null;
            expect(fresh?.entries.map((e) => e.handle)).toContain("user1");
            expect(storedCopy(store).readAt).toBe(NOW);
            expect(storedCopy(store).entries.map((e) => e.handle)).not.toContain("old");
        }
    });

    it("drops a copy older than 30 days and waits for GitHub", async () => {
        const store = memory();
        await seed(store, days(30) + 1);
        const r = rig(world());
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok && got.copy.entries.map((e) => e.handle)).not.toContain("old");
        expect(got.ok && got.background).toBeUndefined();
        expect(r.requests.length).toBeGreaterThan(0);
    });

    it("drops an expired copy even when GitHub then fails", async () => {
        const store = memory();
        await seed(store, days(31));
        const r = rig(world({ peopleFailsOnPage: 1 }));
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok).toBe(false);
        expect(store.data.size).toBe(0);
    });

    it("runs one read per repository at a time", async () => {
        const store = memory();
        let release: () => void = () => undefined;
        const r = rig(world({ teams: [] }));
        r.hold = new Promise<void>((res) => (release = res));
        const a = loadPeople(deps(r, store), "ada", ORG);
        const b = loadPeople(deps(r, store), "ada", ORG);
        await settle();
        release();
        await Promise.all([a, b]);
        expect(r.requests.filter((q) => JSON.stringify(q.body).includes("collaborators"))).toHaveLength(1);
    });
});

describe("a failed, refused or incomplete read never replaces or deletes a usable copy (265:G25)", () => {
    const cases: Array<[string, Partial<World>]> = [
        ["the people read fails on its second page", { people: people(150), peopleFailsOnPage: 2 }],
        ["the teams read fails on its second page", { teams: Array.from({ length: 150 }, (_, i) => team(i + 1)), teamsRead: "fails-late", teamRepoFallbackFails: true }],
        ["GitHub refuses the teams read after the earlier copy had teams", { teamsRead: "refused" }],
    ];
    it.each(cases)("keeps the old copy when %s, in the background", async (_name, over) => {
        const store = memory();
        await seed(store, days(5));
        const before: unknown = structuredClone(store.data.get(peopleKey("ada", ORG)));
        const r = rig(world(over));
        const got = await loadPeople(deps(r, store), "ada", ORG);
        if (!got.ok) throw new Error("the old copy answers");
        expect(await got.background).toBeNull();
        // The answer marks the copy as used now (D8); its read time and entries stay as they were.
        expect(store.data.get(peopleKey("ada", ORG))).toEqual({ ...(before as PeopleCopy), usedAt: NOW });
    });

    it.each(cases)("keeps the old copy and reports the failure when %s, on Refresh now", async (_name, over) => {
        const store = memory();
        await seed(store, days(5));
        const before: unknown = structuredClone(store.data.get(peopleKey("ada", ORG)));
        const got = await refreshPeople(deps(rig(world(over)), store), "ada", ORG);
        expect(got.ok).toBe(false);
        expect(store.data.get(peopleKey("ada", ORG))).toEqual(before);
    });

    it("replaces the copy when a refresh is complete, whatever the copy's age", async () => {
        const store = memory();
        await seed(store, 1000);
        const got = await refreshPeople(deps(rig(world()), store), "ada", ORG);
        expect(got.ok).toBe(true);
        expect(storedCopy(store).entries.map((e) => e.handle)).toContain("user1");
    });

    it("never touches another repository's copy", async () => {
        const store = memory();
        const other: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
        await seed(store, days(2), {}, other);
        const before: unknown = structuredClone(store.data.get(peopleKey("ada", other)));
        await refreshPeople(deps(rig(world()), store), "ada", ORG);
        expect(store.data.get(peopleKey("ada", other))).toEqual(before);
    });
});

describe("the copy is never sent to Raiden's backend (265:G26)", () => {
    it("sends every request to GitHub, with nothing from the copy in a request", async () => {
        const store = memory();
        await seed(store, days(3));
        const r = rig(world());
        const got = await loadPeople(deps(r, store), "ada", ORG);
        if (got.ok) await got.background;
        await refreshPeople(deps(r, store), "ada", ORG);
        expect(r.requests.length).toBeGreaterThan(0);
        expect(r.requests.every((q) => q.to === undefined || q.to === "github")).toBe(true);
        expect(JSON.stringify(r.requests)).not.toContain("Old Copy");
    });
});

describe("Raiden's writes to GitHub stay five (265:G31)", () => {
    it("sends only reads: GET requests and GraphQL queries with no mutation", async () => {
        const r = rig(world({ teamsRead: "graphql-broken" }));
        await refreshPeople(deps(r, memory()), "ada", ORG);
        await refreshPeople(deps(rig(world({ ownerType: "User" })), memory()), "ada", PERSONAL);
        for (const q of r.requests) {
            if (q.path === "/graphql") {
                expect(q.method).toBe("POST");
                expect((q.body as { query: string }).query.trimStart().startsWith("query")).toBe(true);
                expect((q.body as { query: string }).query).not.toContain("mutation");
            } else {
                expect(q.method ?? "GET").toBe("GET");
            }
        }
    });
});

describe("a valid copy from an earlier release still answers (265:G29)", () => {
    it("ignores the build stamp, and drops a copy of an unreadable or older shape", async () => {
        const store = memory();
        store.build = "release-2";
        await seed(store, 1000);
        const r = rig(world());
        const got = await loadPeople(deps(r, store), "ada", ORG);
        expect(got.ok && got.copy.entries[0]!.handle).toBe("old");
        expect(r.requests).toHaveLength(0);

        await store.put(peopleKey("ada", ORG), { v: 0, readAt: NOW, entries: [] });
        const again = await loadPeople(deps(r, store), "ada", ORG);
        expect(again.ok && again.copy.entries.map((e) => e.handle)).toContain("user1");
        expect(storedCopy(store).v).toBe(1);
    });
});

describe("only the five most recently used repositories keep a copy (story #281)", () => {
    it("drops the oldest copy beyond five", async () => {
        const store = memory();
        for (let i = 0; i < 6; i++) {
            const repo: Repo = { owner: "acme", name: `r${i}`, url: `https://github.com/acme/r${i}` };
            await refreshPeople(deps(rig(world({ ownerType: "User" })), store, NOW + i), "ada", repo);
        }
        expect(store.data.size).toBe(5);
        expect(store.data.has(peopleKey("ada", { owner: "acme", name: "r0", url: "https://github.com/acme/r0" }))).toBe(false);
    });

    it("counts a copy as used when it answers the list, so a copy read long ago but used now is kept (D8)", async () => {
        const store = memory();
        const at = (i: number): Repo => ({ owner: "acme", name: `r${i}`, url: `https://github.com/acme/r${i}` });
        for (let i = 0; i < 5; i++) {
            await refreshPeople(deps(rig(world({ ownerType: "User" })), store, NOW + i), "ada", at(i));
        }
        // r0 is the oldest read; answering the list from it marks it as used now, with no request to GitHub.
        const r = rig(world({ ownerType: "User" }));
        const got = await loadPeople(deps(r, store, NOW + 10), "ada", at(0));
        expect(got.ok && got.background).toBeFalsy();
        expect(r.requests).toHaveLength(0);
        expect(storedCopy(store, at(0)).usedAt).toBe(NOW + 10);
        expect(storedCopy(store, at(0)).readAt).toBe(NOW);
        await refreshPeople(deps(rig(world({ ownerType: "User" })), store, NOW + 20), "ada", at(5));
        expect(store.data.size).toBe(5);
        expect(store.data.has(peopleKey("ada", at(0)))).toBe(true);
        expect(store.data.has(peopleKey("ada", at(1)))).toBe(false);
    });
});
