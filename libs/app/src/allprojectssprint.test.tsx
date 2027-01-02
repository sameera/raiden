// @vitest-environment jsdom
// Active Sprint under All Projects (epic #458, stories #459, #460 and #461): one section for each project,
// loaded by the rules All Projects on Grooming uses, with its own status badges and updates. The property tests build worlds from a fixed seed, so a
// failure repeats.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { ActiveSprintPage } from "./activesprint.tsx";
import { activeMemory, defaultActiveReads, loadActiveProjects, type ActiveMemory, type ActiveProjects, type ActiveReads, type ProjectSection } from "./allprojectsactive.ts";
import { NO_SPRINTS_MESSAGE } from "./allprojectspage.tsx";
import { AllProjectsSprintPage } from "./allprojectssprint.tsx";
import { defaultReads, findRepositories, loadRepositories, LOAD_LIMIT, RECORDS_PATH, type Reads } from "./allprojectsload.ts";
import type { GitHubGateway } from "./gateway.ts";
import type { SyncLoad } from "./groomingsync.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { NOT_A_MEMBER } from "./notmember.ts";
import { sectionTurns, type TurnOf } from "./sectionturns.ts";
import { createRepoStore, RepoContext, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { loadActiveSprint, type ActiveLoad } from "./sprintread.ts";
import { fakeSprintGitHub, type FakeIssue, type FakeSprint, type FakeSprintGitHub, type FakeUpdates, type FakeWorld } from "./testing/fakesprint.ts";

const TODAY: string = "2026-11-20";
const NOW: FakeSprint = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST: FakeSprint = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const LATER: FakeSprint = { number: 3, start: "2026-11-30", end: "2026-12-13" };

const repo = (full: string): Repo => {
    const [owner, name] = full.split("/") as [string, string];
    return { owner, name, url: `https://github.com/${full}` };
};
const full = (r: Repo): string => `${r.owner}/${r.name}`;

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed * 2654435761;
    return (below: number): number => {
        state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
        return state % below;
    };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
    root = document.createElement("div");
    document.body.appendChild(root);
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    render(null, root);
    root.remove();
    localStorage.clear();
    vi.useRealTimers();
});
const settle = async (): Promise<void> => {
    for (let i = 0; i < 16; i++) {
        await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    }
};

// A repository as the load sees it: what its sync and its access question answer.
type SyncKind = "ok" | "no-sprint" | "refused" | "failed";
type AccessKind = "yes" | "not-member" | "refused" | "failed";
type ListKind = "ok" | "refused" | "failed";
interface RepoCase {
    name: string;
    sync: SyncKind;
    access: AccessKind;
    // The backlog project the sync names, or null for none.
    project: string | null;
}
interface Case {
    repos: RepoCase[];
    // Projects whose title GitHub does not give.
    untitled: Set<string>;
    // The list read's answer, by reading repository.
    lists: Map<string, ListKind>;
}

const syncAnswer = (project: string | null, sprints: number): SyncLoad => ({
    ok: true, source: null, backlogProject: project,
    sprints: Array.from({ length: sprints }, () => ({ id: "R_1", field: "", iteration: "", name: "Sprint 1", start: NOW.start, end: NOW.end, synced: false })),
    milestones: [], goals: {}, mayEdit: false, ownerUser: false, onRaiden: false, objectives: {}, objectiveLimit: 3,
    assignments: new Map(), orders: new Map(), placements: new Map(),
});
const emptyList = (sync: Extract<SyncLoad, { ok: true }>): ActiveLoad => ({
    ok: true, sync, sprint: null, next: null, issues: [], placed: new Map(), above: [], unreadable: 0, unreadableEnded: 0, today: TODAY,
});

function randomCase(seed: number): Case {
    const random: Random = seeded(seed);
    const pick = <T,>(list: T[]): T => list[random(list.length)]!;
    const repos: RepoCase[] = Array.from({ length: 1 + random(9) }, (_, at) => ({
        name: `${pick(["acme", "beta"])}/r${at}`,
        sync: pick<SyncKind>(["ok", "ok", "ok", "ok", "no-sprint", "refused", "failed"]),
        access: pick<AccessKind>(["yes", "yes", "yes", "not-member", "not-member", "refused", "failed"]),
        project: pick<string | null>([null, "P1", "P2", "P3"]),
    }));
    return {
        repos,
        untitled: new Set(["P1", "P2", "P3"].filter(() => random(4) === 0)),
        lists: new Map(repos.map((r) => [r.name, pick<ListKind>(["ok", "ok", "ok", "ok", "refused", "failed"])])),
    };
}

const TITLES: Record<string, string> = { P1: "Zebra", P2: "Alpha", P3: "Mango" };

function caseReads(world: Case, listed: string[] = []): ActiveReads {
    const of = (r: Repo): RepoCase => world.repos.find((c) => c.name === full(r))!;
    return {
        async sync(_g, r) {
            const c: RepoCase = of(r);
            if (c.sync === "refused") return { ok: false, cause: "cannot-read" };
            if (c.sync === "failed") return { ok: false, cause: "rate-limit" };
            return syncAnswer(c.project, c.sync === "no-sprint" ? 0 : 1);
        },
        async access(_g, r) {
            const c: RepoCase = of(r);
            return c.access === "yes" ? null : c.access === "not-member" ? "not-a-member" : c.access === "refused" ? "cannot-read" : "rate-limit";
        },
        async list(_g, r, sync) {
            listed.push(full(r));
            const kind: ListKind = world.lists.get(full(r))!;
            return kind === "ok" ? emptyList(sync) : { ok: false, cause: kind === "refused" ? "cannot-read" : "rate-limit" };
        },
        async projectTitle(_g, project) {
            return world.untitled.has(project) ? null : TITLES[project]!;
        },
    };
}

const never: GitHubGateway = { request: async () => ({ ok: false, kind: "other" }) };
const load = (world: Case, listed?: string[]): Promise<ActiveProjects> =>
    loadActiveProjects(never, [...world.repos].map((c) => repo(c.name)).sort((a, b) => full(a).localeCompare(full(b))), TODAY, caseReads(world, listed));

// What the record's rules make of one case, worked out apart from the load.
interface Expected {
    // Section name and whether it only explains.
    sections: { name: string; explained: boolean; reading: string | null }[];
}
function expected(world: Case): Expected {
    const refused = (c: RepoCase): boolean => c.sync === "refused" || c.access === "refused";
    const left: RepoCase[] = world.repos.filter((c) => !refused(c) && c.sync !== "no-sprint");
    const sections: Expected["sections"] = left
        .filter((c) => c.sync === "failed" && c.access === "not-member")
        .map((c) => ({ name: c.name, explained: true, reading: null }));
    const groups: Map<string, RepoCase[]> = new Map();
    for (const c of left.filter((c) => c.sync === "ok").sort((a, b) => a.name.localeCompare(b.name))) {
        const key: string = c.project ?? c.name;
        groups.set(key, [...(groups.get(key) ?? []), c]);
    }
    for (const members of groups.values()) {
        const project: string | null = members[0]!.project;
        const reading: RepoCase | undefined = members.find((c) => c.access === "yes");
        const titled: boolean = project === null || !world.untitled.has(project);
        const name: string = project === null ? members[0]!.name : TITLES[project]!;
        if (reading) {
            if (world.lists.get(reading.name) === "ok" && titled) {
                sections.push({ name, explained: false, reading: reading.name });
            }
        } else if (members.every((c) => c.access === "not-member")) {
            if (titled) {
                sections.push({ name, explained: true, reading: null });
            } else {
                sections.push(...members.map((c) => ({ name: c.name, explained: true, reading: null })));
            }
        }
    }
    return { sections: sections.sort((a, b) => a.name.localeCompare(b.name) || (a.reading ?? "").localeCompare(b.reading ?? "")) };
}
const shape = (sections: ProjectSection[]): Expected["sections"] =>
    sections
        .map((s) => ({ name: s.name, explained: s.content === null, reading: s.content ? full(s.content.repo) : null }))
        .sort((a, b) => a.name.localeCompare(b.name) || (a.reading ?? "").localeCompare(b.reading ?? ""));

const SEEDS: number[] = Array.from({ length: 400 }, (_, at) => at + 1);

