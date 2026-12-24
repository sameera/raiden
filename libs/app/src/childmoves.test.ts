// Epic #373, story #375: the pure parts of finding the children the backlog did not load.
// The repository has no property-testing library, so a small seeded generator drives vitest.
import { describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import type { LiveIssue } from "./backlogload.ts";
import { childStore, readFollowers, type Follower, type FollowRead } from "./childmoves.ts";
import { dropNotice, type DropFailure } from "./subtree.ts";

function rng(seed: number): () => number {
    let a: number = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t: number = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = (r: () => number, n: number): number => Math.floor(r() * n);
const RUNS: number = 200;

interface Node {
    id: string;
    parent: string | null;
    closed: boolean;
    listed: boolean;
    sprint: string | null;
}

// A random forest under the moved issue "0".
function randomTree(r: () => number): Node[] {
    const size: number = 2 + pick(r, 14);
    return Array.from({ length: size }, (_, i) => ({
        id: String(i),
        parent: i === 0 ? null : String(pick(r, i)),
        closed: i > 0 && r() < 0.2,
        listed: i === 0 || r() < 0.4,
        sprint: [null, "a", "b"][pick(r, 3)]!,
    }));
}

// The record's rule, said from each issue upward: it and every open issue between it and the moved
// one had its nearest open parent's sprint, or none.
function follows(tree: Node[], node: Node): boolean {
    if (node.closed || node.parent === null) {
        return false;
    }
    let at: Node = node;
    while (at.parent !== null) {
        let up: Node = tree[Number(at.parent)]!;
        while (up.closed) {
            up = tree[Number(up.parent)]!;
        }
        if (at.sprint !== null && at.sprint !== up.sprint) {
            return false;
        }
        at = up;
    }
    return true;
}

// GitHub as the walk reads it. A parent in `broken` answers nothing.
function read(tree: Node[], broken: Set<string> = new Set(), unread: Set<string> = new Set()): Omit<FollowRead, "roots"> {
    const listed = (x: string): boolean => tree[Number(x)]!.listed && !tree[Number(x)]!.closed;
    return {
        source: { project: "P", field: "F" },
        alive: () => true,
        listed,
        known: (x: string) => (listed(x) ? tree[Number(x)]!.sprint : undefined),
        sprintOfRead: (issue: LiveIssue) => issue.iterations?.[0]?.iteration ?? null,
        gateway: {
            async request(request: GitHubRequest): Promise<GitHubResult> {
                const { query, variables } = request.body as { query: string; variables: { ids: string[] } };
                if (query.startsWith("query MoveChildren")) {
                    const nodes = variables.ids.map((x) => {
                        if (broken.has(x)) {
                            return null;
                        }
                        const below = tree.filter((n) => n.parent === x);
                        return { id: x, subIssues: { totalCount: below.length, nodes: below.map((n) => ({ id: n.id, number: Number(n.id), title: n.id, state: n.closed ? "CLOSED" : "OPEN", repository: { nameWithOwner: "o/r" } })) } };
                    });
                    return { ok: true, status: 200, body: { data: { nodes }, ...(variables.ids.some((x) => broken.has(x)) ? { errors: [{ type: "FORBIDDEN" }] } : {}) } };
                }
                if (variables.ids.some((x) => unread.has(x))) {
                    return { ok: false, kind: "network" };
                }
                const nodes = variables.ids.map((x) => {
                    const s: string | null = tree[Number(x)]!.sprint;
                    return { id: x, projectItems: { pageInfo: { hasNextPage: false }, nodes: s === null ? [] : [{ project: { id: "P" }, fieldValues: { pageInfo: { hasNextPage: false }, nodes: [{ iterationId: s, field: { id: "F" } }] } }] } };
                });
                return { ok: true, status: 200, body: { data: { nodes } } };
            },
        },
    };
}

const ids = (found: Follower[]): string[] => found.map((f) => f.id).sort();
const root = (tree: Node[]) => [{ id: "0", sprint: tree[0]!.sprint }];

describe("which issues the walk finds (epic #373, story #375)", () => {
    it("property: it finds exactly the open issues in step with their nearest open parent, listed or not (373:G1, 373:G2, 373:G3)", async () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const tree: Node[] = randomTree(rng(seed));
            const got = await readFollowers({ ...read(tree), roots: root(tree) });
            expect(ids(got.followers), `seed ${seed}`).toEqual(tree.filter((n) => follows(tree, n)).map((n) => n.id).sort());
            expect(got.incomplete).toBe(false);
        }
    });

    it("property: after any failed reads it finds only issues that should follow, and says so when it missed one (373:G12)", async () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const tree: Node[] = randomTree(r);
            const broken: Set<string> = new Set(tree.filter(() => r() < 0.15).map((n) => n.id));
            const unread: Set<string> = new Set(tree.filter(() => r() < 0.1).map((n) => n.id));
            const got = await readFollowers({ ...read(tree, broken, unread), roots: root(tree) });
            const should: string[] = tree.filter((n) => follows(tree, n)).map((n) => n.id);
            for (const id of ids(got.followers)) {
                expect(should, `seed ${seed}`).toContain(id);
            }
            if (got.followers.length < should.length) {
                expect(got.incomplete, `seed ${seed}`).toBe(true);
            }
        }
    });
});

