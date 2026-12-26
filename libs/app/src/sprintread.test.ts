// The Active Sprint page's read (epic #363, story #384): which issues are in the current sprint.
// The property tests generate worlds from a fixed seed, so a failure repeats.
import { describe, expect, it } from "vitest";
import type { BackendReason, GitHubFailureKind, GitHubResult } from "@raiden/shared";
import { loadBacklog, type LiveIssue } from "./backlogload.ts";
import { syncGrooming, type Sprint } from "./groomingsync.ts";
import { assignBands, shownBands } from "./bandrows.tsx";
import { loadProjectBacklog } from "./projectbacklog.ts";
import { loadSprintValues } from "./sprintvalues.ts";
import { currentSprint } from "./progress.ts";
import { loadActiveSprint, nextSprint, type ActiveLoad } from "./sprintread.ts";
import type { Repo } from "./repo.tsx";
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

function randomSprints(random: Random): FakeSprint[] {
    return Array.from({ length: random(5) }, (_, at) => {
        const start: number = random(41) - 20;
        return { number: at + 1, start: day(start), end: day(start + random(15)), origin: chance(random, 40) ? "raiden" : "github" };
    });
}

// A world whose issues are spread over sprints, repositories, projects and archives.
function randomWorld(seed: number): FakeWorld {
    const random: Random = seeded(seed);
    const mode: string = pick(random, ["linked", "linked", "repository", "backlog-only", "raiden-project"]);
    const sprints: FakeSprint[] = randomSprints(random).map((s) => (mode === "linked" ? s : { ...s, origin: "raiden" }));
    // At least one sprint covers today in most worlds.
    if (chance(random, 85)) {
        sprints.push({ number: 9, start: day(-3), end: day(3), origin: mode === "linked" && chance(random, 70) ? "github" : "raiden" });
    }
    const issues: FakeIssue[] = Array.from({ length: random(25) }, (_, at) => ({
        number: at + 1,
        state: chance(random, 40) ? "CLOSED" : "OPEN",
        repo: chance(random, 25) ? "acme/other" : "acme/widgets",
        iteration: mode === "linked" && sprints.length > 0 && chance(random, 60) ? pick(random, sprints).number : null,
        inProject: (mode === "linked" || mode === "backlog-only") && chance(random, 85),
        archived: chance(random, 20),
    }));
    const assignments: [number, number | null][] = issues
        .filter(() => sprints.length > 0 && chance(random, 60))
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

async function load(gateway: FakeSprintGitHub): Promise<Extract<ActiveLoad, { ok: true }>> {
    const answer: ActiveLoad = await loadActiveSprint(gateway, WIDGETS, TODAY);
    if (!answer.ok) {
        throw new Error(answer.cause);
    }
    return answer;
}
const numbers = (issues: LiveIssue[]): number[] => issues.map((i) => i.number).sort((a, b) => a - b);
// The listed issues placed in the current sprint; the others are carried over (epic #414).
const inCurrent = (answer: Extract<ActiveLoad, { ok: true }>): LiveIssue[] => answer.issues.filter((i) => answer.placed.get(i.id)!.id === answer.sprint?.id);

// The open issues Grooming loads and places in the current sprint, by its own reads and rules.
async function groomingOpen(world: FakeWorld): Promise<number[]> {
    const gateway: FakeSprintGitHub = fakeSprintGitHub(world);
    const sync = await syncGrooming(gateway, WIDGETS);
    if (!sync.ok) {
        throw new Error(sync.cause);
    }
    const current: Sprint | null = currentSprint(sync.sprints, TODAY);
    if (!current) {
        return [];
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
    return numbers(issues.filter((i) => i.inQuery && bands.get(i.id) === current.id));
}

const WORLDS: number[] = Array.from({ length: 200 }, (_, at) => at + 1);
const NOW: FakeSprint = { number: 1, start: "2026-11-16", end: "2026-11-29" };

it("uses saved ranks first, then project order or issue number", async () => {
    for (const linked of [true, false]) {
        const sprint: FakeSprint = linked ? NOW : { ...NOW, origin: "raiden" };
        const gateway = fakeSprintGitHub({
            linked, sprints: [sprint],
            issues: [3, 1, 2].map((number) => ({ number, iteration: 1 })),
            assignments: linked ? [] : [[3, 1], [1, 1], [2, 1]],
            orders: [{ band: sprintId(sprint), issues: [issueId(2)] }],
        });
        expect((await load(gateway)).issues.map((i) => i.number)).toEqual(linked ? [2, 3, 1] : [2, 1, 3]);
    }
});
const many = (count: number, extra: Partial<FakeIssue> = {}): FakeIssue[] =>
    Array.from({ length: count }, (_, at) => ({ number: at + 1, state: at % 2 === 0 ? "OPEN" : "CLOSED", iteration: 1, ...extra }));

describe("the current sprint's issues", () => {
    it("lists every open and closed issue of the sprint exactly once, across worlds (363:G1)", async () => {
        for (const seed of WORLDS) {
            const world: FakeWorld = randomWorld(seed);
            const answer = await load(fakeSprintGitHub(world));
            const listed: string[] = answer.issues.map((i) => i.id);
            expect(new Set(listed).size, `seed ${seed}`).toBe(listed.length);
            if (!answer.sprint) {
                // Between sprints only carried issues are listed (epic #414, D9).
                expect(answer.issues.filter((i) => i.state !== "OPEN" || answer.placed.get(i.id)!.end >= TODAY), `seed ${seed}`).toEqual([]);
                continue;
            }
            // The expectation, stated over the world itself.
            const current: FakeSprint = world.sprints.find((s) => sprintId(s) === answer.sprint!.id)!;
            const assigned: Map<number, number | null> = new Map(world.assignments);
            const expected: number[] = world.issues
                .filter((i) => {
                    const project: boolean = world.linked === true || world.backlogOnly === true;
                    const member: boolean = project ? i.inProject === true && (i.state === "CLOSED" || !i.archived) : i.repo === "acme/widgets";
                    const iteration: FakeSprint | undefined = world.linked && i.inProject ? world.sprints.find((s) => s.number === i.iteration && s.origin !== "raiden") : undefined;
                    const named: FakeSprint | undefined = world.sprints.find((s) => s.number === assigned.get(i.number));
                    const placed: FakeSprint | undefined = world.linked ? (iteration ?? (named?.origin === "raiden" ? named : undefined)) : named;
                    return member && placed?.number === current.number;
                })
                .map((i) => i.number);
            expect(numbers(inCurrent(answer)), `seed ${seed}`).toEqual(expected);
        }
    });

    it("holds an open issue exactly when Grooming places it in the current sprint, across worlds (363:G2)", async () => {
        for (const seed of WORLDS) {
            const world: FakeWorld = randomWorld(seed);
            const answer = await load(fakeSprintGitHub(world));
            expect(numbers(inCurrent(answer).filter((i) => i.state === "OPEN")), `seed ${seed}`).toEqual(await groomingOpen(world));
        }
    });

    it("includes a closed issue archived in the project and leaves out an archived open one (363:G1, 363:G2)", async () => {
        const gateway = fakeSprintGitHub({ linked: true, sprints: [NOW], issues: [{ number: 1, state: "CLOSED", iteration: 1, archived: true }, { number: 2, iteration: 1, archived: true }] });
        expect(numbers((await load(gateway)).issues)).toEqual([1]);
    });

    it("never shortens the list, however many items and pages there are (363:G3)", async () => {
        for (let seed = 1; seed <= 12; seed++) {
            const random: Random = seeded(seed);
            const count: number = 1001 + random(400);
            const linked: boolean = seed % 2 === 0;
            const sprint: FakeSprint = linked ? NOW : { ...NOW, origin: "raiden" };
            const gateway = fakeSprintGitHub({
                linked,
                sprints: [sprint],
                issues: many(count),
                assignments: linked ? [] : many(count).map((i) => [i.number, 1]),
                pageSize: 40 + random(61),
                // A sprint name that cannot be written in a filter makes the page read every item.
                fieldName: seed % 4 === 0 ? "My Sprint" : "Sprint",
            });
            expect((await load(gateway)).issues.length, `seed ${seed}`).toBe(count);
        }
    });

    it("asks GitHub to filter by the sprint, and reads every item when the names cannot be written safely (363:G3)", async () => {
        const filters = async (name: string, fieldName: string): Promise<unknown> => {
            const gateway = fakeSprintGitHub({ linked: true, fieldName, sprints: [{ ...NOW, name }], issues: [{ number: 1, iteration: 1 }] });
            expect(numbers((await load(gateway)).issues)).toEqual([1]);
            return (gateway.requests[gateway.operations.indexOf("ActiveSprintItems")]!.body as { variables: { filter: unknown } }).variables.filter;
        };
        expect(await filters("Sprint 1", "Sprint")).toBe("sprint:\"Sprint 1\"");
        expect(await filters("The \"big\" one", "Sprint")).toBeNull();
        expect(await filters("Sprint 1", "My Sprint")).toBeNull();
    });
});

describe("which sprint the title names", () => {
    it("is one whose dates include today, and the earliest start wins, across sprint lists (363:G4)", async () => {
        for (const seed of WORLDS) {
            const sprints: FakeSprint[] = randomSprints(seeded(seed)).map((s) => ({ ...s, origin: "raiden" }));
            const answer = await load(fakeSprintGitHub({ sprints, issues: [] }));
            const open: FakeSprint[] = sprints.filter((s) => s.start <= TODAY && TODAY <= s.end);
            if (open.length === 0) {
                expect(answer.sprint, `seed ${seed}`).toBeNull();
                continue;
            }
            expect(answer.sprint!.start, `seed ${seed}`).toBe(open.map((s) => s.start).sort()[0]);
            expect(answer.sprint!.start <= TODAY && TODAY <= answer.sprint!.end, `seed ${seed}`).toBe(true);
        }
    });

    it("has the next sprint as the earliest start after today, or none (363:G5)", () => {
        for (const seed of WORLDS) {
            const sprints: Sprint[] = randomSprints(seeded(seed)).map((s) => ({ id: sprintId(s), name: `Sprint ${s.number}`, start: s.start, end: s.end, field: "", iteration: "", synced: false }));
            const later: string[] = sprints.map((s) => s.start).filter((start) => start > TODAY).sort();
            expect(nextSprint(sprints, TODAY)?.start ?? null, `seed ${seed}`).toBe(later[0] ?? null);
        }
    });

    it("reads no issue when no sprint includes today (363:G5)", async () => {
        const gateway = fakeSprintGitHub({ linked: true, sprints: [{ number: 2, start: "2026-12-01", end: "2026-12-14" }], issues: [{ number: 1, iteration: 2 }] });
        const answer = await load(gateway);
        expect([answer.sprint, answer.next?.name, answer.issues]).toEqual([null, "Sprint 2", []]);
        expect(gateway.operations).toEqual(["sync", "access"]);
    });
});

describe("issues GitHub will not show", () => {
    it("counts each one GitHub reported and lists the rest, across worlds (363:G7)", async () => {
        for (let seed = 1; seed <= 100; seed++) {
            const random: Random = seeded(seed);
            const linked: boolean = seed % 2 === 0;
            const issues: FakeIssue[] = many(random(20)).map((i) => ({ ...i, hidden: chance(random, 30) }));
            const gateway = fakeSprintGitHub({
                linked,
                sprints: [linked ? NOW : { ...NOW, origin: "raiden" }],
                issues,
                assignments: linked ? [] : issues.map((i) => [i.number, 1]),
                pageSize: 1 + random(6),
                fieldName: seed % 4 === 0 ? "My Sprint" : "Sprint",
            });
            const answer = await load(gateway);
            expect(answer.unreadable, `seed ${seed}`).toBe(issues.filter((i) => i.hidden).length);
            expect(numbers(answer.issues), `seed ${seed}`).toEqual(issues.filter((i) => !i.hidden).map((i) => i.number));
        }
    });
});

describe("a hidden pull request", () => {
    it("is not counted as a missing issue, while a redacted item still is (363:G7)", async () => {
        // By name with GitHub's filter, by name without it, and every value of each item.
        for (const fieldName of ["Sprint", "My Sprint", ""]) {
            const issues: FakeIssue[] = [{ number: 1, iteration: 1 }, { number: 2, iteration: 1, hidden: true }, { number: 3, iteration: 1, hidden: true, hiddenPull: true }];
            const answer = await load(fakeSprintGitHub({ linked: true, fieldName, sprints: [NOW], issues }));
            expect(numbers(answer.issues), fieldName).toEqual([1]);
            expect(answer.unreadable, fieldName).toBe(1);
        }
    });
});

describe("a failed list read", () => {
    it("names one cause and returns no issue, whichever request fails (363:G6)", async () => {
        for (const linked of [true, false]) {
            const world: FakeWorld = { linked, sprints: [linked ? NOW : { ...NOW, origin: "raiden" }], issues: many(250), assignments: linked ? [] : many(250).map((i) => [i.number, 1]) };
            const clean = fakeSprintGitHub(world);
            await load(clean);
            for (let failing = 0; failing < clean.requests.length; failing++) {
                let seen: number = 0;
                const gateway = fakeSprintGitHub({ ...world, fail: () => (seen++ === failing ? { ok: false, kind: "rate-limit" } : undefined) });
                expect(await loadActiveSprint(gateway, WIDGETS, TODAY)).toEqual({ ok: false, cause: "rate-limit" });
            }
        }
    });

    it("fails on an error that is not a hidden issue (363:G6)", async () => {
        const gateway = fakeSprintGitHub({
            linked: true,
            sprints: [NOW],
            issues: many(3),
            fail: (_, operation) => (operation === "ActiveSprintItems" ? { ok: true, status: 200, body: { data: { node: null }, errors: [{ type: "SOMETHING", path: ["node"] }] } } : undefined),
        });
        expect(await loadActiveSprint(gateway, WIDGETS, TODAY)).toEqual({ ok: false, cause: "other" });
    });
});

describe("the question whether the person may read updates (epic #393)", () => {
    type Outcome = { name: string; answer: GitHubResult | "throw" | null; cause: string | null };
    const refused = (kind: GitHubFailureKind, reason?: BackendReason): GitHubResult => ({ ok: false, kind, ...(reason ? { reason } : {}) });
    // Null leaves the answer to the fake.
    const FAILURES: Outcome[] = [
        { name: "signed out", answer: refused("sign-in-needed"), cause: "signed-out" },
        { name: "cannot read", answer: refused("permission"), cause: "cannot-read" },
        { name: "rate limit", answer: refused("rate-limit"), cause: "rate-limit" },
        { name: "network", answer: refused("network"), cause: "backend-unavailable" },
        { name: "other", answer: refused("other"), cause: "backend-unavailable" },
        { name: "throws", answer: "throw", cause: "backend-unavailable" },
        { name: "unreadable", answer: { ok: true, status: 200, body: {} }, cause: "other" },
    ];
    const ACCESS: Outcome[] = [{ name: "allowed", answer: null, cause: null }, { name: "not a member", answer: refused("permission", "not-a-member"), cause: "not-a-member" }, ...FAILURES];
    const SYNC: Outcome[] = [{ name: "synced", answer: null, cause: null }, { name: "private project", answer: refused("permission", "project-unreadable"), cause: "cannot-read-project" }, ...FAILURES];
    const WORLDS_OF: FakeWorld[] = [
        { linked: true, sprints: [NOW], issues: many(3) },
        { linked: true, sprints: [NOW], issues: [] },
        { linked: true, sprints: [], issues: many(3) },
    ];
    const give = async (outcome: Outcome, wait: boolean): Promise<GitHubResult | undefined> => {
        if (wait) {
            await new Promise((r) => setTimeout(r, 0));
        }
        if (outcome.answer === "throw") {
            throw new Error("offline");
        }
        return outcome.answer ?? undefined;
    };

    it("puts not a member first, then the sprint's own failure, then the question's, in every combination and order (393:G9, 393:G11)", async () => {
        for (const base of WORLDS_OF) {
            for (const access of ACCESS) {
                for (const sync of SYNC) {
                    for (const slow of ["access", "sync"]) {
                        const fail = (_: unknown, operation: string): Promise<GitHubResult> | undefined => {
                            const outcome: Outcome | null = operation === "access" ? access : operation === "sync" ? sync : null;
                            return outcome ? (give(outcome, slow === operation) as Promise<GitHubResult>) : undefined;
                        };
                        const got: ActiveLoad = await loadActiveSprint(fakeSprintGitHub({ ...base, fail }), WIDGETS, TODAY);
                        const want: string | null = access.cause === "not-a-member" ? access.cause : (sync.cause ?? access.cause);
                        expect(got.ok ? null : got.cause, `${access.name}, ${sync.name}, slow ${slow}`).toBe(want);
                        if (!got.ok) {
                            expect(Object.keys(got).sort()).toEqual(["cause", "ok"]);
                        }
                    }
                }
            }
        }
    });

    it("reads no issue until Raiden has answered, and none after a refusal (393:G10)", async () => {
        let answer: (r: GitHubResult | undefined) => void = () => undefined;
        const gateway = fakeSprintGitHub({ ...WORLDS_OF[0]!, fail: (_, operation) => (operation === "access" ? (new Promise<GitHubResult | undefined>((r) => (answer = r)) as Promise<GitHubResult>) : undefined) });
        const loading: Promise<ActiveLoad> = loadActiveSprint(gateway, WIDGETS, TODAY);
        await new Promise((r) => setTimeout(r, 5));
        expect([...gateway.operations].sort()).toEqual(["access", "sync"]);
        answer(refused("permission", "not-a-member"));
        expect(await loading).toEqual({ ok: false, cause: "not-a-member" });
        await new Promise((r) => setTimeout(r, 5));
        expect(gateway.operations).toHaveLength(2);
    });

    it("ends the load at a refusal without waiting for the sync (393:G9)", async () => {
        const gateway = fakeSprintGitHub({ ...WORLDS_OF[0]!, notMemberOf: ["acme/widgets"], fail: (_, operation) => (operation === "sync" ? new Promise<GitHubResult>(() => undefined) : undefined) });
        expect(await loadActiveSprint(gateway, WIDGETS, TODAY)).toEqual({ ok: false, cause: "not-a-member" });
    });

    it("leaves the rule about roles to the backend: it asks once for no issue, and asks GitHub for no role or visibility (393:G7)", async () => {
        const gateway = fakeSprintGitHub(WORLDS_OF[0]!);
        await load(gateway);
        expect(gateway.requests.filter((r) => r.path === "/updates/read")).toEqual([{ to: "backend", path: "/updates/read", method: "POST", body: { owner: "acme", name: "widgets", issues: [], today: TODAY } }]);
        expect(JSON.stringify(gateway.requests)).not.toMatch(/viewerPermission|visibility/i);
    });
});

describe("a refused sprint value", () => {
    // By name with GitHub's filter, by name without it, and every value of each item.
    const FIELD_NAMES: string[] = ["Sprint", "My Sprint", ""];
    const REFUSALS: ("FORBIDDEN" | "NOT_FOUND")[] = ["FORBIDDEN", "NOT_FOUND"];

    it("fails the load when GitHub shows the issue, as Grooming does (363:G1, 363:G6)", async () => {
        for (const fieldName of FIELD_NAMES) {
            for (const valueRefused of REFUSALS) {
                const gateway = fakeSprintGitHub({ linked: true, fieldName, sprints: [NOW], issues: [{ number: 1, iteration: 1 }, { number: 2, iteration: 1, valueRefused }] });
                expect(await loadActiveSprint(gateway, WIDGETS, TODAY), `${fieldName} ${valueRefused}`).toEqual({ ok: false, cause: "other" });
            }
        }
    });

    it("is accepted when GitHub will not show the issue either (363:G1, 363:G6)", async () => {
        for (const fieldName of FIELD_NAMES) {
            for (const valueRefused of REFUSALS) {
                const gateway = fakeSprintGitHub({ linked: true, fieldName, sprints: [NOW], issues: [{ number: 1, iteration: 1 }, { number: 2, iteration: 1, hidden: true, valueRefused }] });
                const answer = await load(gateway);
                expect(numbers(answer.issues), `${fieldName} ${valueRefused}`).toEqual([1]);
                // Only the filtered read still knows the item is in the sprint.
                if (fieldName === "Sprint") {
                    expect(answer.unreadable, valueRefused).toBe(1);
                }
            }
        }
    });
});

describe("what the read sends", () => {
    it("sends no GitHub project read or write on a Raiden Project, across worlds (363:G40)", async () => {
        for (const seed of WORLDS) {
            const world: FakeWorld = { ...randomWorld(seed), onRaiden: true };
            const gateway = fakeSprintGitHub(world);
            await load(gateway);
            for (const request of gateway.requests.filter((r) => r.to !== "backend")) {
                const query: string = (request.body as { query: string }).query;
                expect(query, `seed ${seed}`).not.toMatch(/project|mutation/i);
            }
        }
    });

    it("sends the backend the repository's owner and name, the lead's date and no issue, never a title (363:G42)", async () => {
        const gateway = fakeSprintGitHub({ linked: true, sprints: [NOW], issues: [{ number: 1, iteration: 1, title: "A private title" }] });
        await load(gateway);
        expect(gateway.requests.filter((r) => r.to === "backend").map((r) => r.body)).toEqual([
            { owner: "acme", name: "widgets" },
            { owner: "acme", name: "widgets", issues: [], today: TODAY },
        ]);
        expect(JSON.stringify(gateway.requests)).not.toContain("A private title");
        expect(issueId(1)).toBe((await load(gateway)).issues[0]!.id);
    });
});