describe("which projects have a section", () => {
    it("shows every project Grooming includes, adds only explained sections, all in name order (property, 458:G1)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            expect(shape(out.sections), `seed ${seed}`).toEqual(expected(world).sections);
            const names: string[] = out.sections.map((s) => s.name);
            expect(names, `seed ${seed}`).toEqual([...names].sort((a, b) => a.localeCompare(b)));
        }
    });

    it("gives the repositories the projects and names All Projects on Grooming gives them (property, 458:G1, 458:G2)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            // Both pages can read everything, so nothing but the shared rules decides.
            for (const c of world.repos) {
                c.access = "yes";
            }
            world.lists = new Map(world.repos.map((c) => [c.name, "ok"]));
            const reads: ActiveReads = caseReads(world);
            const grooming: Reads = {
                sync: reads.sync,
                backlog: async () => ({ ok: true, issues: [], hidden: 0 }),
                sprintValues: async (_g, issues) => ({ ok: true, issues, hidden: 0 }),
                projectTitle: reads.projectTitle,
            };
            const repos: Repo[] = world.repos.map((c) => repo(c.name));
            const there = await loadRepositories(never, repos, undefined, undefined, grooming);
            const here: ActiveProjects = await loadActiveProjects(never, repos, TODAY, reads);
            expect(here.sections.map((s) => s.name), `seed ${seed}`).toEqual(there.origins.map((o) => o.name));
            expect(here.failed.map(full), `seed ${seed}`).toEqual(there.failed.map(full));
        }
    });

    it("gives a shared project one section, read through its first readable repository (property, 458:G3)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            world.untitled = new Set();
            const listed: string[] = [];
            const out: ActiveProjects = await load(world, listed);
            const keys: string[] = out.sections.map((s) => s.key);
            expect(new Set(keys).size, `seed ${seed}`).toBe(keys.length);
            // Each project is read once.
            const projects: string[] = listed.map((name) => world.repos.find((c) => c.name === name)!.project ?? name);
            expect(new Set(projects).size, `seed ${seed}`).toBe(projects.length);
        }
    });

    it("explains a project only when each repository left says the person is not a member (property, 458:G7)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            for (const section of out.sections.filter((s) => s.content === null && s.key.startsWith("project:"))) {
                const project: string = section.key.slice("project:".length);
                const left: RepoCase[] = world.repos.filter((c) => c.project === project && c.sync === "ok" && c.access !== "refused");
                expect(left.length, `seed ${seed}`).toBeGreaterThan(0);
                expect(left.every((c) => c.access === "not-member"), `seed ${seed}`).toBe(true);
                expect(section.name).toBe(TITLES[project]);
            }
        }
    });

    it("reads no issue or sprint until the reading repository's access question said yes (property, 458:G8)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const listed: string[] = [];
            const out: ActiveProjects = await load(world, listed);
            for (const name of [...listed, ...out.sections.flatMap((s) => (s.content ? [full(s.content.repo)] : []))]) {
                expect(world.repos.find((c) => c.name === name)!.access, `seed ${seed} ${name}`).toBe("yes");
            }
        }
    });

    it("gives a public repository its own explained section when its project could not be read, and does not name it as failed (property, 458:G10)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            const own: string[] = out.sections.filter((s) => s.content === null && s.key.startsWith("repo:")).map((s) => s.name);
            const failed: string[] = out.failed.map(full);
            for (const c of world.repos) {
                const unread: boolean = c.sync === "failed" && c.access === "not-member";
                const untitled: boolean =
                    c.sync === "ok" && c.access === "not-member" && c.project !== null && world.untitled.has(c.project) &&
                    world.repos.filter((o) => o.project === c.project && o.sync === "ok" && o.access !== "refused").every((o) => o.access === "not-member");
                if (unread || untitled) {
                    expect(own, `seed ${seed} ${c.name}`).toContain(c.name);
                    expect(failed, `seed ${seed} ${c.name}`).not.toContain(c.name);
                }
                if (c.sync === "refused" || c.access === "refused") {
                    expect(own, `seed ${seed} ${c.name}`).not.toContain(c.name);
                }
            }
        }
    });

    it("never gives a section or a name to a repository GitHub refused, also on the list read", async () => {
        const world: Case = {
            repos: [{ name: "acme/a", sync: "ok", access: "yes", project: "P1" }, { name: "acme/b", sync: "ok", access: "failed", project: "P1" }],
            untitled: new Set(),
            lists: new Map([["acme/a", "refused"]]),
        };
        expect(await load(world)).toEqual({ sections: [], failed: [] });
    });
});

describe("the load", () => {
    it("reads at most four repositories at once, then at most four projects (property, 458:G14)", async () => {
        for (let seed = 1; seed <= 25; seed++) {
            const random: Random = seeded(seed);
            const names: string[] = Array.from({ length: 1 + random(14) }, (_, at) => `acme/r${String(at).padStart(2, "0")}`);
            const running: { repos: number; lists: number; mostRepos: number; mostLists: number; listBeforeRepos: boolean; synced: number } = { repos: 0, lists: 0, mostRepos: 0, mostLists: 0, listBeforeRepos: false, synced: 0 };
            const wait = (): Promise<void> => new Promise((r) => setTimeout(r, random(3)));
            const reads: ActiveReads = {
                async sync() {
                    running.mostRepos = Math.max(running.mostRepos, ++running.repos);
                    await wait();
                    running.repos--;
                    running.synced++;
                    return syncAnswer(null, 1);
                },
                access: async () => null,
                async list(_g, _r, sync) {
                    running.listBeforeRepos ||= running.synced < names.length;
                    running.mostLists = Math.max(running.mostLists, ++running.lists);
                    await wait();
                    running.lists--;
                    return emptyList(sync);
                },
                projectTitle: async () => null,
            };
            await loadActiveProjects(never, names.map(repo), TODAY, reads);
            expect(running.mostRepos).toBe(Math.min(LOAD_LIMIT, names.length));
            expect(running.mostLists).toBe(Math.min(LOAD_LIMIT, names.length));
            expect(running.listBeforeRepos).toBe(false);
        }
    });

    it("starts no further read once the load has been left, whenever that happens (property, 458:G19)", async () => {
        const names: string[] = Array.from({ length: 11 }, (_, at) => `acme/r${String(at).padStart(2, "0")}`);
        for (let stop = 1; stop <= 40; stop++) {
            let started: number = 0;
            let left: boolean = false;
            let late: number = 0;
            const gateway: GitHubGateway = {
                async request() {
                    late += left ? 1 : 0;
                    left ||= ++started === stop;
                    await new Promise((r) => setTimeout(r, 0));
                    return { ok: false, kind: "other" };
                },
            };
            const reads: ActiveReads = {
                async sync(g) {
                    await g.request({ path: "/sync" });
                    return syncAnswer(null, 1);
                },
                access: async (g) => (await g.request({ path: "/access" }), null),
                async list(g, _r, sync) {
                    await g.request({ path: "/list" });
                    return emptyList(sync);
                },
                projectTitle: async () => null,
            };
            await loadActiveProjects(gateway, names.map(repo), TODAY, reads, () => !left);
            expect(late, `stopped at ${stop}`).toBe(0);
        }
    });
});

// One world served to several repositories: Raiden's records answer, the project's title, and the
// single-repository fake for everything else.
interface Served extends FakeSprintGitHub {
    sent: GitHubRequest[];
}
function served(world: FakeWorld, records: string[], title: string = "Platform"): Served {
    const fake: FakeSprintGitHub = fakeSprintGitHub(world);
    const sent: GitHubRequest[] = [];
    const ok = (body: unknown): GitHubResult => ({ ok: true, status: 200, body });
    return {
        ...fake,
        sent,
        async request(request: GitHubRequest): Promise<GitHubResult> {
            sent.push(request);
            if (request.path === RECORDS_PATH) {
                return ok({ repositories: records.map((r) => ({ owner: repo(r).owner, name: repo(r).name })) });
            }
            if ((request.body as { query?: string } | undefined)?.query?.includes("query ProjectTitle")) {
                return ok({ data: { node: { title } } });
            }
            if (request.path === "/user/installations") {
                return ok({ total_count: 1, installations: [{ id: 1 }] });
            }
            if (request.path === "/user/installations/1/repositories") {
                return ok({ total_count: records.length, repositories: records.map((r) => ({ name: repo(r).name, owner: { login: repo(r).owner } })) });
            }
            return fake.request(request);
        },
    };
}

function randomWorld(seed: number): FakeWorld {
    const random: Random = seeded(seed);
    const linked: boolean = seed % 2 === 0;
    const current: boolean = random(3) > 0;
    const sprints: FakeSprint[] = [PAST, LATER, ...(current ? [NOW] : [])].map((s) => ({ ...s, origin: linked && random(3) > 0 ? "github" : "raiden" }));
    const issues: FakeIssue[] = Array.from({ length: random(20) }, (_, at) => ({
        number: at + 1,
        state: random(4) === 0 ? "CLOSED" : "OPEN",
        ...(at > 2 && random(2) === 0 ? { parent: 1 + random(3) } : {}),
        ...(at < 3 ? { issueType: "Epic" } : {}),
        iteration: random(4) === 0 ? null : pickSprint(random, sprints),
        hidden: random(12) === 0,
    }));
    return {
        linked,
        sprints,
        issues,
        assignments: issues.map((i): [number, number | null] => [i.number, random(4) === 0 ? null : sprints[random(sprints.length)]!.number]).filter(() => random(3) > 0),
        pageSize: 1 + random(7),
    };
}
const pickSprint = (random: Random, sprints: FakeSprint[]): number => sprints[random(sprints.length)]!.number;

