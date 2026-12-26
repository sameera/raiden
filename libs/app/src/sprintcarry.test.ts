// The issues carried over from ended sprints in the Active Sprint page's read (epic #414, story #415).
// The property tests generate worlds from a fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { assignBands, shownBands } from "./bandrows.tsx";
import { loadBacklog, type LiveIssue } from "./backlogload.ts";
import { carryingSprints } from "./carryover.ts";
import { syncGrooming, type Sprint } from "./groomingsync.ts";
import { groupByEpic } from "./activegroups.ts";
import { loadProjectBacklog, PROJECT_FILTER } from "./projectbacklog.ts";
import type { Repo } from "./repo.tsx";
import { loadActiveSprint, type ActiveLoad } from "./sprintread.ts";
import { loadSprintValues } from "./sprintvalues.ts";
import { fakeSprintGitHub, issueId, sprintId, type FakeIssue, type FakeSprint, type FakeSprintGitHub, type FakeWorld } from "./testing/fakesprint.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const TODAY: string = "2026-11-20";

type Random = (below: number) => number;
function seeded(seed: number): Random {
    let state: number = seed * 2654435761;
    return (below: number): number => {
        state = (Math.imul(state ^ (state >>> 15), 2246822519) + 374761393) >>> 0;
        return state % below;
    };
}
const pick = <T>(random: Random, list: T[]): T => list[random(list.length)]!;
const chance = (random: Random, percent: number): boolean => random(100) < percent;
const day = (offset: number): string => new Date(Date.UTC(2026, 10, 20 + offset)).toISOString().slice(0, 10);

const NOW: FakeSprint = { number: 1, start: "2026-11-16", end: "2026-11-29" };
const PAST: FakeSprint = { number: 2, start: "2026-11-02", end: "2026-11-15" };
const OLD: FakeSprint = { number: 3, start: "2024-01-01", end: "2024-01-14" };
const LATER: FakeSprint = { number: 4, start: "2026-11-30", end: "2026-12-13" };
const raiden = (s: FakeSprint): FakeSprint => ({ ...s, origin: "raiden" });

type Mode = "linked" | "repository" | "backlog-only" | "raiden-project";
const MODES: Mode[] = ["linked", "repository", "backlog-only", "raiden-project"];

// A world that always has a current sprint (number 9) and mostly has ended ones.
function randomWorld(seed: number, mode: Mode = MODES[seed % 4]!): FakeWorld {
    const random: Random = seeded(seed);
    const origin = (): "github" | "raiden" => (mode === "linked" && chance(random, 60) ? "github" : "raiden");
    const sprints: FakeSprint[] = Array.from({ length: random(5) }, (_, at) => {
        const start: number = random(61) - 40;
        return { number: at + 1, start: day(start), end: day(start + random(15)), origin: origin() };
    });
    sprints.push({ number: 9, start: day(-3), end: day(3), origin: origin() });
    const issues: FakeIssue[] = Array.from({ length: random(30) }, (_, at) => ({
        number: at + 1,
        state: chance(random, 35) ? "CLOSED" : "OPEN",
        repo: chance(random, 25) ? "acme/other" : "acme/widgets",
        iteration: mode === "linked" && chance(random, 60) ? pick(random, sprints).number : null,
        inProject: (mode === "linked" || mode === "backlog-only") && chance(random, 85),
        archived: chance(random, 15),
    }));
    const assignments: [number, number | null][] = issues
        .filter(() => chance(random, 65))
        .map((i) => [i.number, chance(random, 15) ? null : pick(random, sprints).number]);
    return {
        sprints,
        issues,
        assignments,
        linked: mode === "linked",
        backlogOnly: mode === "backlog-only",
        onRaiden: mode === "raiden-project",
        fieldName: chance(random, 20) ? "My Sprint" : "Sprint",
        pageSize: 1 + random(7),
    };
}
const WORLDS: number[] = Array.from({ length: 240 }, (_, at) => at + 1);

type Loaded = Extract<ActiveLoad, { ok: true }>;
async function load(gateway: FakeSprintGitHub): Promise<Loaded> {
    const answer: ActiveLoad = await loadActiveSprint(gateway, WIDGETS, TODAY);
    if (!answer.ok) {
        throw new Error(answer.cause);
    }
    return answer;
}
const numbers = (issues: LiveIssue[]): number[] => issues.map((i) => i.number).sort((a, b) => a - b);
const carried = (answer: Loaded): LiveIssue[] => answer.issues.filter((i) => answer.placed.get(i.id)!.end < TODAY);
const current = (answer: Loaded): LiveIssue[] => answer.issues.filter((i) => answer.placed.get(i.id)!.id === answer.sprint?.id);

