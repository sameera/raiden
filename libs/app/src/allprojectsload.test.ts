import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { GitHubGateway } from "./gateway.ts";
import type { Repo } from "./repo.tsx";
import type { SyncLoad, Sprint } from "./groomingsync.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import type { BacklogLoad, LiveIssue } from "./backlogload.ts";
import { findRepositories, groupOrigins, LOAD_LIMIT, loadRepositories, RECORDS_PATH, type Loaded, type Reads } from "./allprojectsload.ts";
import { assignBands, shownBands } from "./bandrows.tsx";

type SyncOk = Extract<SyncLoad, { ok: true }>;

const repo = (full: string): Repo => {
    const [owner, name] = full.split("/") as [string, string];
    return { owner, name, url: `https://github.com/${full}` };
};
const sprint = (id: string, start = "2026-12-01", end = "2026-12-14"): Sprint => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, synced: true });
const issue = (id: string, repoName: string, iteration?: string, project = "P1"): LiveIssue => ({
    id, number: Number(id.replace(/\D/g, "")) || 1, title: id, state: "OPEN", repo: repoName, parentId: null, inQuery: true,
    ...(iteration ? { iterations: [{ project, field: "F", iteration }] } : {}),
});
function syncOf(project: string | null, sprints: Sprint[] = [sprint("a1")]): SyncOk {
    return {
        ok: true, source: project ? { project, field: "F" } : null, backlogProject: project, sprints, milestones: [], goals: {}, mayEdit: false,
        ownerUser: false, onRaiden: false, objectives: {}, objectiveLimit: 3, assignments: new Map(), orders: new Map(), placements: new Map(),
    };
}

// A scripted set of reads: what each repository's sync answers, and each origin's issues.
interface Script {
    syncs: Record<string, SyncLoad | "throw">;
    issues?: Record<string, LiveIssue[]>;
    titles?: Record<string, string | null>;
    backlogCause?: Record<string, "cannot-read" | "rate-limit">;
    delay?: number;
}
function scripted(script: Script) {
    const calls = { sync: [] as string[], backlog: [] as string[], flying: 0, peak: 0 };
    const gap = (): Promise<void> => new Promise((r) => setTimeout(r, script.delay ?? 0));
    const reads: Reads = {
        async sync(_g, r) {
            const key = `${r.owner}/${r.name}`;
            calls.sync.push(key);
            calls.flying++;
            calls.peak = Math.max(calls.peak, calls.flying);
            await gap();
            calls.flying--;
            const answer = script.syncs[key];
            if (answer === "throw") {
                throw new Error("network");
            }
            return answer ?? { ok: false, cause: "other" };
        },
        async backlog(_g, r, sync): Promise<BacklogLoad> {
            const key = `${r.owner}/${r.name}`;
            calls.backlog.push(key);
            const cause = script.backlogCause?.[key];
            if (cause) {
                return { ok: false, cause };
            }
            const forOrigin = script.issues?.[sync.backlogProject ?? key] ?? [];
            return { ok: true, issues: forOrigin, hidden: 0, ...(sync.source ? { sprintSource: sync.source } : {}) };
        },
        async sprintValues(_g, issues): Promise<BacklogLoad> {
            return { ok: true, issues, hidden: 0 };
        },
        async projectTitle(_g, project) {
            return script.titles && project in script.titles ? script.titles[project]! : `Project ${project}`;
        },
    };
    return { reads, calls };
}
const never: GitHubGateway = { request: async () => ({ ok: false, kind: "network" } as GitHubResult) };