// The listed issues and the epics that head them, as one section or page draws them.
const place = (group: Element): string => (group.closest(".rd-active__carry") ? "carried " : "");
const drawn = (within: Element): string[] =>
    [...within.querySelectorAll<HTMLElement>(".rd-active__group")].map(
        (g) => `${place(g)}${g.dataset.epic}:${[...g.querySelectorAll<HTMLElement>(".rd-lb-row")].map((r) => r.dataset.num).join(",")}:${[...g.querySelectorAll(".rd-active__carried")].map((e) => e.textContent).join("|")}`,
    );
const notes = (within: Element): string[] => [...within.querySelectorAll(".rd-page__placeholder, .rd-lb-unreadable")].map((e) => e.textContent!);

async function showSections(gateway: GitHubGateway, reachable: string[]): Promise<void> {
    await act(async () => {
        render(<AllProjectsSprintPage gateway={gateway} login="ada" reachable={reachable.map(repo)} complete />, root);
    });
    await settle();
}
const sections = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(".rd-all-sprint")];

describe("a project's section", () => {
    const SHARED: string[] = ["acme/widgets", "acme/zeta"];

    it("reads the same sprint, issues, order and epics as its reading repository's own load (property, 458:G4)", async () => {
        for (let seed = 1; seed <= 120; seed++) {
            const world: FakeWorld = randomWorld(seed);
            const gateway: Served = served(world, SHARED);
            const out: ActiveProjects = await loadActiveProjects(gateway, SHARED.map(repo), TODAY, defaultActiveReads);
            for (const section of out.sections) {
                const own: ActiveLoad = await loadActiveSprint(gateway, section.content!.repo, TODAY);
                expect(section.content!.load, `seed ${seed}`).toEqual(own);
            }
            expect(out.sections.length, `seed ${seed}`).toBeGreaterThan(0);
        }
    });

    it("draws the issues, epics, carried marks and notes that the project's own page draws (459:AC2, 458:G4)", async () => {
        const world: FakeWorld = {
            linked: true,
            sprints: [PAST, NOW],
            issues: [
                { number: 1, issueType: "Epic", iteration: 1 },
                { number: 14, parent: 1, iteration: 1 },
                { number: 11, parent: 1, iteration: 1, state: "CLOSED" },
                { number: 12, iteration: 2 },
                { number: 13, iteration: 1, hidden: true },
            ],
        };
        await act(async () => {
            render(<ActiveSprintPageFor gateway={served(world, SHARED)} />, root);
        });
        await settle();
        const own: Element = root.querySelector(".rd-active")!;
        const ownDrawn: string[] = drawn(own);
        const ownNotes: string[] = notes(own);
        render(null, root);
        await showSections(served(world, SHARED), SHARED);
        expect(sections()).toHaveLength(1);
        expect(notes(sections()[0]!)).toEqual(ownNotes);
        expect(drawn(sections()[0]!)).toEqual(ownDrawn);
        expect(ownDrawn).toEqual(["carried none:12:Carried over from Sprint 2", "1:14,11:"]);
    });

    it("is headed by the project's name, then the current sprint's name and dates, with epics below it (459:AC1, 458:G2)", async () => {
        await showSections(served({ linked: true, sprints: [NOW], issues: [{ number: 1, issueType: "Epic", iteration: 1 }] }, SHARED), SHARED);
        const head: HTMLElement = sections()[0]!.querySelector<HTMLElement>("h2")!;
        expect(head.textContent).toBe("Platform Sprint 1 · Nov 16 – Nov 29");
        expect(sections()[0]!.querySelector("h3.rd-active__name")).not.toBeNull();
        expect(sections()[0]!.querySelectorAll("h2")).toHaveLength(1);
    });

    it("lists an issue of a shared project once (459:AC3, 458:G3)", async () => {
        await showSections(served({ linked: true, sprints: [NOW], issues: [{ number: 11, iteration: 1 }] }, SHARED), SHARED);
        expect(sections()).toHaveLength(1);
        expect(root.querySelectorAll('.rd-lb-row[data-num="11"]')).toHaveLength(1);
    });

    it("says there is no current sprint, names the next one and lists the carried issues (459:AC4, 458:G5, 458:G2)", async () => {
        await showSections(served({ linked: true, sprints: [PAST, LATER], issues: [{ number: 12, iteration: 2 }] }, SHARED), SHARED);
        const section: HTMLElement = sections()[0]!;
        expect(section.querySelector("h2")!.textContent).toBe("Platform");
        expect(section.textContent).toContain("There is no current sprint. The next sprint, Sprint 3, starts Nov 30.");
        expect(section.querySelectorAll('.rd-lb-row[data-num="12"]')).toHaveLength(1);
    });

    it("still shows with no current sprint and no issue at all, saying whether a sprint is planned (property, 458:G5)", async () => {
        for (const later of [true, false]) {
            await showSections(served({ linked: true, sprints: later ? [PAST, LATER] : [PAST], issues: [] }, SHARED), SHARED);
            expect(sections()).toHaveLength(1);
            expect(sections()[0]!.textContent).toContain(later ? "The next sprint, Sprint 3, starts Nov 30." : "No next sprint is planned.");
            render(null, root);
        }
    });

    it("shows only the project's name and the explanation when no repository is readable (459:AC5, 458:G7, 458:G8)", async () => {
        const gateway: Served = served({ linked: true, sprints: [NOW], issues: [{ number: 11, iteration: 1 }], notMemberOf: SHARED }, SHARED);
        await showSections(gateway, SHARED);
        expect(sections()).toHaveLength(1);
        expect(sections()[0]!.textContent).toBe(`Platform${NOT_A_MEMBER}`);
        expect(gateway.sent.some((r) => /ActiveSprint|ProjectBacklog|Ancestors/.test((r.body as { query?: string } | undefined)?.query ?? ""))).toBe(false);
    });

    it("sends GitHub no write and asks Raiden only for records, syncs and updates (property, 458:G30, 458:G31)", async () => {
        for (let seed = 1; seed <= 30; seed++) {
            const gateway: Served = served(randomWorld(seed), SHARED);
            await showSections(gateway, SHARED);
            for (const request of gateway.sent) {
                if (request.to === "backend") {
                    expect([RECORDS_PATH, "/grooming/sync", "/updates/read"], `seed ${seed}`).toContain(request.path);
                } else if (request.path === "/graphql") {
                    expect((request.body as { query: string }).query.trimStart(), `seed ${seed}`).toMatch(/^query /);
                } else {
                    expect(request.method ?? "GET", `seed ${seed}`).toBe("GET");
                }
            }
            render(null, root);
        }
    });

    it("syncs only repositories that already hold sprint records (property, 458:G31)", async () => {
        const reachable: string[] = Array.from({ length: 6 }, (_, at) => `acme/r${at}`);
        for (let seed = 1; seed <= 30; seed++) {
            const random: Random = seeded(seed);
            const records: string[] = reachable.filter(() => random(2) === 0);
            const gateway: Served = served({ sprints: [NOW], issues: [] }, records);
            await showSections(gateway, reachable);
            const synced: string[] = gateway.sent.filter((r) => r.path === "/grooming/sync").map((r) => {
                const body = r.body as { owner: string; name: string };
                return `${body.owner}/${body.name}`;
            });
            expect(synced.sort(), `seed ${seed}`).toEqual(records);
            render(null, root);
        }
    });

    it("never shows an answer for an earlier person (458:G19)", async () => {
        let release: () => void = () => {};
        const held: Promise<void> = new Promise((r) => (release = r));
        const slow: ActiveReads = { ...defaultActiveReads, sync: async (g, r) => (await held, defaultActiveReads.sync(g, r)) };
        const first: Served = served({ sprints: [NOW], issues: [] }, SHARED);
        const second: Served = served({ sprints: [NOW], issues: [] }, []);
        await act(async () => {
            render(<AllProjectsSprintPage gateway={first} login="ada" reachable={SHARED.map(repo)} complete reads={slow} />, root);
        });
        await settle();
        await act(async () => {
            render(<AllProjectsSprintPage gateway={second} login="bea" reachable={SHARED.map(repo)} complete reads={slow} />, root);
        });
        release();
        await settle();
        expect(sections()).toEqual([]);
        expect(first.sent.filter((r) => (r.body as { query?: string } | undefined)?.query !== undefined)).toEqual([]);
    });

    it("waits for the complete list of repositories before it asks anything (458:G1)", async () => {
        const gateway: Served = served({ sprints: [NOW], issues: [] }, SHARED);
        await act(async () => {
            render(<AllProjectsSprintPage gateway={gateway} login="ada" reachable={SHARED.map(repo)} complete={false} />, root);
        });
        await settle();
        expect(gateway.sent).toEqual([]);
    });
});