// Grooming's placement rule, stated over the world itself: the sprint each listed issue is in.
function expected(world: FakeWorld): Map<number, FakeSprint> {
    const assigned: Map<number, number | null> = new Map(world.assignments);
    const linked: boolean = world.linked === true && !world.onRaiden;
    const project: boolean = (world.linked === true || world.backlogOnly === true) && !world.onRaiden;
    const out: Map<number, FakeSprint> = new Map();
    for (const i of world.issues) {
        const member: boolean = project ? (i.inProject ?? true) && (i.state === "CLOSED" || !i.archived) : (i.repo ?? "acme/widgets") === "acme/widgets";
        const iteration: FakeSprint | undefined = linked && (i.inProject ?? true) ? world.sprints.find((s) => s.number === i.iteration && s.origin !== "raiden") : undefined;
        const named: FakeSprint | undefined = world.sprints.find((s) => s.number === assigned.get(i.number));
        const placed: FakeSprint | undefined = linked ? (iteration ?? (named?.origin === "raiden" ? named : undefined)) : named;
        if (member && !i.hidden && placed) {
            out.set(i.number, placed);
        }
    }
    return out;
}
const state = (world: FakeWorld, number: number): string => world.issues.find((i) => i.number === number)!.state ?? "OPEN";

// The open issues Grooming loads and places in a sprint that ended before today, by its own reads and rules.
async function groomingCarried(world: FakeWorld): Promise<number[]> {
    // Full pages: Grooming's repository search stops after a set number of them, as GitHub's does at 1,000 (D1).
    const gateway: FakeSprintGitHub = fakeSprintGitHub({ ...world, pageSize: 100 });
    const sync = await syncGrooming(gateway, WIDGETS);
    if (!sync.ok) {
        throw new Error(sync.cause);
    }
    const source = sync.onRaiden ? null : sync.source;
    const backlog = sync.backlogProject && !sync.onRaiden ? await loadProjectBacklog(gateway, sync.backlogProject, source) : await loadBacklog(gateway, WIDGETS);
    if (!backlog.ok) {
        throw new Error(backlog.cause);
    }
    let issues: LiveIssue[] = backlog.issues;
    if (source && !("sprintSource" in backlog && backlog.sprintSource)) {
        const read = await loadSprintValues(gateway, issues, source);
        if (!read.ok) {
            throw new Error(read.cause);
        }
        issues = read.issues;
    }
    const bands = shownBands(assignBands(issues, sync.sprints, source), sync.sprints, sync.assignments, source !== null);
    const held: Set<string> = carryingSprints(sync.sprints, bands, TODAY);
    return numbers(issues.filter((i) => i.inQuery && held.has(bands.get(i.id) ?? "")));
}

const isOpenItems = (request: GitHubRequest): boolean => (request.body as { variables?: { filter?: unknown } }).variables?.filter === PROJECT_FILTER;
const ids = (request: GitHubRequest): string[] => (request.body as { variables: { ids: string[] } }).variables.ids;
const variables = (gateway: FakeSprintGitHub, operation: string): Record<string, unknown>[] =>
    gateway.requests.filter((_, at) => gateway.operations[at] === operation).map((r) => (r.body as { variables: Record<string, unknown> }).variables);

