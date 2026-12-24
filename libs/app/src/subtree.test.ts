// Epic #143: the pure logic of a parent-aware drop, as property tests over random hierarchies.
// The repository has no property-testing library, so a small seeded generator drives vitest.
import { describe, expect, it } from "vitest";
import { buildTree, type LiveIssue, type TreeNode } from "./backlogload.ts";
import { anchorOf, createLimiter, dropNotice, followersOf, parentMap, placeBlock, subtreeOf, type DropFailure } from "./subtree.ts";
import type { MoveCause } from "./moves.ts";

// A seeded pseudo-random source (mulberry32), so a failing case reruns the same way.
function rng(seed: number): () => number {
    let a: number = seed >>> 0;
    return (): number => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t: number = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const RUNS: number = 200;
const pick = (r: () => number, n: number): number => Math.floor(r() * n);

// A random issue set: some issues are not returned, some parents are not in the set, and some
// parent links form loops.
function randomIssues(r: () => number): LiveIssue[] {
    const n: number = 1 + pick(r, 14);
    const issues: LiveIssue[] = [];
    for (let i = 1; i <= n; i++) {
        const roll: number = r();
        const parentId: string | null = roll < 0.25 ? null : roll < 0.35 ? `missing-${pick(r, 3)}` : `I${1 + pick(r, n)}`;
        issues.push({ id: `I${i}`, number: i, title: `Issue ${i}`, state: "OPEN", repo: "acme/widgets", parentId: parentId === `I${i}` ? null : parentId, inQuery: r() < 0.8 });
    }
    return issues;
}

function ancestorsOf(parents: Map<string, string | null>, id: string): string[] {
    const out: string[] = [];
    let at: string | null = parents.get(id) ?? null;
    while (at !== null && !out.includes(at)) {
        out.push(at);
        at = parents.get(at) ?? null;
    }
    return out;
}

function nodes(tree: TreeNode[]): TreeNode[] {
    return tree.flatMap((t: TreeNode) => [t, ...nodes(t.children)]);
}

describe("which issues a drop moves (143:G1, 143:G3, 143:G4, 143:G5)", () => {
    it("property: the subtree is the dropped issue plus every returned issue below it, at any depth, through parents the query did not return (143:G1)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const issues: LiveIssue[] = randomIssues(r);
            const tree: TreeNode[] = buildTree(issues);
            const parents: Map<string, string | null> = parentMap(tree);
            for (const node of nodes(tree).filter((t: TreeNode) => t.issue.inQuery)) {
                const id: string = node.issue.id;
                const sub: string[] = subtreeOf(tree, id);
                expect(sub[0]).toBe(id);
                const expected: string[] = nodes(tree)
                    .filter((t: TreeNode) => t.issue.inQuery && t.issue.id !== id && ancestorsOf(parents, t.issue.id).includes(id))
                    .map((t: TreeNode) => t.issue.id);
                expect(new Set(sub.slice(1))).toEqual(new Set(expected));
            }
        }
    });

    it("property: the subtree never holds the dropped issue's parent, siblings outside it, or any ancestor (143:G3)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const tree: TreeNode[] = buildTree(randomIssues(rng(seed)));
            const parents: Map<string, string | null> = parentMap(tree);
            for (const node of nodes(tree).filter((t: TreeNode) => t.issue.inQuery)) {
                const sub: string[] = subtreeOf(tree, node.issue.id);
                for (const up of ancestorsOf(parents, node.issue.id)) {
                    expect(sub).not.toContain(up);
                }
                const parent: string | null = parents.get(node.issue.id) ?? null;
                for (const sibling of nodes(tree).filter((t: TreeNode) => t.issue.id !== node.issue.id && (parents.get(t.issue.id) ?? null) === parent)) {
                    expect(sub).not.toContain(sibling.issue.id);
                }
            }
        }
    });

    it("property: the subtree holds only issues the backlog query returned (143:G4)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const issues: LiveIssue[] = randomIssues(rng(seed));
            const returned: Set<string> = new Set(issues.filter((i) => i.inQuery).map((i) => i.id));
            const tree: TreeNode[] = buildTree(issues);
            for (const node of nodes(tree)) {
                for (const id of subtreeOf(tree, node.issue.id).slice(node.issue.inQuery ? 0 : 1)) {
                    expect(returned.has(id)).toBe(true);
                }
            }
        }
    });

    it("property: the subtree names each issue at most once, even when parent links form a loop (143:G5)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const tree: TreeNode[] = buildTree(randomIssues(rng(seed)));
            for (const node of nodes(tree)) {
                const sub: string[] = subtreeOf(tree, node.issue.id);
                expect(new Set(sub).size).toBe(sub.length);
            }
        }
        // A direct loop: 1 → 2 → 1.
        const loop: LiveIssue[] = [
            { id: "I1", number: 1, title: "", state: "OPEN", repo: "r", parentId: "I2", inQuery: true },
            { id: "I2", number: 2, title: "", state: "OPEN", repo: "r", parentId: "I1", inQuery: true },
        ];
        const tree: TreeNode[] = buildTree(loop);
        expect(subtreeOf(tree, "I1")).toEqual(["I1", "I2"]);
    });

    it("property: in the subtree every child comes after its parent, depth first (143:G12)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const tree: TreeNode[] = buildTree(randomIssues(rng(seed)));
            const parents: Map<string, string | null> = parentMap(tree);
            for (const node of nodes(tree).filter((t: TreeNode) => t.issue.inQuery)) {
                const sub: string[] = subtreeOf(tree, node.issue.id);
                sub.forEach((id: string, i: number) => {
                    for (const up of ancestorsOf(parents, id)) {
                        const at: number = sub.indexOf(up);
                        if (at >= 0) {
                            expect(at).toBeLessThan(i);
                            // Depth first: everything between an ancestor and its descendant sits under that ancestor.
                            for (const between of sub.slice(at + 1, i)) {
                                expect(ancestorsOf(parents, between)).toContain(up);
                            }
                        }
                    }
                });
            }
        }
    });
});