function ActiveSprintPageFor({ gateway }: { gateway: GitHubGateway }) {
    return (
        <RepoContext.Provider value={createRepoStore(repo("acme/widgets"))}>
            <ActiveSprintPage live={{ gateway, login: "ada", watchPerson: () => () => true }} />
        </RepoContext.Provider>
    );
}

// A world whose issues carry updates and pull requests, some of them in a public repository that
// refuses its updates.
function followWorld(seed: number): FakeWorld {
    const random: Random = seeded(seed + 1000);
    const world: FakeWorld = randomWorld(seed);
    const words = (): FakeUpdates["entries"] => [
        { login: "ada", words: `Words ${random(100)}`, blocked: random(4) === 0, noChange: random(3) === 0, savedAt: `2026-11-${random(2) === 0 ? "17" : "20"}T09:00:00Z` },
    ];
    const updates: Record<number, FakeUpdates> = {};
    for (const issue of world.issues) {
        if (world.linked && random(5) === 0) {
            issue.repo = "acme/public";
        }
        if (random(3) > 0) {
            updates[issue.number] = { day: "2026-11-19", entries: words(), ...(random(2) === 0 ? { lastChange: { day: "2026-11-17", entries: words() } } : {}) };
        }
        if (random(3) === 0) {
            issue.pulls = [{ draft: random(3) === 0, state: random(4) === 0 ? "MERGED" : "OPEN" }];
        }
    }
    return { ...world, updates, notMemberOf: ["acme/public"] };
}

// Everything drawn about the issues: rows and headings with their place, badges and updates, then the notes.
const said = (within: Element): string[] => [
    ...[...within.querySelectorAll(".rd-active__group")].map((g) => `${place(g)}${g.textContent}`),
    ...[...within.querySelectorAll(".rd-page__placeholder, .rd-lb-unreadable, .rd-active__missing")].map((e) => e.textContent!),
];

async function showOwnPage(gateway: GitHubGateway): Promise<string[]> {
    await act(async () => {
        render(<ActiveSprintPageFor gateway={gateway} />, root);
    });
    await settle();
    const own: string[] = said(root.querySelector(".rd-active")!);
    render(null, root);
    return own;
}

// Repositories that are each their own project, with one saved issue each.
const apart = (count: number): string[] => Array.from({ length: count }, (_, at) => `acme/r${String(at).padStart(2, "0")}`);
const apartWorld = (repos: string[]): FakeWorld => ({
    sprints: [{ ...NOW, origin: "raiden" }],
    issues: repos.map((r, at) => ({ number: at + 1, repo: r })),
    assignments: repos.map((_, at): [number, number] => [at + 1, 1]),
});

const idsOf = (request: GitHubRequest): string[] => (request.body as { variables: { ids: string[] } }).variables.ids;
const followRead = (request: GitHubRequest): "updates" | "pulls" | null => {
    if (request.path === "/updates/read") {
        return (request.body as { issues: string[] }).issues.length > 0 ? "updates" : null;
    }
    return (request.body as { query?: string } | undefined)?.query?.includes("query ActiveSprintPulls") ? "pulls" : null;
};
// The repository whose section a follow-up read is for, in a world of repositories apart.
const readFor = (request: GitHubRequest, repos: string[]): string => {
    if (followRead(request) === "pulls") {
        return repos[Number(idsOf(request)[0]!.slice(2)) - 1]!;
    }
    const body = request.body as { owner: string; name: string };
    return `${body.owner}/${body.name}`;
};

// Holds every follow-up read until the test releases it.
interface Held {
    gateway: GitHubGateway;
    sent: { read: "updates" | "pulls"; repo: string; release: () => void; done: boolean }[];
}
function held(inner: GitHubGateway, repos: string[]): Held {
    const sent: Held["sent"] = [];
    return {
        sent,
        gateway: {
            async request(request: GitHubRequest): Promise<GitHubResult> {
                const read = followRead(request);
                if (read) {
                    await new Promise<void>((resolve) => {
                        const entry = { read, repo: readFor(request, repos), done: false, release: (): void => { entry.done = true; resolve(); } };
                        sent.push(entry);
                    });
                }
                return inner.request(request);
            },
        },
    };
}
const unanswered = (of: Held): string[] => [...new Set(of.sent.filter((s) => !s.done).map((s) => s.repo))].sort();