describe("which issues are carried over", () => {
    it("lists every open issue Grooming's carry-over band shows, in every mode, across worlds (414:G1)", async () => {
        const seen: Set<Mode> = new Set();
        for (const seed of WORLDS) {
            const world: FakeWorld = randomWorld(seed);
            const want: number[] = await groomingCarried(world);
            expect(numbers(carried(await load(fakeSprintGitHub(world)))), `seed ${seed}`).toEqual(want);
            if (want.length > 0) {
                seen.add(MODES[seed % 4]!);
            }
        }
        expect([...seen].sort()).toEqual([...MODES].sort());
    });

    it("carries an issue only when it is open and placed in a sprint that ended before today, across worlds (414:G2)", async () => {
        for (const seed of WORLDS) {
            const world: FakeWorld = randomWorld(seed);
            const answer = await load(fakeSprintGitHub(world));
            const placed: Map<number, FakeSprint> = expected(world);
            const want: number[] = [...placed].filter(([n, s]) => s.end < TODAY && state(world, n) === "OPEN").map(([n]) => n).sort((a, b) => a - b);
            expect(numbers(carried(answer)), `seed ${seed}`).toEqual(want);
            for (const issue of answer.issues) {
                expect(answer.placed.get(issue.id)!.id, `seed ${seed} #${issue.number}`).toBe(sprintId(placed.get(issue.number)!));
            }
        }
    });

    it("does not carry a sprint that ends today, and carries one that ended yesterday (414:G2)", async () => {
        for (const linked of [true, false]) {
            const sprints: FakeSprint[] = [NOW, { number: 5, start: "2026-11-01", end: "2026-11-20" }, { number: 6, start: "2026-11-01", end: "2026-11-19" }].map((s) => (linked ? s : raiden(s)));
            const answer = await load(fakeSprintGitHub({
                linked,
                // The sprint ending today starts earliest, so it is the current one; a second one also ends today.
                sprints: [...sprints, { number: 7, start: "2026-11-02", end: "2026-11-20", ...(linked ? {} : { origin: "raiden" }) }],
                issues: [{ number: 1, iteration: 7 }, { number: 2, iteration: 6 }],
                assignments: linked ? [] : [[1, 7], [2, 6]],
            }));
            expect(numbers(answer.issues), `linked ${linked}`).toEqual([2]);
        }
    });

    it("joins ended project sprints and ended Raiden sprints, across repositories (414:G1)", async () => {
        const answer = await load(fakeSprintGitHub({
            linked: true,
            sprints: [NOW, PAST, raiden(OLD)],
            issues: [{ number: 1, iteration: 1 }, { number: 2, iteration: 2, repo: "acme/other" }, { number: 3 }, { number: 4, repo: "acme/other" }],
            assignments: [[3, 3], [4, 3]],
        }));
        expect(numbers(carried(answer))).toEqual([2, 3, 4]);
    });

    it("leaves out a closed issue of an ended sprint and an archived open one (414:G2)", async () => {
        for (const linked of [true, false]) {
            const answer = await load(fakeSprintGitHub({
                linked,
                sprints: linked ? [NOW, PAST] : [raiden(NOW), raiden(PAST)],
                issues: [{ number: 1, iteration: 2, state: "CLOSED" }, { number: 2, iteration: 2, archived: true }, { number: 3, iteration: 2 }],
                assignments: linked ? [] : [[1, 2], [2, 2], [3, 2]],
            }));
            expect(numbers(answer.issues), `linked ${linked}`).toEqual(linked ? [3] : [2, 3]);
        }
    });

    it("never carries an issue whose iteration names the current or a later sprint, whatever Raiden saved (414:G4)", async () => {
        for (const currentOrigin of ["github", "raiden"] as const) {
            for (const fieldName of ["Sprint", "My Sprint", ""]) {
                for (const issueState of ["OPEN", "CLOSED"] as const) {
                    const sprints: FakeSprint[] = [{ ...NOW, origin: currentOrigin }, PAST, LATER, raiden(OLD)];
                    const iterations: (number | null)[] = [currentOrigin === "github" ? 1 : null, 4, 2, null];
                    const answer = await load(fakeSprintGitHub({
                        linked: true,
                        fieldName,
                        sprints,
                        issues: iterations.map((iteration, at) => ({ number: at + 1, iteration, state: issueState })),
                        assignments: iterations.map((_, at) => [at + 1, 3]),
                    }));
                    const by: [number, string][] = answer.issues.map((i): [number, string] => [i.number, answer.placed.get(i.id)!.id]).sort((a, b) => a[0] - b[0]);
                    const want: [number, string][] = [];
                    if (currentOrigin === "github") {
                        want.push([1, sprintId(NOW)]);
                    }
                    if (issueState === "OPEN") {
                        want.push([3, sprintId(PAST)]);
                        if (currentOrigin === "raiden") {
                            want.push([1, sprintId(raiden(OLD))]);
                        }
                        want.push([4, sprintId(raiden(OLD))]);
                    }
                    expect(by, `${currentOrigin} ${fieldName} ${issueState}`).toEqual(want.sort((a, b) => a[0] - b[0]));
                }
            }
        }
    });

    it("sets no limit on the number of carried issues or the age of their sprints (414:G5)", async () => {
        for (const linked of [true, false]) {
            const issues: FakeIssue[] = Array.from({ length: 1300 }, (_, at) => ({ number: at + 1, iteration: 3, state: at % 5 === 0 ? "OPEN" : "CLOSED" }));
            const gateway = fakeSprintGitHub({
                linked,
                sprints: linked ? [NOW, OLD] : [raiden(NOW), raiden(OLD)],
                issues,
                assignments: linked ? [] : issues.map((i) => [i.number, 3]),
                pageSize: 100,
            });
            expect(carried(await load(gateway)).length, `linked ${linked}`).toBe(260);
        }
    });
});