describe("the walk with no linked project (epic #373, story #376)", () => {
    it("property: the saved sprint decides and no GitHub project is read (373:G1, 373:G2, 373:G15)", async () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const tree: Node[] = randomTree(rng(seed));
            const base: Omit<FollowRead, "roots"> = read(tree);
            const queries: string[] = [];
            const got = await readFollowers({
                ...base,
                source: null,
                roots: root(tree),
                sprintOfRead: (issue: LiveIssue) => tree[Number(issue.id)]!.sprint,
                gateway: {
                    request(request: GitHubRequest): Promise<GitHubResult> {
                        queries.push((request.body as { query: string }).query);
                        return base.gateway.request(request);
                    },
                },
            });
            expect(ids(got.followers), `seed ${seed}`).toEqual(tree.filter((n) => follows(tree, n)).map((n) => n.id).sort());
            expect(queries.every((q) => q.startsWith("query MoveChildren")), `seed ${seed}`).toBe(true);
            expect(got.incomplete).toBe(false);
        }
    });
});

describe("what the page remembers of its moves (epic #373, story #375)", () => {
    it("property: an earlier move gives way to any later sprint, and never the reverse (373:G8, 373:G9)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const store = childStore({});
            const seqs: number[] = Array.from({ length: 2 + pick(r, 6) }, () => store.nextSeq());
            const gives: number[] = seqs.filter(() => r() < 0.5);
            gives.forEach((seq) => store.give("x", seq, `s${seq}`));
            for (const seq of seqs) {
                expect(store.givenAfter("x", seq), `seed ${seed}`).toBe(gives.some((g) => g > seq));
            }
        }
    });

    it("property: a sprint taken back leaves what was there before it (373:G9)", () => {
        const store = childStore({});
        store.give("x", store.nextSeq(), "a");
        const { undo } = store.give("x", store.nextSeq(), "b");
        undo();
        expect(store.entry("x")?.sprint).toBe("a");
    });

    it("property: once every save has ended, the last confirmed sprint is remembered, whatever was skipped or failed (373:G1, 373:G4)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const store = childStore({});
            const saves = Array.from({ length: 1 + pick(r, 6) }, (_, i) => ({ sprint: `s${i}`, given: store.give("x", store.nextSeq(), `s${i}`), ok: r() < 0.4 }));
            for (const save of saves) {
                if (save.ok) {
                    save.given.confirm();
                } else {
                    save.given.undo();
                }
            }
            expect(store.sprintBefore("x", store.nextSeq()), `seed ${seed}`).toBe(saves.filter((s) => s.ok).at(-1)?.sprint);
        }
    });

    it("property: a load forgets only what was confirmed before it began, for moves made after it (373:G2, 373:G8, 373:G9)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const store = childStore({});
            const at: number = store.nextSeq();
            const given = store.give("x", at, "s");
            const confirmed: boolean = r() < 0.5;
            if (confirmed) {
                given.confirm();
            }
            const loadCovers: boolean = r() < 0.5;
            const earlierMove: number = store.nextSeq();
            store.forget(loadCovers ? Infinity : -Infinity);
            const laterMove: number = store.nextSeq();
            expect(store.sprintBefore("x", earlierMove), `seed ${seed}`).toBe("s");
            expect(store.sprintBefore("x", laterMove), `seed ${seed}`).toBe(confirmed && loadCovers ? undefined : "s");
            // The order of the moves is still known.
            expect(store.givenAfter("x", at - 1)).toBe(true);
        }
    });
});

describe("the move notice (373:G11)", () => {
    it("property: it names every unsaved child once, with its repository when that is another one (373:G11, 373:G12)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const failures: DropFailure[] = Array.from({ length: pick(r, 8) }, (_, i) => ({
                number: i + 1,
                ...(r() < 0.3 ? { repo: "o/other" } : {}),
                cause: (["foreign", "rate-limit", "other"] as const)[pick(r, 3)]!,
            }));
            const incomplete: boolean = r() < 0.5;
            const text: string = dropNotice(failures, incomplete);
            for (const f of failures) {
                expect(text.match(new RegExp(`#${f.number}(?!\\d)`, "g")), `seed ${seed}`).toHaveLength(1);
                expect(text.includes(`#${f.number} (o/other)`)).toBe(f.repo !== undefined);
            }
            expect(text.includes("Other children may have been left behind.")).toBe(incomplete);
        }
    });
});