describe("status and updates in a section", () => {
    const SHARED: string[] = ["acme/widgets", "acme/zeta"];

    it("shows each issue's and epic's badge, update words, blocked mark and late message as the project's own page does (property, 460:AC1, 474:AC3, 458:G6, 458:G4, 458:G12)", async () => {
        for (let seed = 1; seed <= 60; seed++) {
            const world: FakeWorld = followWorld(seed);
            // Without a linked project each repository is its own project, so only one is set up.
            const records: string[] = world.linked ? SHARED : ["acme/widgets"];
            const own: string[] = await showOwnPage(served(world, records));
            await showSections(served(world, records), records);
            expect(sections(), `seed ${seed}`).toHaveLength(1);
            expect(said(sections()[0]!), `seed ${seed}`).toEqual(own);
            render(null, root);
        }
    }, 60000);

    it("draws a blocked mark, a late message and an In review badge in a section (460:AC1, 458:G6)", async () => {
        await showSections(
            served(
                {
                    linked: true,
                    sprints: [NOW],
                    issues: [{ number: 11, iteration: 1, pulls: [{ draft: false }] }],
                    updates: { 11: { day: "2026-11-17", entries: [{ login: "ada", words: "Waiting on review", blocked: true, savedAt: "2026-11-17T09:00:00Z" }] } },
                },
                SHARED,
            ),
            SHARED,
        );
        const section: HTMLElement = sections()[0]!;
        expect(section.querySelector(".rd-active__badge")!.textContent).toBe("In review");
        expect(section.textContent).toContain("Waiting on review");
        expect(section.textContent).toContain("Blocked");
        expect(section.textContent).toContain("No updates since");
    });

    it("names the public repositories whose updates the lead may not read and shows the others (460:AC3, 458:G12)", async () => {
        await showSections(
            served(
                {
                    linked: true,
                    sprints: [NOW],
                    issues: [{ number: 11, iteration: 1 }, { number: 12, iteration: 1, repo: "acme/public" }, { number: 13, iteration: 1, repo: "acme/docs" }],
                    updates: { 11: { day: "2026-11-20", entries: [{ login: "ada", words: "Half done" }] } },
                    notMemberOf: ["acme/public", "acme/docs"],
                },
                SHARED,
            ),
            SHARED,
        );
        expect(sections()[0]!.querySelector(".rd-lb-unreadable")!.textContent).toBe(`Updates from acme/public and acme/docs are not shown. ${NOT_A_MEMBER}`);
        expect(sections()[0]!.textContent).toContain("Half done");
    });

    it("names exactly the refusing repositories, for any set of them (property, 458:G12)", async () => {
        const repos: string[] = ["acme/widgets", "acme/one", "acme/two", "acme/three"];
        for (let seed = 1; seed <= 30; seed++) {
            const random: Random = seeded(seed);
            const issues: FakeIssue[] = Array.from({ length: 1 + random(8) }, (_, at) => ({ number: at + 1, iteration: 1, repo: repos[random(repos.length)]! }));
            const refusing: string[] = repos.slice(1).filter(() => random(2) === 0);
            await showSections(served({ linked: true, sprints: [NOW], issues, notMemberOf: refusing }, SHARED), SHARED);
            const note: string = sections()[0]!.querySelector(".rd-lb-unreadable")?.textContent ?? "";
            for (const name of repos) {
                expect(note.includes(name), `seed ${seed} ${name}`).toBe(refusing.includes(name) && issues.some((i) => i.repo === name));
            }
            render(null, root);
        }
    });

    for (const broken of ["updates", "pulls"] as const) {
        it(`keeps a section's issues, says the ${broken} are missing and repeats only that read for that section (460:AC2, 458:G17)`, async () => {
            const repos: string[] = apart(3);
            let failing: boolean = true;
            const gateway: Served = served(
                { ...apartWorld(repos), fail: (request) => (failing && followRead(request) === broken && readFor(request, repos) === repos[1] ? { ok: false, kind: "other" } : undefined) },
                repos,
            );
            await showSections(gateway, repos);
            const missing = (): string[] => sections().map((s) => s.querySelector(".rd-active__missing p")?.textContent ?? "");
            const message: string = broken === "updates" ? "The updates are missing, because Raiden could not read them." : "In review may be missing, because Raiden could not read the pull requests.";
            expect(missing()).toEqual(["", message, ""]);
            expect(sections().map((s) => s.querySelectorAll(".rd-lb-row").length)).toEqual([1, 1, 1]);
            const others: string[] = [sections()[0]!.innerHTML, sections()[2]!.innerHTML];
            const before: number = gateway.sent.length;
            failing = false;
            await act(() => void sections()[1]!.querySelector<HTMLButtonElement>(".rd-active__missing button")!.click());
            await settle();
            expect(gateway.sent.slice(before).map((r) => [followRead(r), readFor(r, repos)])).toEqual([[broken, repos[1]]]);
            expect(missing()).toEqual(["", "", ""]);
            expect([sections()[0]!.innerHTML, sections()[2]!.innerHTML]).toEqual(others);
        });
    }

    it("reads the updates and pull requests of at most four sections at once, from the top (458:G14)", async () => {
        const repos: string[] = apart(10);
        const holding: Held = held(served(apartWorld(repos), repos), repos);
        await showSections(holding.gateway, repos);
        expect(sections()).toHaveLength(10);
        expect(unanswered(holding)).toEqual(repos.slice(0, 4));
        expect(holding.sent).toHaveLength(8);
        // One of a section's two reads does not free its place.
        await act(async () => holding.sent.find((s) => s.repo === repos[1])!.release());
        await settle();
        expect(holding.sent).toHaveLength(8);
        await act(async () => holding.sent.filter((s) => s.repo === repos[1] && !s.done).forEach((s) => s.release()));
        await settle();
        expect(unanswered(holding)).toEqual([repos[0], repos[2], repos[3], repos[4]]);
    });

    it("never lets more than four sections read at once, in any order of answers (property, 458:G14)", async () => {
        for (let seed = 1; seed <= 200; seed++) {
            const random: Random = seeded(seed);
            const turnOf: TurnOf = sectionTurns(LOAD_LIMIT);
            const running: { section: string; finish: () => void }[] = [];
            const firsts: string[] = [];
            let waiting: number = 0;
            const ask = (section: string): void => {
                waiting++;
                turnOf(section)(
                    () =>
                        new Promise<void>((finish) => {
                            waiting--;
                            firsts.push(section);
                            running.push({ section, finish });
                        }),
                );
            };
            const count: number = 1 + random(12);
            for (let at = 0; at < count; at++) {
                ask(`s${at}`);
                ask(`s${at}`);
            }
            const order: string[] = [...new Set(firsts)];
            expect(order, `seed ${seed}`).toEqual(Array.from({ length: Math.min(count, LOAD_LIMIT) }, (_, at) => `s${at}`));
            let retries: number = 6;
            while (running.length > 0) {
                expect(new Set(running.map((r) => r.section)).size, `seed ${seed}`).toBeLessThanOrEqual(LOAD_LIMIT);
                running.splice(random(running.length), 1)[0]!.finish();
                await Promise.resolve();
                await Promise.resolve();
                if (retries > 0 && random(3) === 0) {
                    retries--;
                    ask(`s${random(count)}`);
                }
            }
            expect(waiting, `seed ${seed}`).toBe(0);
            expect(new Set(firsts).size, `seed ${seed}`).toBe(count);
        }
    });

    it("starts no further read once the lead has left the page (458:G19)", async () => {
        const repos: string[] = apart(10);
        const holding: Held = held(served(apartWorld(repos), repos), repos);
        await showSections(holding.gateway, repos);
        const started: number = holding.sent.length;
        await act(async () => render(null, root));
        holding.sent.forEach((s) => s.release());
        await settle();
        expect(holding.sent).toHaveLength(started);
    });

    it("never shows an earlier person's updates (458:G19)", async () => {
        const repos: string[] = apart(2);
        const world = (words: string): FakeWorld => ({ ...apartWorld(repos), updates: { 1: { day: "2026-11-20", entries: [{ login: "ada", words }] } } });
        const first: Held = held(served(world("Earlier words"), repos), repos);
        await showSections(first.gateway, repos);
        await act(async () => {
            render(<AllProjectsSprintPage gateway={served(world("Later words"), repos)} login="bea" reachable={repos.map(repo)} complete />, root);
        });
        await settle();
        await act(async () => first.sent.forEach((s) => s.release()));
        await settle();
        expect(root.textContent).toContain("Later words");
        expect(root.textContent).not.toContain("Earlier words");
    });
});