describe("an issue that moves while the page loads", () => {
    it("lists each issue once and loses none, in both directions and answer orders, across worlds (414:G3)", async () => {
        for (let seed = 1; seed <= 80; seed++) {
            for (const first of ["current", "open"]) {
                const random: Random = seeded(seed);
                const currentOrigin: "github" | "raiden" = seed % 4 === 0 ? "raiden" : "github";
                const sprints: FakeSprint[] = [{ ...NOW, origin: currentOrigin }, PAST];
                const issues: FakeIssue[] = Array.from({ length: 1 + random(10) }, (_, at) => ({ number: at + 1, iteration: chance(random, 50) ? 1 : 2 }));
                // Under a Raiden current sprint each keeps its saved assignment to it, and an iteration overrides that.
                const assignments: [number, number | null][] = currentOrigin === "raiden" ? issues.map((i) => [i.number, 1]) : [];
                if (currentOrigin === "raiden") {
                    issues.forEach((i) => (i.iteration = i.iteration === 1 ? null : i.iteration));
                }
                const moved: FakeIssue[] = issues.filter(() => chance(random, 50));
                let done: boolean = false;
                const world: FakeWorld = { linked: true, sprints, issues, assignments, pageSize: 100 };
                world.fail = (request, operation) => {
                    if (operation !== "ActiveSprintItems" && operation !== "ActiveSprintAssigned") {
                        return undefined;
                    }
                    const side: string = operation === "ActiveSprintItems" && isOpenItems(request) ? "open" : "current";
                    if (side === first) {
                        return undefined;
                    }
                    return (async (): Promise<undefined> => {
                        await new Promise((r) => setTimeout(r, 1));
                        if (!done) {
                            done = true;
                            for (const i of moved) {
                                // Between a project sprint's two iterations, or on to the ended one.
                                i.iteration = i.iteration === 2 ? (currentOrigin === "github" ? 1 : null) : 2;
                            }
                        }
                        return undefined;
                    })() as unknown as Promise<GitHubResult>;
                };
                const answer = await load(fakeSprintGitHub(world));
                const listed: string[] = answer.issues.map((i) => i.id);
                expect(new Set(listed).size, `seed ${seed} ${first}`).toBe(listed.length);
                expect(numbers(answer.issues), `seed ${seed} ${first}`).toEqual(numbers(issues as unknown as LiveIssue[]));
            }
        }
    });

    it("shows one unmarked row when the current-sprint copy is closed and the open-items copy is open (414:G3, 414:G2)", async () => {
        const issue: FakeIssue = { number: 1, iteration: 1, state: "CLOSED" };
        const world: FakeWorld = { linked: true, sprints: [NOW, PAST], issues: [issue] };
        world.fail = (request, operation) => {
            if (operation !== "ActiveSprintItems" || !isOpenItems(request)) {
                return undefined;
            }
            return (async (): Promise<undefined> => {
                await new Promise((r) => setTimeout(r, 1));
                issue.state = "OPEN";
                return undefined;
            })() as unknown as Promise<GitHubResult>;
        };
        const answer = await load(fakeSprintGitHub(world));
        expect(answer.issues.map((i) => [i.number, i.state])).toEqual([[1, "CLOSED"]]);
        expect(carried(answer)).toEqual([]);
    });
});

describe("what the read asks for", () => {
    it("reads nothing extra when no sprint has ended (414:G25, 414:G28)", async () => {
        for (const linked of [true, false]) {
            const gateway = fakeSprintGitHub({ linked, sprints: linked ? [NOW, LATER] : [raiden(NOW), raiden(LATER)], issues: [{ number: 1, iteration: 1 }], assignments: [[1, 1]] });
            await load(gateway);
            expect(gateway.operations.filter((o) => o.startsWith("ActiveSprint"))).toEqual([linked ? "ActiveSprintItems" : "ActiveSprintAssigned"]);
        }
    });

    it("reads the open items once beside the current sprint, and one assignment read without a source (414:G1)", async () => {
        const linked = fakeSprintGitHub({ linked: true, sprints: [NOW, PAST, OLD], issues: [{ number: 1, iteration: 1 }] });
        await load(linked);
        expect(variables(linked, "ActiveSprintItems").map((v) => v.filter)).toEqual(["sprint:\"Sprint 1\"", PROJECT_FILTER]);
        const saved = fakeSprintGitHub({ sprints: [raiden(NOW), raiden(PAST), raiden(OLD)], issues: [{ number: 1 }, { number: 2 }], assignments: [[1, 1], [2, 3]] });
        await load(saved);
        expect(saved.operations.filter((o) => o.startsWith("ActiveSprint"))).toEqual(["ActiveSprintAssigned"]);
    });

    it("sends no GitHub project request on a Raiden Project with ended sprints, across worlds (414:G25)", async () => {
        for (const seed of WORLDS) {
            const gateway = fakeSprintGitHub(randomWorld(seed, "raiden-project"));
            await load(gateway);
            for (const request of gateway.requests.filter((r) => r.to !== "backend")) {
                expect((request.body as { query: string }).query, `seed ${seed}`).not.toMatch(/project/i);
            }
        }
    });

    it("writes nothing to GitHub or Raiden, across worlds (414:G26)", async () => {
        for (const seed of WORLDS) {
            const gateway = fakeSprintGitHub(randomWorld(seed));
            await load(gateway);
            for (const request of gateway.requests) {
                if (request.to === "backend") {
                    expect(["/grooming/sync", "/updates/read"], `seed ${seed}`).toContain(request.path);
                } else {
                    expect((request.body as { query: string }).query, `seed ${seed}`).not.toMatch(/mutation/i);
                }
            }
        }
    });
});