// A small seeded generator, so a failing case can be replayed.
function random(seed: number): () => number {
    let s = seed;
    return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

describe("discovery", () => {
    function backend(answer: GitHubResult | "throw") {
        const seen: GitHubRequest[] = [];
        const gateway: GitHubGateway = {
            async request(request) {
                seen.push(request);
                if (answer === "throw") {
                    throw new Error("offline");
                }
                return answer;
            },
        };
        return { gateway, seen };
    }

    it("sends the reachable list to the backend's sprint-records check and takes the confirmed subset (337:G6, 337:G9)", async () => {
        const { gateway, seen } = backend({ ok: true, status: 200, body: { repositories: [{ owner: "acme", name: "widgets" }] } });
        const found = await findRepositories(gateway, [repo("acme/gadgets"), repo("acme/widgets")]);
        expect(found).toEqual({ ok: true, repos: [repo("acme/widgets")] });
        expect(seen).toEqual([
            { to: "backend", path: RECORDS_PATH, method: "POST", body: { repositories: [{ owner: "acme", name: "gadgets" }, { owner: "acme", name: "widgets" }] } },
        ]);
    });

    it("never takes a repository the person did not ask about from the answer (337:G7)", async () => {
        const { gateway } = backend({ ok: true, status: 200, body: { repositories: [{ owner: "acme", name: "widgets" }, { owner: "evil", name: "secret" }] } });
        const found = await findRepositories(gateway, [repo("acme/widgets")]);
        expect(found).toEqual({ ok: true, repos: [repo("acme/widgets")] });
        expect(JSON.stringify(found)).not.toContain("secret");
    });

    it("answers a failure, never an empty list, when the check fails (337:G10)", async () => {
        for (const answer of [{ ok: false, kind: "network" } as GitHubResult, { ok: true, status: 200, body: { nope: 1 } } as GitHubResult, "throw" as const]) {
            expect(await findRepositories(backend(answer).gateway, [repo("a/b")])).toEqual({ ok: false });
        }
    });

    it("sends no request for a person who reaches no repository, and finds none (337:G10)", async () => {
        const { gateway, seen } = backend("throw");
        expect(await findRepositories(gateway, [])).toEqual({ ok: true, repos: [] });
        expect(seen).toEqual([]);
    });
});

describe("what each repository's load keeps", () => {
    it("leaves a repository GitHub refuses out with no trace of its name (337:G8)", async () => {
        const { reads } = scripted({ syncs: { "acme/open": syncOf(null), "acme/secret": { ok: false, cause: "cannot-read" } } });
        const out = await loadRepositories(never, [repo("acme/open"), repo("acme/secret")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/open"]);
        expect(out.failed).toEqual([]);
        expect(JSON.stringify(out)).not.toContain("secret");
    });

    it("leaves out an origin GitHub refuses at the backlog, with no trace (337:G8)", async () => {
        const { reads } = scripted({ syncs: { "acme/a": syncOf(null), "acme/b": syncOf(null) }, backlogCause: { "acme/b": "cannot-read" } });
        const out = await loadRepositories(never, [repo("acme/a"), repo("acme/b")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.key)).toEqual(["repo:acme/a"]);
        expect(out.failed).toEqual([]);
        expect(JSON.stringify(out)).not.toContain("acme/b");
    });

    it("includes a repository whose sync shows a sprint and drops one that shows none (337:G9)", async () => {
        const { reads } = scripted({ syncs: { "acme/with": syncOf(null), "acme/none": syncOf(null, []) } });
        const out = await loadRepositories(never, [repo("acme/with"), repo("acme/none")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/with"]);
        expect(out.failed).toEqual([]);
    });

    it("sends the backend nothing but each repository's own sync, and no GitHub write (337:G17)", async () => {
        const seen: GitHubRequest[] = [];
        const gateway: GitHubGateway = {
            async request(request) {
                seen.push(request);
                return { ok: true, status: 200, body: { sprints: [{ id: "F#a1", field: "F", iteration: "a1", name: "S", start: "2026-12-01", end: "2026-12-14", origin: "github" }], milestones: [] } };
            },
        };
        const { reads } = scripted({ syncs: {} });
        await loadRepositories(gateway, [repo("acme/a"), repo("acme/b")], undefined, undefined, { ...reads, sync: (await import("./groomingsync.ts")).syncGrooming });
        expect(seen.map((r) => `${r.to} ${r.method} ${r.path}`).sort()).toEqual([`backend POST ${SYNC_PATH}`, `backend POST ${SYNC_PATH}`]);
    });
});

describe("origins", () => {
    it("forms one origin from repositories that share a project, read once, with each issue once (337:G11)", async () => {
        const shared = [issue("i1", "acme/a", "a1"), issue("i2", "acme/b")];
        const { reads, calls } = scripted({
            syncs: { "acme/b": syncOf("P1"), "acme/a": syncOf("P1"), "acme/c": syncOf(null) },
            issues: { P1: shared },
            titles: { P1: "Platform" },
        });
        const out = await loadRepositories(never, [repo("acme/b"), repo("acme/a"), repo("acme/c")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/c", "Platform"]);
        const platform = out.origins[1]!;
        expect(platform.repos.map((r) => r.name)).toEqual(["a", "b"]);
        expect(platform.lead).toEqual(repo("acme/a"));
        expect(platform.issues.map((i) => i.id)).toEqual(["i1", "i2"]);
        expect(calls.backlog.filter((k) => k === "acme/a" || k === "acme/b")).toEqual(["acme/a"]);
    });

    it("groups any assignment of repositories to projects as one origin per project or repository (property, 337:G11)", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const next = random(seed);
            const size = 1 + Math.floor(next() * 12);
            const synced = Array.from({ length: size }, (_, i) => {
                const pick = Math.floor(next() * 4);
                return { repo: repo(`o${Math.floor(next() * 3)}/r${i}`), sync: syncOf(pick === 3 ? null : `P${pick}`) };
            });
            const groups = groupOrigins(synced);
            const expected = new Set(synced.map((s) => s.sync.backlogProject ?? `repo:${s.repo.owner}/${s.repo.name}`));
            expect(groups.length).toBe(expected.size);
            const members = groups.flatMap((g) => g.members.map((m) => m.repo.name));
            expect([...members].sort()).toEqual(synced.map((s) => s.repo.name).sort());
            for (const g of groups) {
                const order = g.members.map((m) => `${m.repo.owner}/${m.repo.name}`);
                expect(order).toEqual([...order].sort((a, b) => a.split("/")[0]!.localeCompare(b.split("/")[0]!) || a.split("/")[1]!.localeCompare(b.split("/")[1]!)));
            }
        }
    });

    it("names a repository origin owner/name and a project origin by its title (337:G11)", async () => {
        const { reads } = scripted({ syncs: { "acme/a": syncOf(null), "acme/b": syncOf("P9") }, titles: { P9: "Nine" } });
        const out = await loadRepositories(never, [repo("acme/a"), repo("acme/b")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/a", "Nine"]);
    });

    it("puts each issue in the sprint its own Grooming page shows (337:G12)", async () => {
        const sync: SyncOk = {
            ...syncOf("P1", [sprint("a1"), sprint("a2", "2026-12-15", "2026-12-28"), { ...sprint("own"), synced: false }]),
            assignments: new Map([["i4", "F#own"], ["i5", "F#gone"]]),
        };
        const issues = [issue("i1", "acme/a", "a1"), issue("i2", "acme/a", "a2"), issue("i3", "acme/a"), issue("i4", "acme/a"), issue("i5", "acme/a")];
        const { reads } = scripted({ syncs: { "acme/a": sync }, issues: { P1: issues } });
        const out = await loadRepositories(never, [repo("acme/a")], undefined, undefined, reads);
        const own = shownBands(assignBands(issues, sync.sprints, sync.source), sync.sprints, sync.assignments, true);
        expect(out.origins[0]!.bands).toEqual(own);
        expect(Object.fromEntries(out.origins[0]!.bands)).toEqual({ i1: "F#a1", i2: "F#a2", i3: null, i4: "F#own", i5: null });
    });

    it("lists an issue two origins hold once under each, in the sprint of its own origin (337:G12)", async () => {
        const both = issue("shared", "acme/x", "a1", "P1");
        const { reads } = scripted({
            syncs: { "acme/a": syncOf("P1"), "acme/b": syncOf("P2") },
            issues: { P1: [both], P2: [{ ...both, iterations: [{ project: "P2", field: "F", iteration: "a1" }] }] },
        });
        const out = await loadRepositories(never, [repo("acme/a"), repo("acme/b")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.issues.map((i) => i.id))).toEqual([["shared"], ["shared"]]);
        expect(out.origins.map((o) => o.bands.get("shared"))).toEqual(["F#a1", "F#a1"]);
    });

    it("keeps open issues with no sprint in one group per origin, for any mix (property, 337:G15)", async () => {
        for (let seed = 1; seed <= 100; seed++) {
            const next = random(seed);
            const syncs: Record<string, SyncLoad> = {};
            const issues: Record<string, LiveIssue[]> = {};
            const names: string[] = [];
            const planned = new Map<string, number>();
            for (let r = 0; r < 1 + Math.floor(next() * 5); r++) {
                const name = `acme/r${r}`;
                names.push(name);
                syncs[name] = syncOf(name);
                issues[name] = Array.from({ length: Math.floor(next() * 6) }, (_, i) => issue(`${name}#${i}`, name, next() < 0.5 ? "a1" : undefined, name));
                planned.set(name, issues[name]!.filter((i) => !i.iterations).length);
            }
            const { reads } = scripted({ syncs, issues });
            const out = await loadRepositories(never, names.map(repo), undefined, undefined, reads);
            for (const o of out.origins) {
                const unplanned = [...o.bands].filter(([, band]) => band === null).length;
                expect(unplanned).toBe(planned.get(o.project!));
            }
        }
    });
});

describe("loading", () => {
    it("loads at most four repositories at once, ten repositories in three waves (337:G19)", async () => {
        const names = Array.from({ length: 10 }, (_, i) => `acme/r${String(i).padStart(2, "0")}`);
        const { reads, calls } = scripted({ syncs: Object.fromEntries(names.map((n) => [n, syncOf(null)])), delay: 5 });
        const progress: string[] = [];
        const out = await loadRepositories(never, names.map(repo), undefined, (n, t) => progress.push(`${n}/${t}`), reads);
        expect(LOAD_LIMIT).toBe(4);
        expect(calls.peak).toBe(4);
        expect(calls.sync).toHaveLength(10);
        expect(out.origins).toHaveLength(10);
        expect(progress[0]).toBe("0/10");
        expect(progress.at(-1)).toBe("10/10");
    });

    it("names a repository that fails for another reason, and the other origins still load (337:G19)", async () => {
        const { reads } = scripted({ syncs: { "acme/ok": syncOf(null), "acme/limited": { ok: false, cause: "rate-limit" }, "acme/down": "throw" } });
        const out = await loadRepositories(never, [repo("acme/ok"), repo("acme/limited"), repo("acme/down")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/ok"]);
        expect(out.failed.map((r) => r.name)).toEqual(["down", "limited"]);
    });

    it("reloads only the failed repositories on Try again, and keeps the origins that loaded (337:G19)", async () => {
        const script: Script = { syncs: { "acme/ok": syncOf(null), "acme/flaky": { ok: false, cause: "rate-limit" } } };
        const first = scripted(script);
        const loaded: Loaded = await loadRepositories(never, [repo("acme/ok"), repo("acme/flaky")], undefined, undefined, first.reads);
        script.syncs["acme/flaky"] = syncOf(null);
        const again = scripted(script);
        const out = await loadRepositories(never, loaded.failed, loaded, undefined, again.reads);
        expect(again.calls.sync).toEqual(["acme/flaky"]);
        expect(again.calls.backlog).toEqual(["acme/flaky"]);
        expect(out.failed).toEqual([]);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/flaky", "acme/ok"]);
        expect(out.origins.find((o) => o.name === "acme/ok")).toBe(loaded.origins[0]);
    });

    it("names the repositories of an origin whose backlog fails for another reason (337:G19)", async () => {
        const { reads } = scripted({ syncs: { "acme/a": syncOf(null), "acme/b": syncOf(null) }, backlogCause: { "acme/b": "rate-limit" } });
        const out = await loadRepositories(never, [repo("acme/a"), repo("acme/b")], undefined, undefined, reads);
        expect(out.origins.map((o) => o.name)).toEqual(["acme/a"]);
        expect(out.failed.map((r) => r.name)).toEqual(["b"]);
    });
});