const prefs: PreferenceStore = { get: async () => undefined, set: async () => undefined };
async function app(gateway: GitHubGateway, store: RepoStore, banner: boolean = true): Promise<void> {
    const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
    await act(async () => {
        unmount = await mountApp(root, { prefs, signIn, gateway, repo: store, ...(banner ? { banner: { icon: "r.png" } } : {}) });
    });
    await settle();
}
const nav = async (label: string): Promise<void> => {
    const menu = [...root.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Navigation");
    if (menu && root.querySelector(".rd-mobile-nav")) await act(() => void menu.click());
    await act(() => void [...root.querySelectorAll<HTMLElement>(".rd-nav-item")].find((b) => b.getAttribute("aria-label") === label)!.click());
    await settle();
};

describe("Active Sprint in the web view", () => {
    const world = (): FakeWorld => ({ linked: true, sprints: [NOW], issues: [{ number: 11, iteration: 1 }] });
    const SHARED: string[] = ["acme/widgets", "acme/zeta"];

    it("shows every project when Active Sprint is opened with All Projects chosen (459:AC1)", async () => {
        const store: RepoStore = createRepoStore(repo("acme/widgets"));
        await app(served(world(), SHARED), store);
        await act(() => store.setAllProjects());
        await settle();
        await nav("Active Sprint");
        expect(root.querySelector(".rd-pick-prompt")).toBeNull();
        expect(sections().map((s) => s.querySelector("h2")!.textContent)).toEqual(["Platform Sprint 1 · Nov 16 – Nov 29"]);
    });

    it("keeps the pick prompt on Roadmap and Features, with no current repository (458:G28)", async () => {
        const store: RepoStore = createRepoStore(repo("acme/widgets"));
        const gateway: Served = served(world(), SHARED);
        await app(gateway, store);
        await act(() => store.setAllProjects());
        await settle();
        for (const label of ["Timeline", "Features"]) {
            await nav(label);
            expect(root.querySelector(".rd-pick-prompt")!.textContent, label).toBe("Pick a repository to see its work.");
        }
        expect(store.get()).toBeNull();
    });

    it("offers no All Projects in a host with no banner, as the extension has none (458:G29)", async () => {
        const gateway: Served = served(world(), SHARED);
        await app(gateway, createRepoStore(repo("acme/widgets")), false);
        await nav("Active Sprint");
        expect(root.textContent).not.toContain("All Projects");
        expect(root.querySelector(".rd-all-sprint")).toBeNull();
        expect(gateway.sent.some((r) => r.path === RECORDS_PATH)).toBe(false);
    });
});

describe("picking All Projects", () => {
    const world = (): FakeWorld => ({ linked: true, sprints: [NOW], issues: [{ number: 11, iteration: 1 }] });
    const SHARED: string[] = ["acme/widgets", "acme/zeta"];
    const OTHERS: string[] = ["Timeline", "Features", "Settings"];

    function memory(): PreferenceStore {
        const data: Record<string, unknown> = {};
        return { get: async (key) => data[key], set: async (key, value) => void (data[key] = value) };
    }
    async function web(remembered: PreferenceStore, store: RepoStore = createRepoStore(repo("acme/widgets"))): Promise<RepoStore> {
        const signIn = createSignInController({ status: async () => "ada", signIn: async () => ({ login: "ada" }) });
        await act(async () => {
            unmount = await mountApp(root, { prefs: remembered, signIn, gateway: served(world(), SHARED), repo: store, banner: { icon: "r.png" } });
        });
        await settle();
        return store;
    }
    async function pick(value: string): Promise<void> {
        await act(() => root.querySelector<HTMLButtonElement>(".rd-banner .rd-breadcrumb")!.click());
        const entry = [...root.querySelectorAll<HTMLElement>(".rd-search-menu [role=option]")].find((o) => o.textContent === value)!;
        await act(() => entry.click());
        await settle();
    }
    const current = (): string | null => root.querySelector('.rd-nav-item[aria-current="page"]')!.getAttribute("aria-label");
    const breadcrumb = (): string => root.querySelector(".rd-banner .rd-breadcrumb")!.textContent!;
    const headings = (): string[] => sections().map((s) => s.querySelector("h2")!.textContent!);
    const EVERY: string[] = ["Platform Sprint 1 · Nov 16 – Nov 29"];

    it("keeps Active Sprint open and shows every project, and the breadcrumb reads All Projects (458:G23)", async () => {
        const store: RepoStore = await web(memory());
        expect(current()).toBe("Active Sprint");
        await pick("All Projects");
        expect(store.allProjects()).toBe(true);
        expect(current()).toBe("Active Sprint");
        expect(headings()).toEqual(EVERY);
        expect(breadcrumb()).toBe("All Projects");
    });

    it("opens Active Sprint for All Projects on a reload, also after Grooming was open (458:G24)", async () => {
        for (const leftOn of ["Active Sprint", "Grooming"]) {
            const remembered: PreferenceStore = memory();
            await web(remembered);
            await nav(leftOn);
            await pick("All Projects");
            expect(current(), leftOn).toBe(leftOn);
            unmount!();
            unmount = undefined;
            const store: RepoStore = await web(remembered, createRepoStore(null));
            expect(store.allProjects(), leftOn).toBe(true);
            expect(current(), leftOn).toBe("Active Sprint");
            expect(headings(), leftOn).toEqual(EVERY);
            expect(breadcrumb(), leftOn).toBe("All Projects");
            unmount!();
            unmount = undefined;
        }
    });

    it("opens Grooming from Roadmap, Features and Settings (458:G25)", async () => {
        await web(memory());
        for (const from of OTHERS) {
            await pick("acme/widgets");
            await nav(from);
            await pick("All Projects");
            expect(current(), from).toBe("Grooming");
            expect(root.querySelector("[data-page=all-projects]"), from).not.toBeNull();
        }
    });

    it("keeps Active Sprint or Grooming and leaves any other page for Grooming, over random picks (property, 458:G23, 458:G25)", async () => {
        const pages: string[] = ["Active Sprint", "Grooming", ...OTHERS];
        for (let seed = 1; seed <= 8; seed++) {
            const random: Random = seeded(seed);
            await web(memory());
            let page: string = "Active Sprint";
            let all: boolean = false;
            for (let step = 0; step < 14; step++) {
                const action: number = random(4);
                if (action < 2) {
                    page = pages[random(pages.length)]!;
                    await nav(page);
                } else if (action === 2) {
                    await pick("All Projects");
                    if (!all && page !== "Active Sprint") page = "Grooming";
                    all = true;
                } else {
                    await pick("acme/widgets");
                    all = false;
                }
                expect(current(), `seed ${seed}, step ${step}`).toBe(page);
            }
            unmount!();
            unmount = undefined;
        }
    }, 60000);
});

describe("what already worked", () => {
    it("loads one repository's sprint as its access question and list read together do (property, 458:G26)", async () => {
        const widgets: Repo = repo("acme/widgets");
        for (let seed = 1; seed <= 80; seed++) {
            const gateway: Served = served(randomWorld(seed), []);
            const sync = await defaultActiveReads.sync(gateway, widgets);
            expect(sync.ok).toBe(true);
            if (sync.ok) {
                expect(await loadActiveSprint(gateway, widgets, TODAY), `seed ${seed}`).toEqual(await defaultActiveReads.list(gateway, widgets, sync, TODAY));
            }
        }
    });

    it("keeps the single-repository page's title, headings and badges (458:G26)", async () => {
        await act(async () => {
            render(<ActiveSprintPageFor gateway={served({ linked: true, sprints: [NOW], issues: [{ number: 1, issueType: "Epic", iteration: 1 }, { number: 11, iteration: 1, parent: 1 }] }, [])} />, root);
        });
        await settle();
        expect(root.querySelector("h1")!.textContent).toBe("Sprint 1 · Nov 16 – Nov 29");
        expect(root.querySelectorAll("h2.rd-active__name")).toHaveLength(1);
        expect(root.querySelectorAll(".rd-active__badge").length).toBe(2);
    });

    it("keeps Grooming's projects, lead repositories and failures for any repositories (property, 458:G27)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const reads: ActiveReads = caseReads(world);
            const out = await loadRepositories(never, world.repos.map((c) => repo(c.name)), undefined, undefined, {
                sync: reads.sync,
                backlog: async () => ({ ok: true, issues: [], hidden: 0 }),
                sprintValues: async (_g, issues) => ({ ok: true, issues, hidden: 0 }),
                projectTitle: reads.projectTitle,
            });
            const synced: RepoCase[] = world.repos.filter((c) => c.sync === "ok").sort((a, b) => a.name.localeCompare(b.name));
            const leads: Map<string, string> = new Map();
            for (const c of synced) {
                const name: string = c.project === null ? c.name : TITLES[c.project]!;
                if (c.project === null || !world.untitled.has(c.project)) {
                    leads.set(name, leads.get(name) ?? c.name);
                }
            }
            expect(out.origins.map((o) => [o.name, full(o.lead)]), `seed ${seed}`).toEqual([...leads].sort((a, b) => a[0].localeCompare(b[0])));
            const failed: string[] = world.repos.filter((c) => c.sync === "failed" || (c.sync === "ok" && c.project !== null && world.untitled.has(c.project))).map((c) => c.name);
            expect(out.failed.map(full), `seed ${seed}`).toEqual(failed.sort((a, b) => a.localeCompare(b)));
        }
    });

    it("keeps Grooming's All Projects load: it asks no access question and reads through the lead repository (458:G27)", async () => {
        const gateway: Served = served({ linked: true, sprints: [NOW], issues: [{ number: 11, iteration: 1 }], notMemberOf: ["acme/widgets"] }, ["acme/widgets", "acme/zeta"]);
        const found = await findRepositories(gateway, [repo("acme/widgets"), repo("acme/zeta")]);
        const out = await loadRepositories(gateway, found.ok ? found.repos : [], undefined, undefined, defaultReads);
        expect(out.origins.map((o) => [o.name, full(o.lead)])).toEqual([["Platform", "acme/widgets"]]);
        expect(gateway.sent.some((r) => r.path === "/updates/read")).toBe(false);
    });
});

// Failures, the count and Try again (epic #458, story #461).

const names = (world: Case): string[] => world.repos.map((c) => c.name).sort();
// Refused on the sync, on the access question, or on the list read its project is read through.
function refusedBy(world: Case): string[] {
    const sorted: RepoCase[] = [...world.repos].sort((a, b) => a.name.localeCompare(b.name));
    const readable = (c: RepoCase): boolean => c.sync === "ok" && c.access === "yes";
    return sorted
        .filter((c) => {
            const reading: boolean = readable(c) && sorted.find((o) => readable(o) && (o.project ?? o.name) === (c.project ?? c.name)) === c;
            return c.sync === "refused" || c.access === "refused" || (reading && world.lists.get(c.name) === "refused");
        })
        .map((c) => c.name);
}

// The repositories the record's rules name as failed, worked out apart from the load.
function expectedFailed(world: Case): string[] {
    const left: RepoCase[] = world.repos.filter((c) => c.sync !== "refused" && c.access !== "refused" && c.sync !== "no-sprint");
    const failed: Set<string> = new Set(left.filter((c) => c.sync === "failed" && c.access !== "not-member").map((c) => c.name));
    const groups: Map<string, RepoCase[]> = new Map();
    for (const c of left.filter((c) => c.sync === "ok").sort((a, b) => a.name.localeCompare(b.name))) {
        const key: string = c.project ?? c.name;
        groups.set(key, [...(groups.get(key) ?? []), c]);
    }
    for (const members of groups.values()) {
        members.filter((c) => c.access === "failed").forEach((c) => failed.add(c.name));
        const reading: RepoCase | undefined = members.find((c) => c.access === "yes");
        const project: string | null = members[0]!.project;
        if (!reading) {
            if (members.some((c) => c.access === "failed")) {
                members.forEach((c) => failed.add(c.name));
            }
        } else if (world.lists.get(reading.name) === "refused") {
            members.forEach((c) => failed.delete(c.name));
        } else if (world.lists.get(reading.name) === "failed" || (project !== null && world.untitled.has(project))) {
            members.forEach((c) => failed.add(c.name));
        }
    }
    return [...failed].sort();
}