describe("a failed read with ended sprints", () => {
    const worlds: FakeWorld[] = [
        { linked: true, sprints: [NOW, PAST], issues: [{ number: 1, iteration: 1 }, { number: 2, iteration: 2 }] },
        { linked: true, sprints: [raiden(NOW), PAST], issues: [{ number: 1 }, { number: 2, iteration: 2 }], assignments: [[1, 1]] },
        { sprints: [raiden(NOW), raiden(PAST)], issues: Array.from({ length: 150 }, (_, at) => ({ number: at + 1 })), assignments: Array.from({ length: 150 }, (_, at) => [at + 1, 2]) },
    ];

    it("gives one cause and no issue, whichever request fails, and reads everything on the next load (414:G6, 414:G24)", async () => {
        for (const world of worlds) {
            const clean = fakeSprintGitHub(world);
            const whole: number = (await load(clean)).issues.length;
            const requests: number = clean.requests.length;
            for (let failing = 0; failing < requests; failing++) {
                let seen: number = 0;
                const gateway = fakeSprintGitHub({ ...world, fail: () => (seen++ === failing ? { ok: false, kind: "rate-limit" } : undefined) });
                expect(await loadActiveSprint(gateway, WIDGETS, TODAY)).toEqual({ ok: false, cause: "rate-limit" });
                expect((await load(gateway)).issues.length).toBe(whole);
            }
        }
    });

    it("gives the current sprint's cause when both reads fail, whichever answers first (414:G6)", async () => {
        for (const slow of ["current", "open"]) {
            const fail: FakeWorld["fail"] = (request, operation) => {
                if (operation !== "ActiveSprintItems") {
                    return undefined;
                }
                const side: string = isOpenItems(request) ? "open" : "current";
                return (async (): Promise<GitHubResult> => {
                    await new Promise((r) => setTimeout(r, side === slow ? 5 : 0));
                    return { ok: false, kind: side === "current" ? "rate-limit" : "sign-in-needed" };
                })();
            };
            expect(await loadActiveSprint(fakeSprintGitHub({ ...worlds[0]!, fail }), WIDGETS, TODAY), slow).toEqual({ ok: false, cause: "rate-limit" });
        }
    });

    it("names the project when the open items read cannot read it, under a project or a Raiden current sprint (414:G6)", async () => {
        const unreadable: GitHubResult = { ok: true, status: 200, body: { data: { node: null } } };
        for (const world of worlds.slice(0, 2)) {
            const fail: FakeWorld["fail"] = (request, operation) => (operation === "ActiveSprintItems" && isOpenItems(request) ? unreadable : undefined);
            expect(await loadActiveSprint(fakeSprintGitHub({ ...world, fail }), WIDGETS, TODAY)).toEqual({ ok: false, cause: "cannot-read-project" });
        }
    });

    it("answers not a member before reading any issue (414:G23)", async () => {
        for (const world of worlds) {
            const gateway = fakeSprintGitHub({ ...world, notMemberOf: ["acme/widgets"] });
            expect(await loadActiveSprint(gateway, WIDGETS, TODAY)).toEqual({ ok: false, cause: "not-a-member" });
            await new Promise((r) => setTimeout(r, 5));
            expect([...gateway.operations].sort()).toEqual(["access", "sync"]);
        }
    });
});

