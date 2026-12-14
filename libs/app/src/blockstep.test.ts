// Story #160 of epic #159: the pure logic of a block move with the keyboard. Property tests over
// random bands, driven by a small seeded generator (the repository has no property-testing library).
import { describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { blockOf, insertBlock, keepsParents, stepBlock, type ListItem } from "./backloglist.ts";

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

const item = (id: string, parents: string[] = []): ListItem => ({
    issue: { id, number: Number(id.replace(/\D/g, "")), title: id, state: "OPEN", repo: "a/b", parentId: parents[parents.length - 1] ?? null, inQuery: true } as LiveIssue,
    chain: [],
    parents,
    depth: parents.length,
});
const ids = (items: ListItem[]): string[] => items.map((i) => i.issue.id);

// A random band: a random forest in tree order, then a few random swaps so some rows sit apart.
function randomBand(r: () => number): ListItem[] {
    const n: number = 1 + pick(r, 12);
    const out: ListItem[] = [];
    const chains: string[][] = [];
    for (let i = 0; i < n; i++) {
        const above: number = out.length === 0 ? -1 : pick(r, out.length + 1) - 1;
        const parents: string[] = above < 0 ? [] : [...chains[above]!, out[above]!.issue.id];
        // Keep tree order: place after the chosen parent's run.
        let at: number = out.length;
        if (above >= 0) {
            at = above + 1;
            while (at < out.length && out[at]!.parents.includes(out[above]!.issue.id)) at++;
        }
        out.splice(at, 0, item(`I${i}`, parents));
        chains.splice(at, 0, parents);
    }
    for (let s = pick(r, 3); s > 0; s--) {
        const a: number = pick(r, out.length);
        const b: number = pick(r, out.length);
        [out[a], out[b]] = [out[b]!, out[a]!];
    }
    return out;
}
// A random subset of the band is hidden by a filter or a collapse.
const hide = (r: () => number, all: ListItem[], p: number): Set<string> => new Set(all.filter(() => r() < p).map((i) => i.issue.id));
const isParent = (all: ListItem[], id: string): boolean => all.some((i) => i.parents.includes(id));

describe("block moves with the keyboard, pure logic (story #160)", () => {
    it("moves the parent row with the unbroken run under it and keeps the run's order (159:G1)", () => {
        const all = [item("A"), item("B", ["A"]), item("C", ["A", "B"]), item("D"), item("E", ["D"])];
        expect(stepBlock(all, all, "A", 1)).toEqual(["D", "E", "A", "B", "C"]);
        expect(stepBlock(all, all, "D", -1)).toEqual(["D", "E", "A", "B", "C"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const id = all[pick(r, all.length)]!.issue.id;
            const by = r() < 0.5 ? -1 : 1;
            const next = stepBlock(all, all, id, by);
            if (next === null) continue;
            const block = blockOf(all, id);
            const at = next.indexOf(block[0]!);
            expect(next.slice(at, at + block.length)).toEqual(block);
            expect([...next].sort()).toEqual(ids(all).sort());
        }
    });

    it("passes the whole neighbouring block, not only its first row, and not the whole epic above (159:G2)", () => {
        const all = [item("A"), item("B", ["A"]), item("C", ["A", "B"]), item("D"), item("E", ["D"])];
        expect(stepBlock(all, all, "D", -1)).toEqual(["D", "E", "A", "B", "C"]);
        const epic = [item("E1"), item("S1", ["E1"]), item("T1", ["E1", "S1"]), item("S2", ["E1"]), item("T2", ["E1", "S2"])];
        expect(stepBlock(epic, epic, "S2", -1)).toEqual(["E1", "S2", "T2", "S1", "T1"]);
        expect(stepBlock(epic, epic, "S1", 1)).toEqual(["E1", "S2", "T2", "S1", "T1"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const id = all[pick(r, all.length)]!.issue.id;
            const block = blockOf(all, id);
            if (block.length < 2) continue;
            const down = stepBlock(all, all, id, 1);
            if (down === null) continue;
            // The next item after the block is a unit start; the whole unit ends up above the block.
            const q = all.findIndex((i) => i.issue.id === id) + block.length;
            const unit = blockOf(all, all[q]!.issue.id);
            expect(down.indexOf(block[0]!)).toBe(down.indexOf(unit[unit.length - 1]!) + 1);
        }
    });

    it("moves a row with no rows under it exactly one shown place (159:G3)", () => {
        const all = [item("A"), item("B", ["A"]), item("C", ["A"]), item("D"), item("E", ["D"])];
        // Next to its siblings, and across a block edge.
        expect(stepBlock(all, all, "B", 1)).toEqual(["A", "C", "B", "D", "E"]);
        // A row never leaves its parent's rows.
        expect(stepBlock(all, all, "E", -1)).toBeNull();
        expect(stepBlock(all, all, "C", 1)).toBeNull();
        expect(stepBlock(all, all, "B", -1)).toBeNull();
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const id = all[pick(r, all.length)]!.issue.id;
            if (blockOf(all, id).length !== 1) continue;
            const from = all.findIndex((i) => i.issue.id === id);
            const by = r() < 0.5 ? -1 : 1;
            const next = stepBlock(all, all, id, by);
            // Null only at an edge, or when the step would leave the row's parent's rows.
            if (next === null) {
                const edge: boolean = by < 0 ? from === 0 : from === all.length - 1;
                const order: string[] = ids(all);
                const stepped: string[] = insertBlock(order, [id], by < 0 ? order[from - 1]! : (order[from + 2] ?? null));
                expect(edge || !keepsParents(all, stepped, [id])).toBe(true);
                continue;
            }
            expect(keepsParents(all, next, [id])).toBe(true);
        }
    });

    it("passes the whole neighbouring unit when one place would enter another parent's rows", () => {
        const all = [item("I"), item("X", ["I"]), item("Y", ["I"]), item("y1", ["I", "Y"])];
        expect(stepBlock(all, all, "X", 1)).toEqual(["I", "Y", "y1", "X"]);
        expect(stepBlock(all, all, "X", -1)).toBeNull();
        const up = [item("I"), item("Y", ["I"]), item("y1", ["I", "Y"]), item("X", ["I"])];
        expect(stepBlock(up, up, "X", -1)).toEqual(["I", "X", "Y", "y1"]);
        const under = (id: string): ListItem => ({ ...item(id, ["Q"]), chain: [{ id: "Q" } as LiveIssue] });
        const crumbs = [under("P"), under("R"), under("S"), item("Z")];
        expect(stepBlock(crumbs, crumbs, "Z", -1)).toEqual(["Z", "P", "R", "S"]);
    });

    it("moves a row within its parent past rows a filter hides", () => {
        const all = [item("A"), item("a1", ["A"]), item("a2", ["A"]), item("B"), item("b1", ["B"])];
        const visible = all.slice(0, 3);
        expect(stepBlock(all, visible, "a1", 1)).toEqual(["A", "a2", "a1", "B", "b1"]);
    });

    it("keeps every row outside the moved block in its relative order, hidden rows included (159:G5)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hidden = hide(r, all, 0.3);
            const visible = all.filter((i) => !hidden.has(i.issue.id));
            if (visible.length === 0) continue;
            const id = visible[pick(r, visible.length)]!.issue.id;
            const next = stepBlock(all, visible, id, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = new Set(blockOf(all, id));
            expect(next.filter((x) => !block.has(x))).toEqual(ids(all).filter((x) => !block.has(x)));
        }
    });

    it("moves the rows of the block that a filter or a collapse hides along with it (159:G6)", () => {
        const all = [item("A"), item("B", ["A"]), item("C", ["A"]), item("D")];
        const visible = [all[0]!, all[3]!];
        expect(stepBlock(all, visible, "A", 1)).toEqual(["D", "A", "B", "C"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const parents = all.filter((i) => isParent(all, i.issue.id));
            if (parents.length === 0) continue;
            const id = parents[pick(r, parents.length)]!.issue.id;
            const block = blockOf(all, id);
            const hidden = new Set(block.slice(1).filter(() => r() < 0.7));
            const visible = all.filter((i) => !hidden.has(i.issue.id));
            const next = stepBlock(all, visible, id, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const at = next.indexOf(id);
            expect(next.slice(at, at + block.length)).toEqual(block);
        }
    });

    it("does not pull along a row that sits apart from its parent row (159:G7)", () => {
        const all = [item("A"), item("B", ["A"]), item("X"), item("C", ["A"]), item("D")];
        expect(blockOf(all, "A")).toEqual(["A", "B"]);
        expect(stepBlock(all, all, "A", 1)).toEqual(["X", "A", "B", "C", "D"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const id = all[pick(r, all.length)]!.issue.id;
            const block = blockOf(all, id);
            const at = all.findIndex((i) => i.issue.id === id);
            for (const i of all) {
                const index = all.indexOf(i);
                if (i.parents.includes(id) && index > at + block.length) expect(block).not.toContain(i.issue.id);
            }
        }
    });

    it("never lands between a collapsed parent row and the rows it hides (159:G29)", () => {
        const all = [item("A"), item("B", ["A"]), item("C", ["A"]), item("D")];
        const visible = [all[0]!, all[3]!];
        expect(stepBlock(all, visible, "D", -1)).toEqual(["D", "A", "B", "C"]);
        const single = [item("S"), item("A"), item("B", ["A"]), item("C", ["A"])];
        const shown = [single[0]!, single[1]!];
        expect(stepBlock(single, shown, "S", 1)).toEqual(["A", "B", "C", "S"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const collapsed = new Set(all.filter((i) => isParent(all, i.issue.id) && r() < 0.5).map((i) => i.issue.id));
            const visible = all.filter((i) => !i.parents.some((p) => collapsed.has(p)));
            const id = visible[pick(r, visible.length)]!.issue.id;
            const next = stepBlock(all, visible, id, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = new Set(blockOf(all, id));
            // Each collapsed parent row outside the block keeps its hidden run right after it.
            for (const c of collapsed) {
                if (block.has(c)) continue;
                const run = blockOf(all, c).slice(1).filter((x) => !block.has(x));
                const at = next.indexOf(c);
                expect(next.slice(at + 1, at + 1 + run.length)).toEqual(run);
            }
        }
    });

    it("keeps a collapsed parent row's block whole when it moves, so nothing changes its collapsed state (159:G30)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const parents = all.filter((i) => isParent(all, i.issue.id));
            if (parents.length === 0) continue;
            const id = parents[pick(r, parents.length)]!.issue.id;
            const visible = all.filter((i) => !i.parents.includes(id));
            const next = stepBlock(all, visible, id, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = blockOf(all, id);
            const at = next.indexOf(id);
            expect(next.slice(at, at + block.length)).toEqual(block);
        }
    });

    it("inserts a block at a gap and keeps its inner order, the step every move shares (159:G10)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const block = blockOf(all, all[pick(r, all.length)]!.issue.id);
            const rest = ids(all).filter((x) => !block.includes(x));
            const before = rest.length === 0 || r() < 0.2 ? null : rest[pick(r, rest.length)]!;
            const next = insertBlock(ids(all), block, before);
            const at = next.indexOf(block[0]!);
            expect(next.slice(at, at + block.length)).toEqual(block);
            expect(next.filter((x) => !block.includes(x))).toEqual(rest);
            expect(before === null ? at + block.length === next.length : next[at + block.length]).toBe(before === null ? true : before);
        }
    });
});