// The same repositories on a later attempt: any answer may have changed, but not a repository's project.
function later(world: Case, seed: number): Case {
    const next: Case = randomCase(seed);
    const random: Random = seeded(seed + 7);
    const pick = <T,>(list: T[]): T => list[random(list.length)]!;
    return {
        repos: world.repos.map((c) => ({
            name: c.name,
            project: c.project,
            sync: pick<SyncKind>(["ok", "ok", "ok", "no-sprint", "refused", "failed"]),
            access: pick<AccessKind>(["yes", "yes", "not-member", "refused", "failed"]),
        })),
        untitled: next.untitled,
        lists: new Map(world.repos.map((c) => [c.name, pick<ListKind>(["ok", "ok", "ok", "refused", "failed"])])),
    };
}

describe("repositories that did not load", () => {
    it("names exactly the repositories that failed and have no explanation of their own (property, 458:G15)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            expect(out.failed.map(full).sort(), `seed ${seed}`).toEqual(expectedFailed(world));
            expect(shape(out.sections), `seed ${seed}`).toEqual(expected(world).sections);
        }
    });

    it("names a project's repositories as failed, and explains nothing, when a question failed and none may be read (property, 458:G9)", async () => {
        let seen: number = 0;
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            for (const project of ["P1", "P2", "P3"]) {
                const left: RepoCase[] = world.repos.filter((c) => c.project === project && c.sync === "ok" && c.access !== "refused");
                if (left.some((c) => c.access === "failed") && !left.some((c) => c.access === "yes")) {
                    seen++;
                    expect(out.failed.map(full), `seed ${seed}`).toEqual(expect.arrayContaining(left.map((c) => c.name)));
                    expect(out.sections.map((s) => s.key), `seed ${seed}`).not.toContain(`project:${project}`);
                }
            }
        }
        expect(seen).toBeGreaterThan(0);
    });

    it("never names a repository GitHub refused, on any request (property, 461:AC3, 458:G11)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const out: ActiveProjects = await load(world);
            const named: string[] = [...out.failed.map(full), ...out.sections.map((s) => s.name), ...out.sections.flatMap((s) => (s.content ? [full(s.content.repo)] : []))];
            for (const name of refusedBy(world)) {
                expect(named, `seed ${seed}`).not.toContain(name);
            }
        }
    });

    it("counts each repository once, when both of its answers have arrived (property, 461:AC1, 458:G13)", async () => {
        for (let seed = 1; seed <= 60; seed++) {
            const world: Case = randomCase(seed);
            const reads: ActiveReads = caseReads(world);
            const answered: Map<string, number> = new Map();
            const answer = (r: Repo): void => void answered.set(full(r), (answered.get(full(r)) ?? 0) + 1);
            const seen: [number, number][] = [];
            await loadActiveProjects(
                never,
                names(world).map(repo),
                TODAY,
                {
                    ...reads,
                    sync: async (g, r) => (answer(r), reads.sync(g, r)),
                    access: async (g, r, t) => (await new Promise((done) => setTimeout(done, 0)), answer(r), reads.access(g, r, t)),
                },
                () => true,
                undefined,
                (loaded, total) => {
                    expect([...answered.values()].filter((n) => n === 2).length, `seed ${seed}`).toBeGreaterThanOrEqual(loaded);
                    seen.push([loaded, total]);
                },
            );
            expect(seen, `seed ${seed}`).toEqual(Array.from({ length: world.repos.length + 1 }, (_, at) => [at, world.repos.length]));
        }
    });

    it("reloads only the failed repositories and never touches a section that shows issues (property, 461:AC2, 458:G15, 458:G16)", async () => {
        for (const seed of SEEDS) {
            const world: Case = randomCase(seed);
            const memory: ActiveMemory = activeMemory();
            const first: ActiveProjects = await loadActiveProjects(never, names(world).map(repo), TODAY, caseReads(world), () => true, memory);
            const then: Case = later(world, seed + 1000);
            const reads: ActiveReads = caseReads(then);
            const synced: string[] = [];
            const second: ActiveProjects = await loadActiveProjects(
                never,
                first.failed,
                TODAY,
                { ...reads, sync: async (g, r) => (synced.push(full(r)), reads.sync(g, r)) },
                () => true,
                memory,
            );
            const retried: string[] = first.failed.map(full);
            expect([...synced].sort(), `seed ${seed}`).toEqual([...retried].sort());
            for (const name of second.failed.map(full)) {
                expect(retried, `seed ${seed}`).toContain(name);
            }
            const after: Map<string, ProjectSection> = new Map(second.sections.map((s) => [s.key, s]));
            expect(after.size, `seed ${seed}`).toBe(second.sections.length);
            for (const section of first.sections) {
                if (section.content) {
                    expect(after.get(section.key), `seed ${seed} ${section.name}`).toBe(section);
                } else if (after.get(section.key) !== section) {
                    // An explained section changes only when a readable repository of its project loaded.
                    const projects: string[] = then.repos
                        .filter((c) => section.key === `project:${c.project}` || section.name === c.name)
                        .map((c) => (c.project ? `project:${c.project}` : `repo:${c.name}`));
                    expect(second.sections.some((s) => s.content && projects.includes(s.key)), `seed ${seed} ${section.name}`).toBe(true);
                }
            }
            expect(second.sections.map((s) => s.name), `seed ${seed}`).toEqual(second.sections.map((s) => s.name).sort((a, b) => a.localeCompare(b)));
        }
    });

    it("keeps an explained section when the repository tried again cannot be read (461:AC2, 458:G16)", async () => {
        const world: Case = {
            repos: [{ name: "acme/a", sync: "ok", access: "not-member", project: "P1" }, { name: "acme/b", sync: "failed", access: "failed", project: "P1" }],
            untitled: new Set(),
            lists: new Map([["acme/b", "failed"]]),
        };
        const memory: ActiveMemory = activeMemory();
        const first: ActiveProjects = await loadActiveProjects(never, names(world).map(repo), TODAY, caseReads(world), () => true, memory);
        world.repos[1] = { name: "acme/b", sync: "ok", access: "yes", project: "P1" };
        const second: ActiveProjects = await loadActiveProjects(never, first.failed, TODAY, caseReads(world), () => true, memory);
        expect(second.sections).toEqual(first.sections);
        expect(second.failed.map(full)).toEqual(["acme/b"]);
        world.lists.set("acme/b", "ok");
        const third: ActiveProjects = await loadActiveProjects(never, second.failed, TODAY, caseReads(world), () => true, memory);
        expect(shape(third.sections)).toEqual([{ name: "Zebra", explained: false, reading: "acme/b" }]);
        expect(third.failed).toEqual([]);
    });

    it("has nothing to show or to name when every repository is refused or has no sprint (property, 458:G18)", async () => {
        for (const seed of SEEDS) {
            const random: Random = seeded(seed);
            const world: Case = randomCase(seed);
            for (const c of world.repos) {
                c.sync = random(2) === 0 ? "refused" : "no-sprint";
            }
            expect(await load(world), `seed ${seed}`).toEqual({ sections: [], failed: [] });
        }
    });
});

// Discovery answers with every repository of the case; `reads` answers the rest.
function records(repos: string[], answers: boolean[] = []): GitHubGateway {
    return {
        async request(request) {
            if (request.path !== RECORDS_PATH || answers.shift() === false) {
                return { ok: false, kind: "other" };
            }
            return { ok: true, status: 200, body: { repositories: repos.map((r) => ({ owner: repo(r).owner, name: repo(r).name })) } };
        },
    };
}
async function showPage(gateway: GitHubGateway, repos: string[], reads: ActiveReads, login: string = "ada"): Promise<void> {
    await act(async () => {
        render(<AllProjectsSprintPage gateway={gateway} login={login} reachable={repos.map(repo)} complete reads={reads} />, root);
    });
    await settle();
}
const button = (label: string): HTMLButtonElement | undefined => [...root.querySelectorAll("button")].find((b) => b.textContent === label);
const press = async (): Promise<void> => {
    await act(async () => button("Try again")!.click());
    await settle();
};
const failureNote = (): string | undefined => [...root.querySelectorAll('[role="alert"]')].map((e) => e.textContent!).find((t) => t.startsWith("Could not load"));

// One repository that loads and one that fails until `heal` is called.
function oneFailing(): { world: Case; repos: string[]; heal: () => void } {
    const world: Case = {
        repos: [{ name: "acme/a", sync: "ok", access: "yes", project: "P1" }, { name: "acme/b", sync: "failed", access: "yes", project: "P2" }],
        untitled: new Set(),
        lists: new Map([["acme/a", "ok"], ["acme/b", "ok"]]),
    };
    return { world, repos: names(world), heal: () => void (world.repos[1]!.sync = "ok") };
}