describe("hidden issues", () => {
    it("counts the hidden issues of ended sprints apart from the current sprint's, across worlds (414:G7, 414:G8)", async () => {
        for (let seed = 1; seed <= 120; seed++) {
            const random: Random = seeded(seed);
            const linked: boolean = seed % 2 === 0;
            const sprints: FakeSprint[] = [NOW, PAST, OLD, LATER].map((s) => (linked ? s : raiden(s)));
            const issues: FakeIssue[] = Array.from({ length: random(20) }, (_, at) => ({ number: at + 1, iteration: pick(random, [1, 2, 3, 4, null]), hidden: chance(random, 50) }));
            const gateway = fakeSprintGitHub({
                linked,
                sprints,
                issues,
                assignments: linked ? [] : issues.filter((i) => i.iteration !== null).map((i) => [i.number, i.iteration!]),
                pageSize: 1 + random(6),
                fieldName: seed % 4 === 0 ? "My Sprint" : "Sprint",
            });
            const answer = await load(gateway);
            const hidden = (...of: number[]): number => issues.filter((i) => i.hidden && of.includes(i.iteration as number)).length;
            expect(answer.unreadable, `seed ${seed}`).toBe(hidden(1));
            expect(answer.unreadableEnded, `seed ${seed}`).toBe(hidden(2, 3));
        }
    });

    it("counts a hidden issue under its own sprint when an ended or later sprint shares the current one's name, across worlds (414:G8, 414:G7)", async () => {
        let shared: number = 0;
        for (let seed = 1; seed <= 120; seed++) {
            const random: Random = seeded(seed);
            const sprints: FakeSprint[] = [NOW, PAST, OLD, LATER].map((s) => ({ ...s, name: s === NOW || chance(random, 60) ? "Sprint" : undefined }));
            const issues: FakeIssue[] = Array.from({ length: random(20) }, (_, at) => {
                const iteration: number | null = pick(random, [1, 2, 3, 4, null]);
                const hidden: boolean = chance(random, 60);
                // The filter alone places a hidden issue whose value GitHub refuses.
                return { number: at + 1, iteration, hidden, state: chance(random, 30) ? "CLOSED" : "OPEN", valueRefused: hidden && iteration === 1 && chance(random, 30) ? "FORBIDDEN" : undefined };
            });
            const answer = await load(fakeSprintGitHub({ linked: true, sprints, issues, pageSize: 1 + random(6), fieldName: "Sprint" }));
            const inEnded: FakeIssue[] = issues.filter((i) => i.hidden && (i.iteration === 2 || i.iteration === 3));
            expect(answer.unreadable, `seed ${seed}`).toBe(issues.filter((i) => i.hidden && i.iteration === 1).length);
            // The current sprint's read reports those that share its name, closed ones included.
            expect(answer.unreadableEnded, `seed ${seed}`).toBe(inEnded.filter((i) => i.state === "OPEN" || sprints[i.iteration! - 1]!.name === "Sprint").length);
            shared += inEnded.filter((i) => sprints[i.iteration! - 1]!.name === "Sprint").length;
        }
        expect(shared).toBeGreaterThan(0);
    });

    it("counts every hidden issue of an ended sprint that either read reports, once, across worlds (414:G7, 414:G8)", async () => {
        const seen: Set<string> = new Set();
        for (let seed = 1; seed <= 160; seed++) {
            const random: Random = seeded(seed);
            // Without a plain field name the current sprint's read asks for every item.
            const fieldName: string = pick(random, ["Sprint", "My Sprint", ""]);
            const openLeavesHidden: boolean = chance(random, 50);
            const issues: FakeIssue[] = Array.from({ length: random(20) }, (_, at) => ({
                number: at + 1,
                iteration: pick(random, [1, 2, 3, 4, null]),
                hidden: chance(random, 60),
                state: chance(random, 40) ? "CLOSED" : "OPEN",
            }));
            const answer = await load(fakeSprintGitHub({ linked: true, sprints: [NOW, PAST, OLD, LATER], issues, pageSize: 1 + random(6), fieldName, openLeavesHidden }));
            const reported: FakeIssue[] = issues.filter((i) => i.hidden && (i.iteration === 2 || i.iteration === 3) && (fieldName !== "Sprint" || (i.state === "OPEN" && !openLeavesHidden)));
            expect(answer.unreadable, `seed ${seed}`).toBe(issues.filter((i) => i.hidden && i.iteration === 1).length);
            expect(answer.unreadableEnded, `seed ${seed}`).toBe(reported.length);
            reported.forEach((i) => seen.add(`${fieldName} ${i.state} ${openLeavesHidden}`));
        }
        for (const fieldName of ["My Sprint", ""]) {
            for (const kind of ["OPEN true", "OPEN false", "CLOSED true", "CLOSED false"]) {
                expect([...seen]).toContain(`${fieldName} ${kind}`);
            }
        }
    });

    it("counts a hidden issue that moves between the two reads once, by the current sprint's read (414:G7, 414:G8)", async () => {
        for (const fieldName of ["Sprint", "My Sprint"]) {
            for (const [from, to] of [[1, 2], [2, 1]] as const) {
                const issue: FakeIssue = { number: 1, iteration: from, hidden: true };
                const world: FakeWorld = { linked: true, fieldName, sprints: [NOW, PAST], issues: [issue] };
                world.fail = (request, operation) => {
                    if (operation !== "ActiveSprintItems" || !isOpenItems(request)) {
                        return undefined;
                    }
                    return (async (): Promise<undefined> => {
                        await new Promise((r) => setTimeout(r, 1));
                        issue.iteration = to;
                        return undefined;
                    })() as unknown as Promise<GitHubResult>;
                };
                const answer = await load(fakeSprintGitHub(world));
                // The filtered read of the current sprint does not report the issue while it is in the ended one.
                const reported: boolean = fieldName === "My Sprint" || from === 1;
                expect([answer.unreadable, answer.unreadableEnded], `${fieldName} ${from}`).toEqual([from === 1 ? 1 : 0, from === 2 && reported ? 1 : 0]);
            }
        }
    });

    it("does not count a hidden open item whose value is refused (414:G7)", async () => {
        for (const fieldName of ["Sprint", "My Sprint", ""]) {
            const answer = await load(fakeSprintGitHub({ linked: true, fieldName, sprints: [NOW, PAST], issues: [{ number: 1, iteration: 2, hidden: true, valueRefused: "FORBIDDEN" }] }));
            expect([answer.unreadable, answer.unreadableEnded], fieldName).toEqual([0, 0]);
        }
    });

    it("does not fail on a hidden parent above an open project issue the page does not list (414:G6)", async () => {
        const answer = await load(fakeSprintGitHub({ linked: true, sprints: [NOW, PAST], issues: [{ number: 1, iteration: 1 }, { number: 2, parent: 3 }, { number: 3, inProject: false, hidden: true }] }));
        expect(numbers(answer.issues)).toEqual([1]);
    });
});