describe("placement of a block (143:G12, 143:G13)", () => {
    it("property: the block stays contiguous and in order, at the top or bottom without an anchor, and directly under its anchor with one (143:G12, 143:G13)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const rest: string[] = Array.from({ length: pick(r, 8) }, (_, i) => `R${i}`);
            const block: string[] = Array.from({ length: 1 + pick(r, 5) }, (_, i) => `B${i}`);
            const end: boolean = r() < 0.5;
            const anchor: string | null = rest.length > 0 && r() < 0.6 ? rest[pick(r, rest.length)]! : null;
            // The anchor's own rows are a run right after it.
            const at: number = anchor === null ? -1 : rest.indexOf(anchor);
            const runEnd: number = at < 0 ? -1 : at + pick(r, rest.length - at);
            const under = (id: string): boolean => at >= 0 && rest.indexOf(id) >= at && rest.indexOf(id) <= runEnd;
            const out: string[] = placeBlock(rest, block, anchor, under, end);
            expect(out.length).toBe(rest.length + block.length);
            expect(out.filter((x) => x.startsWith("R"))).toEqual(rest);
            const first: number = out.indexOf(block[0]!);
            expect(out.slice(first, first + block.length)).toEqual(block);
            if (anchor === null) {
                expect(first).toBe(end ? rest.length : 0);
            } else if (!end) {
                expect(out[first - 1]).toBe(anchor);
            } else {
                expect(out[first - 1]).toBe(rest[runEnd]);
            }
        }
    });

    it("finds the nearest ancestor that shows as a row in the band (143:G13)", () => {
        const parents: Map<string, string | null> = new Map([
            ["a", null],
            ["b", "a"],
            ["c", "b"],
            ["d", "c"],
        ]);
        expect(anchorOf(parents, "d", (id) => id === "a" || id === "b")).toBe("b");
        expect(anchorOf(parents, "d", () => false)).toBeNull();
        expect(anchorOf(parents, "d", (id) => id === "d")).toBeNull();
    });
});

describe("the save limit (143:G8)", () => {
    it("property: never more than four jobs run at once, and every job runs, in the order given (143:G8)", async () => {
        for (let seed = 1; seed <= 40; seed++) {
            const r = rng(seed);
            const limiter = createLimiter(4);
            let running: number = 0;
            let most: number = 0;
            const started: number[] = [];
            const count: number = 1 + pick(r, 30);
            const jobs: Promise<number>[] = [];
            for (let i = 0; i < count; i++) {
                const delay: number = pick(r, 3);
                jobs.push(
                    limiter.run(async () => {
                        started.push(i);
                        running++;
                        most = Math.max(most, running, limiter.active());
                        for (let k = 0; k <= delay; k++) {
                            await Promise.resolve();
                        }
                        running--;
                        return i;
                    }),
                );
            }
            expect(await Promise.all(jobs)).toEqual(Array.from({ length: count }, (_, i) => i));
            expect(most).toBeLessThanOrEqual(4);
            expect(started).toEqual(Array.from({ length: count }, (_, i) => i));
            expect(limiter.active()).toBe(0);
        }
    });

    it("runs the next job after a job that throws (143:G8)", async () => {
        const limiter = createLimiter(1);
        const a = limiter.run(async () => {
            throw new Error("no");
        });
        const b = limiter.run(async () => 2);
        await expect(a).rejects.toThrow("no");
        expect(await b).toBe(2);
    });
});