describe("the page when something did not load", () => {
    it("shows how many repositories have loaded out of the total (461:AC1, 458:G13)", async () => {
        const { world, repos, heal } = oneFailing();
        heal();
        let release: () => void = () => {};
        const held: Promise<void> = new Promise((r) => (release = r));
        const reads: ActiveReads = caseReads(world);
        await showPage(records(repos), repos, { ...reads, sync: async (g, r) => (full(r) === "acme/b" && (await held), reads.sync(g, r)) });
        expect(root.querySelector('[role="status"]')!.textContent).toBe("Loaded 1 of 2");
        expect(sections()).toEqual([]);
        release();
        await settle();
        expect(root.textContent).not.toContain("Loaded 2 of 2");
        expect(sections()).toHaveLength(2);
    });

    it("shows the other projects, names what failed and adds it on Try again without reading the rest again (461:AC2, 458:G15, 458:G16)", async () => {
        const { world, repos, heal } = oneFailing();
        const reads: ActiveReads = caseReads(world);
        const synced: string[] = [];
        await showPage(records(repos), repos, { ...reads, sync: async (g, r) => (synced.push(full(r)), reads.sync(g, r)) });
        expect(sections().map((s) => s.getAttribute("aria-label"))).toEqual(["Zebra"]);
        expect(failureNote()).toBe("Could not load acme/b. Try again");
        const kept: HTMLElement = sections()[0]!;
        const before: string = kept.innerHTML;
        synced.length = 0;
        await press();
        expect(synced).toEqual(["acme/b"]);
        expect(failureNote()).toBe("Could not load acme/b. Try again");
        expect(sections()).toEqual([kept]);
        expect(kept.innerHTML).toBe(before);
        heal();
        synced.length = 0;
        await press();
        expect(synced).toEqual(["acme/b"]);
        expect(failureNote()).toBeUndefined();
        expect(sections().map((s) => s.getAttribute("aria-label"))).toEqual(["Alpha", "Zebra"]);
        expect(sections()[1]).toBe(kept);
    });

    it("does not say the lead is not a member when the question failed (458:G9)", async () => {
        const { world, repos } = oneFailing();
        world.repos[1] = { name: "acme/b", sync: "ok", access: "failed", project: "P2" };
        await showPage(records(repos), repos, caseReads(world));
        expect(failureNote()).toContain("acme/b");
        expect(root.textContent).not.toContain(NOT_A_MEMBER);
    });

    it("has no word of a repository GitHub refused (461:AC3, 458:G11)", async () => {
        const { world, repos } = oneFailing();
        world.repos[1] = { name: "acme/b", sync: "failed", access: "refused", project: "P2" };
        await showPage(records(repos), repos, caseReads(world));
        expect(root.textContent).not.toContain("acme/b");
        expect(failureNote()).toBeUndefined();
    });

    it("says that no repository has sprints, as All Projects on Grooming does (461:AC4, 458:G18)", async () => {
        const reads: ActiveReads = caseReads({ repos: [{ name: "acme/a", sync: "no-sprint", access: "yes", project: null }], untitled: new Set(), lists: new Map() });
        await showPage(records([]), ["acme/a"], reads);
        expect(root.querySelector('[role="note"]')!.textContent).toBe(NO_SPRINTS_MESSAGE);
        render(null, root);
        await showPage(records(["acme/a"]), ["acme/a"], reads);
        expect(root.querySelector('[role="note"]')!.textContent).toBe(NO_SPRINTS_MESSAGE);
    });

    it("offers Try again after a failed search, and never says there are no sprints (461:AC4, 458:G18)", async () => {
        const { world, repos, heal } = oneFailing();
        heal();
        await showPage(records(repos, [false]), repos, caseReads(world));
        expect(root.querySelector('[role="alert"]')!.textContent).toBe("Raiden could not look for your repositories. Try again");
        expect(root.textContent).not.toContain(NO_SPRINTS_MESSAGE);
        await press();
        expect(sections()).toHaveLength(2);
    });

    it("drops the answer of a Try again for an earlier person, and starts no further read once left (458:G19)", async () => {
        for (const leave of ["person", "page"]) {
            const { world, repos, heal } = oneFailing();
            const reads: ActiveReads = caseReads(world);
            let release: () => void = () => {};
            let held: Promise<void> = Promise.resolve();
            const listed: string[] = [];
            const slow: ActiveReads = {
                ...reads,
                sync: async (g, r) => (await held, reads.sync(g, r)),
                list: async (g, r, sync, t) => (listed.push(full(r)), reads.list(g, r, sync, t)),
            };
            await showPage(records(repos), repos, slow);
            held = new Promise((r) => (release = r));
            heal();
            await press();
            expect(button("Try again")!.disabled).toBe(true);
            listed.length = 0;
            if (leave === "person") {
                await showPage(records([]), repos, slow, "bea");
            } else {
                await act(async () => render(null, root));
            }
            release();
            await settle();
            expect(listed, leave).toEqual([]);
            expect(sections(), leave).toEqual([]);
            render(null, root);
        }
    });
});

describe("the carry-over section in a project's section", () => {
    const OLDER: FakeSprint = { number: 4, start: "2026-10-19", end: "2026-11-01" };
    const REPOS: string[] = ["acme/widgets", "acme/zeta"];
    // Two projects: each repository is its own, with its issues placed in Raiden's sprints.
    const twoProjects = (placed: [number: number, repo: string, sprint: FakeSprint][]): FakeWorld => ({
        sprints: [NOW, PAST].map((s) => ({ ...s, origin: "raiden" })),
        issues: placed.map(([number, r]) => ({ number, repo: r })),
        assignments: placed.map(([number, , sprint]): [number, number] => [number, sprint.number]),
    });
    const carry = (within: Element): HTMLElement | null => within.querySelector<HTMLElement>(".rd-active__carry");
    const nums = (within: Element): number[] => [...within.querySelectorAll<HTMLElement>(".rd-lb-row")].map((r) => Number(r.dataset.num));

    it("shows above that project's current issues, headed one level below the project (474:AC1)", async () => {
        const world: FakeWorld = {
            linked: true,
            sprints: [PAST, NOW],
            issues: [{ number: 5, issueType: "Epic", iteration: 1 }, { number: 11, parent: 5, iteration: 2 }, { number: 12, parent: 5, iteration: 1 }],
        };
        await showSections(served(world, REPOS), REPOS);
        const project: HTMLElement = sections()[0]!;
        const carried: HTMLElement = carry(project)!;
        expect(carried.querySelector("h3")!.textContent).toBe("Carried over");
        expect(nums(carried)).toEqual([11]);
        const current: HTMLElement = [...project.querySelectorAll<HTMLElement>(".rd-active__group")].find((g) => !carried.contains(g))!;
        expect(nums(current)).toEqual([12]);
        expect(carried.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(project.querySelectorAll("h2")).toHaveLength(1);
        expect(carried.querySelector("h4.rd-active__name")).not.toBeNull();
        expect(current.querySelector("h3.rd-active__name")).not.toBeNull();
    });

    it("shows only in the projects that have carried issues, with no empty heading elsewhere (474:AC1, 474:AC2)", async () => {
        await showSections(served(twoProjects([[1, "acme/widgets", PAST], [2, "acme/widgets", NOW], [3, "acme/zeta", NOW]]), REPOS), REPOS);
        expect(sections()).toHaveLength(2);
        const [late, onTime] = sections() as [HTMLElement, HTMLElement];
        expect(nums(carry(late)!)).toEqual([1]);
        expect(carry(onTime)).toBeNull();
        expect(onTime.textContent).not.toContain("Carried over");
        expect([...onTime.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Issues with no epic"]);
        expect(nums(onTime)).toEqual([3]);
    });

    it("holds the same carried issues, in the same order and under the same epics, as the project's own page (474:AC3)", async () => {
        const world: FakeWorld = {
            linked: true,
            sprints: [OLDER, PAST, NOW],
            issues: [
                { number: 1, issueType: "Initiative", iteration: null },
                { number: 5, issueType: "Epic", parent: 1, iteration: null },
                { number: 6, issueType: "Epic", iteration: 1 },
                { number: 11, parent: 5, iteration: 4 },
                { number: 12, parent: 5, iteration: 2 },
                { number: 13, parent: 6, iteration: 4 },
                { number: 14, parent: 6, iteration: 1 },
                { number: 15, iteration: 2 },
            ],
        };
        const carriedOf = (within: Element): string[] => drawn(carry(within)!);
        await act(async () => {
            render(<ActiveSprintPageFor gateway={served(world, REPOS)} />, root);
        });
        await settle();
        const own: string[] = carriedOf(root.querySelector(".rd-active")!);
        render(null, root);
        await showSections(served(world, REPOS), REPOS);
        expect(carriedOf(sections()[0]!)).toEqual(own);
        expect(nums(carry(sections()[0]!)!)).toEqual([12, 11, 13, 15]);
    });
});