describe("the list's order and groups", () => {
    // The sprint's place in the list: the current one first, then the ended ones, latest first.
    const turn = (s: Sprint, currentId: string): string => (s.id === currentId ? "~" : s.start);

    it("lists current rows first, then ended sprints from the latest back, each in its own order, across worlds (414:G9, 414:G14)", async () => {
        for (let seed = 1; seed <= 120; seed++) {
            const random: Random = seeded(seed);
            const linked: boolean = seed % 2 === 0;
            const sprints: FakeSprint[] = [NOW, PAST, OLD].map((s) => (linked ? s : raiden(s)));
            const issues: FakeIssue[] = Array.from({ length: 2 + random(18) }, (_, at) => ({ number: at + 2, iteration: pick(random, [1, 2, 3]), parent: chance(random, 50) ? 1 : undefined }));
            // The project lists items in an order of its own.
            issues.sort(() => random(3) - 1);
            const orders = sprints.filter(() => chance(random, 60)).map((s) => ({
                band: sprintId(s),
                issues: issues.filter((i) => i.iteration === s.number && chance(random, 60)).map((i) => issueId(i.number)).reverse(),
            }));
            const gateway = fakeSprintGitHub({
                linked,
                sprints,
                issues: [{ number: 1, issueType: "Epic", iteration: null, state: "CLOSED" }, ...issues],
                assignments: linked ? [] : issues.map((i) => [i.number, i.iteration!]),
                orders,
                pageSize: 1 + random(5),
            });
            const answer = await load(gateway);
            const want: number[] = [1, 2, 3].flatMap((sprint) => {
                const own: FakeIssue[] = issues.filter((i) => i.iteration === sprint);
                if (!linked) {
                    own.sort((a, b) => a.number - b.number);
                }
                const saved: string[] = orders.find((o) => o.band === sprintId(sprints[sprint - 1]!))?.issues ?? [];
                const rank = (i: FakeIssue): number => (saved.includes(issueId(i.number)) ? saved.indexOf(issueId(i.number)) : saved.length);
                return own.sort((a, b) => rank(a) - rank(b)).map((i) => i.number);
            });
            expect(answer.issues.map((i) => i.number), `seed ${seed}`).toEqual(want);
            for (const group of groupByEpic(answer.issues, answer.above)) {
                const turns: string[] = group.rows.map((i) => turn(answer.placed.get(i.id)!, answer.sprint!.id));
                expect(turns, `seed ${seed}`).toEqual([...turns].sort().reverse());
                expect(group.rows.map((i) => i.number), `seed ${seed}`).toEqual(want.filter((n) => group.rows.some((r) => r.number === n)));
            }
        }
    });

    it("keeps the project's order for an ended sprint when a Raiden current sprint holds one of its issues (414:G14)", async () => {
        const answer = await load(fakeSprintGitHub({
            linked: true,
            sprints: [raiden(NOW), PAST],
            issues: [{ number: 5, iteration: 2 }, { number: 3, iteration: 2 }, { number: 4, iteration: 2 }],
            assignments: [[4, 1]],
        }));
        expect(answer.issues.map((i) => i.number)).toEqual([5, 3, 4]);
    });

    it("gives every listed issue one row or one heading, with a carried epic heading its own group, across worlds (414:G13)", async () => {
        for (let seed = 1; seed <= 120; seed++) {
            const random: Random = seeded(seed);
            const issues: FakeIssue[] = Array.from({ length: 1 + random(15) }, (_, at) => ({
                number: at + 1,
                iteration: pick(random, [1, 2, null]),
                issueType: chance(random, 30) ? "Epic" : undefined,
                parent: at > 0 && chance(random, 60) ? 1 + random(at) : undefined,
            }));
            const answer = await load(fakeSprintGitHub({ linked: true, sprints: [NOW, PAST], issues }));
            const groups = groupByEpic(answer.issues, answer.above);
            const rows: string[] = groups.flatMap((g) => g.rows.map((r) => r.id));
            for (const issue of carried(answer).filter((i) => i.issueType === "Epic")) {
                expect(groups.filter((g) => g.epic?.id === issue.id).length, `seed ${seed}`).toBe(1);
                expect(rows, `seed ${seed}`).not.toContain(issue.id);
            }
            expect(rows.length + groups.filter((g) => g.listed).length, `seed ${seed}`).toBe(answer.issues.length);
        }
    });

    it("keeps a row's place whatever its status, across worlds (414:G30)", async () => {
        for (let seed = 1; seed <= 60; seed++) {
            const world: FakeWorld = randomWorld(seed, "linked");
            const answer = await load(fakeSprintGitHub(world));
            const relabelled: FakeWorld = { ...world, issues: world.issues.map((i, at) => ({ ...i, labels: at % 2 === 0 ? ["in-progress"] : ["needs-design"] })) };
            expect((await load(fakeSprintGitHub(relabelled))).issues.map((i) => i.id), `seed ${seed}`).toEqual(answer.issues.map((i) => i.id));
        }
    });
});