describe("the drop notice (143:G11)", () => {
    const CAUSES: MoveCause[] = ["not-allowed", "sprint-gone", "backend-unavailable", "other"];
    it("property: names every failed issue exactly once, with its cause (143:G11)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const numbers: number[] = [...new Set(Array.from({ length: 1 + pick(r, 12) }, () => 1 + pick(r, 500)))];
            const failures: DropFailure[] = numbers.map((n: number) => ({ number: n, cause: CAUSES[pick(r, CAUSES.length)]! }));
            const text: string = dropNotice(failures);
            for (const f of failures) {
                const matches: RegExpMatchArray[] = [...text.matchAll(new RegExp(`#${f.number}(?![0-9])`, "g"))];
                expect(matches).toHaveLength(1);
                // The issue's cause is the sentence that follows the sentence naming it.
                const sentence: string = text.slice(matches[0]!.index!).split(" not saved. ")[1]!;
                expect(sentence.startsWith(
                    { "not-allowed": "You are not allowed", "sprint-gone": "That sprint", "project-refused": "Ask your team", "backend-unavailable": "Raiden's backend", other: "Something went wrong", "rate-limit": "GitHub's rate limit", "unknown-issue": "Something went wrong", foreign: "It is in another repository" }[f.cause],
                )).toBe(true);
            }
        }
    });

    it("words one failure and several failures of one cause (143:G11)", () => {
        expect(dropNotice([{ number: 4, cause: "other" }])).toBe("The move of #4 was not saved. Something went wrong.");
        expect(dropNotice([{ number: 12, cause: "sprint-gone" }, { number: 15, cause: "sprint-gone" }])).toBe("The moves of #12 and #15 were not saved. That sprint no longer exists.");
        expect(dropNotice([{ number: 1, cause: "other" }, { number: 2, cause: "other" }, { number: 3, cause: "other" }])).toBe("The moves of #1, #2 and #3 were not saved. Something went wrong.");
        expect(dropNotice([{ number: null, cause: "other" }])).toBe("The move of the issue was not saved. Something went wrong.");
    });
});

describe("which issues follow a parent to another band (epic #373, story #374)", () => {
    it("property: an open listed issue follows exactly when it and every open issue between it and the moved one had its nearest open parent's sprint or none (373:G1, 373:G2, 373:G3)", () => {
        for (let seed = 1; seed <= RUNS * 5; seed++) {
            const r = rng(seed);
            const issues: LiveIssue[] = randomIssues(r).map((i: LiveIssue) => ({ ...i, state: r() < 0.2 ? "CLOSED" : "OPEN" }));
            const sprints: Map<string, string | null> = new Map(issues.map((i: LiveIssue) => [i.id, [null, "a", "b"][pick(r, 3)]!]));
            const sprintOf = (issue: LiveIssue): string | null => sprints.get(issue.id) ?? null;
            const listed = (id: string): boolean => issues.some((i: LiveIssue) => i.id === id && i.inQuery && i.state !== "CLOSED");
            const tree: TreeNode[] = buildTree(issues);
            const parents: Map<string, string | null> = parentMap(tree);
            const all: Map<string, LiveIssue> = new Map(nodes(tree).map((t: TreeNode) => [t.issue.id, t.issue]));
            for (const root of nodes(tree).filter((t: TreeNode) => listed(t.issue.id))) {
                const id: string = root.issue.id;
                const got: string[] = followersOf(tree, id, sprintOf, listed);
                const expected: string[] = [...all.keys()].filter((x: string) => {
                    const up: string[] = ancestorsOf(parents, x);
                    if (!listed(x) || !up.includes(id)) {
                        return false;
                    }
                    // The open issues from x up to the moved one, the moved one last.
                    const line: string[] = [x, ...up.slice(0, up.indexOf(id) + 1)].filter((y: string) => all.get(y)!.state !== "CLOSED");
                    return line.slice(0, -1).every((y: string, i: number) => sprintOf(all.get(y)!) === null || sprintOf(all.get(y)!) === sprintOf(all.get(line[i + 1]!)!));
                });
                expect(got[0]).toBe(id);
                expect(got.slice(1).sort()).toEqual(expected.sort());
                expect(new Set(got).size).toBe(got.length);
            }
        }
    });
});
