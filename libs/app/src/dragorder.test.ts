// Story #162 of epic #159: the pure logic of dropping a block at a gap inside its band. Property
// tests over random bands, driven by a small seeded generator (the repository has no
// property-testing library).
import { describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { blockOf, dropOrder, gapAt, headerBlock, type ListItem } from "./backloglist.ts";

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
const RUNS: number = 300;
const pick = (r: () => number, n: number): number => Math.floor(r() * n);

const issue = (id: string): LiveIssue => ({ id, number: Number(id.replace(/\D/g, "")), title: id, state: "OPEN", repo: "a/b", parentId: null, inQuery: true }) as LiveIssue;
const item = (id: string, outside: string | null = null, rows: string[] = []): ListItem => ({
    issue: issue(id),
    chain: outside === null ? [] : [{ ...issue(outside), inQuery: false }],
    parents: [...(outside === null ? [] : [outside]), ...rows],
    depth: rows.length,
});
const ids = (items: ListItem[]): string[] => items.map((i) => i.issue.id);

// A random band: roots under one of two outside parents or none, each with a few indented rows.
function randomBand(r: () => number): ListItem[] {
    const out: ListItem[] = [];
    let n = 0;
    for (let roots = 1 + pick(r, 4); roots > 0; roots--) {
        const outside: string | null = ["X1", "X2", null][pick(r, 3)]!;
        const root = `R${n++}`;
        out.push(item(root, outside));
        for (let kids = pick(r, 3); kids > 0; kids--) {
            out.push(item(`K${n++}`, outside, [root]));
        }
    }
    return out;
}

describe("dropping a block at a gap (epic #159, story #162)", () => {
    it("places the whole block directly before the gap, keeps its inner order and every other row's order (159:G10)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all: ListItem[] = randomBand(r);
            const order: string[] = ids(all);
            const root: string = order[pick(r, order.length)]!;
            const block: string[] = r() < 0.5 ? blockOf(all, root) : headerBlock(all, [root]);
            const rest: string[] = order.filter((x) => !block.includes(x));
            const before: string | null = rest.length === 0 || r() < 0.2 ? null : rest[pick(r, rest.length)]!;
            const next: string[] | null = dropOrder(order, block, before);
            const result: string[] = next ?? order;
            expect(result.slice().sort()).toEqual(order.slice().sort());
            expect(result.filter((x) => !block.includes(x))).toEqual(rest);
            const at: number = result.indexOf(block[0]!);
            expect(result.slice(at, at + block.length)).toEqual(block);
            const after: string | undefined = result[at + block.length];
            expect(after).toBe(before ?? undefined);
        }
    });

    it("changes nothing for a gap inside the block or right next to it (159:G13)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all: ListItem[] = randomBand(r);
            const order: string[] = ids(all);
            const root: string = order[pick(r, order.length)]!;
            const block: string[] = blockOf(all, root);
            for (const inside of block) {
                expect(dropOrder(order, block, inside)).toBeNull();
            }
            const next: string | null = order[order.indexOf(block[block.length - 1]!) + 1] ?? null;
            expect(dropOrder(order, block, next)).toBeNull();
        }
    });

    it("changes nothing for the gap right below the block when filter-hidden rows sit between (159:G13)", () => {
        const order: string[] = ["A", "a1", "X", "B"];
        const shown: string[] = ["A", "a1", "B"];
        expect(dropOrder(order, ["A", "a1"], "B", shown)).toBeNull();
        expect(dropOrder(["B", "A", "a1", "X"], ["A", "a1"], null, ["B", "A", "a1"])).toBeNull();
        expect(dropOrder(["X", "A", "a1", "B"], ["A", "a1"], "A", ["A", "a1", "B"])).toBeNull();
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all: ListItem[] = randomBand(r);
            const order: string[] = ids(all);
            const visible: string[] = order.filter(() => r() < 0.6);
            const root: string = order[pick(r, order.length)]!;
            const block: string[] = r() < 0.5 ? blockOf(all, root) : headerBlock(all, [root]);
            const own: string[] = visible.filter((x) => block.includes(x));
            if (own.length === 0) {
                continue;
            }
            // The gaps right above, inside and right below the block's shown rows.
            const from: number = visible.indexOf(own[0]!);
            const to: number = visible.indexOf(own[own.length - 1]!);
            for (let gap = from; gap <= to + 1; gap++) {
                expect(dropOrder(order, block, visible[gap] ?? null, visible)).toBeNull();
            }
            // Any other shown gap places the block there.
            const others: number[] = [...visible.keys(), visible.length].filter((g) => g < from || g > to + 1);
            if (others.length === 0) {
                continue;
            }
            const gap: number = others[pick(r, others.length)]!;
            const before: string | null = visible[gap] ?? null;
            const next: string[] | null = dropOrder(order, block, before, visible);
            const result: string[] = next ?? order;
            const at: number = result.indexOf(block[0]!);
            expect(result.slice(at, at + block.length)).toEqual(block);
            expect(result[at + block.length]).toBe(before ?? undefined);
        }
    });

    it("never lands between a collapsed parent row and the rows it hides, a drop at a shown gap passes them both (159:G29)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all: ListItem[] = randomBand(r);
            const order: string[] = ids(all);
            const parents: string[] = order.filter((x) => blockOf(all, x).length > 1);
            if (parents.length === 0) {
                continue;
            }
            const collapsed: string = parents[pick(r, parents.length)]!;
            const run: string[] = blockOf(all, collapsed);
            const hidden: Set<string> = new Set(run.slice(1));
            const shown: string[] = order.filter((x) => !hidden.has(x));
            const movable: string[] = shown.filter((x) => !run.includes(x));
            if (movable.length === 0) {
                continue;
            }
            const root: string = movable[pick(r, movable.length)]!;
            const block: string[] = blockOf(all, root);
            const candidates: (string | null)[] = [...shown.filter((x) => !block.includes(x)), null];
            const before: string | null = candidates[pick(r, candidates.length)]!;
            const result: string[] = dropOrder(order, block, before) ?? order;
            const at: number = result.indexOf(collapsed);
            expect(result.slice(at, at + run.length)).toEqual(run);
        }
    });

    it("picks the gap by the rows' midpoints: the number of midpoints above the pointer (159:G12)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const middles: number[] = Array.from({ length: pick(r, 8) }, (_, i) => i * 30 + 10);
            const y: number = r() * 300 - 20;
            expect(gapAt(middles, y)).toBe(middles.filter((m) => m <= y).length);
        }
    });
});