describe("what the carried issues leave as it was", () => {
    it("still lists every open and closed issue of the current sprint once, with ended sprints present, across worlds (414:G28)", async () => {
        for (const seed of WORLDS) {
            const world: FakeWorld = randomWorld(seed);
            const answer = await load(fakeSprintGitHub(world));
            const now: number = world.sprints.find((s) => sprintId(s) === answer.sprint!.id)!.number;
            const want: number[] = [...expected(world)].filter(([, s]) => s.number === now).map(([n]) => n).sort((a, b) => a - b);
            expect(numbers(current(answer)), `seed ${seed}`).toEqual(want);
            const many: FakeWorld = { ...world, issues: world.issues.concat(Array.from({ length: 250 }, (_, at) => ({ number: 100 + at, inProject: true, iteration: now, state: "CLOSED" as const }))), assignments: (world.assignments ?? []).concat(Array.from({ length: 250 }, (_, at) => [100 + at, now])), pageSize: 100 };
            if (seed <= 8) {
                expect(current(await load(fakeSprintGitHub(many))).length, `seed ${seed}`).toBe(want.length + 250);
            }
        }
    });

    it("leaves Grooming's carry-over rule as it was: ended before today and holding an issue, across worlds (414:G32)", () => {
        for (const seed of WORLDS) {
            const random: Random = seeded(seed);
            const sprints: Sprint[] = Array.from({ length: random(8) }, (_, at) => {
                const start: number = random(61) - 40;
                return { id: `R_${at}`, name: `Sprint ${at}`, start: day(start), end: day(start + random(15)), field: "", iteration: "", synced: false };
            });
            const bands: Map<string, string | null> = new Map(Array.from({ length: random(8) }, (_, at) => [`I_${at}`, sprints.length > 0 && chance(random, 70) ? pick(random, sprints).id : null]));
            const want: string[] = sprints.filter((s) => s.end < TODAY && [...bands.values()].includes(s.id)).map((s) => s.id);
            expect([...carryingSprints(sprints, bands, TODAY)], `seed ${seed}`).toEqual(want);
        }
    });
});

// The same worlds between sprints: every sprint that includes today starts later instead.
function betweenSprints(seed: number): FakeWorld {
    const world: FakeWorld = randomWorld(seed);
    return { ...world, sprints: world.sprints.map((s) => (s.start <= TODAY && TODAY <= s.end ? { ...s, start: day(20), end: day(30) } : s)) };
}

describe("between two sprints", () => {
    it("reads the carried issues Grooming's carry-over band shows, in every mode, across worlds (414:G19, 414:G1)", async () => {
        const seen: Set<Mode> = new Set();
        for (const seed of WORLDS) {
            const world: FakeWorld = betweenSprints(seed);
            const want: number[] = await groomingCarried(world);
            const gateway = fakeSprintGitHub(world);
            const answer = await load(gateway);
            expect(answer.sprint, `seed ${seed}`).toBeNull();
            expect(answer.next, `seed ${seed}`).not.toBeNull();
            expect(numbers(answer.issues), `seed ${seed}`).toEqual(want);
            expect(numbers(carried(answer)), `seed ${seed}`).toEqual(want);
            if (world.onRaiden) {
                expect(gateway.operations, `seed ${seed}`).not.toContain("ActiveSprintItems");
                expect(gateway.requests.some((r) => (r.body as { query?: string }).query?.includes("projectItems")), `seed ${seed}`).toBe(false);
            }
            if (want.length > 0) {
                seen.add(MODES[seed % 4]!);
            }
        }
        expect([...seen].sort()).toEqual([...MODES].sort());
    });

    it("reads no issue when no sprint has ended (414:G20)", async () => {
        for (const linked of [true, false]) {
            const gateway = fakeSprintGitHub({ linked, sprints: [linked ? LATER : raiden(LATER)], issues: [{ number: 1, iteration: 4 }], assignments: [[1, 4]] });
            expect((await load(gateway)).issues).toEqual([]);
            expect(gateway.operations).toEqual(["sync", "access"]);
        }
    });

    it("counts every hidden issue saved for or naming an ended sprint as one that may be closed (414:G22)", async () => {
        for (const linked of [true, false]) {
            const answer = await load(fakeSprintGitHub({
                linked,
                sprints: linked ? [PAST, LATER] : [raiden(PAST), raiden(LATER)],
                issues: [{ number: 1, iteration: 2, hidden: true }, { number: 2, iteration: 4, hidden: true }],
                assignments: linked ? [] : [[1, 2]],
            }));
            expect([answer.unreadable, answer.unreadableEnded], `linked ${linked}`).toEqual([0, 1]);
        }
    });
});

describe("a backlog project that supplies no sprints", () => {
    const backlog = (issues: FakeIssue[]): FakeWorld => ({ backlogOnly: true, sprints: [raiden(NOW), raiden(PAST)], issues, assignments: issues.map((i) => [i.number, 2]) });

    it("is asked which issues it holds and for no sprint value, so old sprints cost little of GitHub's limit", async () => {
        const gateway = fakeSprintGitHub(backlog([{ number: 1 }, { number: 2, inProject: false }, { number: 3, archived: true }]));
        expect(numbers((await load(gateway)).issues)).toEqual([1]);
        const queries: string[] = gateway.requests.map((r) => (r.body as { query?: string }).query ?? "").filter((q) => q.includes("projectItems"));
        expect(queries.length).toBeGreaterThan(0);
        queries.forEach((q) => expect(q).not.toMatch(/fieldValue/));
    });

    it("lists a carried issue in more projects than one answer holds, and fails only when the backlog project may be further on (414:G1, 414:G6)", async () => {
        expect(numbers((await load(fakeSprintGitHub(backlog([{ number: 1, moreProjects: true }])))).issues)).toEqual([1]);
        expect(await loadActiveSprint(fakeSprintGitHub(backlog([{ number: 1, moreProjects: true, inProject: false }])), WIDGETS, TODAY)).toEqual({ ok: false, cause: "other" });
    });
});
