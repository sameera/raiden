// Story #161 of epic #159: the pure logic of moving a parent header with its group. Property tests
// over random bands, driven by a small seeded generator (the repository has no property-testing library).
import { describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { groupItems, headerBlock, stepHeader, type ListItem } from "./backloglist.ts";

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

const issue = (id: string, parentId: string | null = null): LiveIssue =>
    ({ id, number: Number(id.replace(/\D/g, "")), title: id, state: "OPEN", repo: "a/b", parentId, inQuery: true }) as LiveIssue;
// `outside` is the parent outside the band that names the group's header; `rows` are band rows above.
const item = (id: string, outside: string | null = null, rows: string[] = []): ListItem => ({
    issue: issue(id),
    chain: outside === null ? [] : [{ ...issue(outside), inQuery: false }],
    parents: [...(outside === null ? [] : [outside]), ...rows],
    depth: rows.length,
});
const ids = (items: ListItem[]): string[] => items.map((i) => i.issue.id);

// A random band: roots under one of two outside parents or none, each with a few indented rows;
// then a few random swaps so some rows sit apart.
function randomBand(r: () => number): ListItem[] {
    const out: ListItem[] = [];
    let n = 0;
    for (let roots = 1 + pick(r, 4); roots > 0; roots--) {
        const outside: string | null = ["X1", "X2", null][pick(r, 3)]!;
        const root = `R${n++}`;
        out.push(item(root, outside));
        const kids: string[] = [];
        for (let k = pick(r, 4); k > 0; k--) {
            const id = `K${n++}`;
            const under: string[] = kids.length > 0 && r() < 0.4 ? [root, kids[kids.length - 1]!] : [root];
            out.push(item(id, outside, under));
            kids.push(id);
        }
    }
    for (let s = pick(r, 3); s > 0; s--) {
        const a = pick(r, out.length);
        const b = pick(r, out.length);
        [out[a], out[b]] = [out[b]!, out[a]!];
    }
    return out;
}
const headers = (visible: ListItem[]): string[] => groupItems(visible).filter((g) => g.chain.length > 0).map((g) => g.items[0]!.issue.id);
const hide = (r: () => number, all: ListItem[], p: number): Set<string> => new Set(all.filter(() => r() < p).map((i) => i.issue.id));

// Two groups under headers X1 and X2, a loose row, then a group with an indented row, as #271 sits under #276.
const BAND = (): ListItem[] => [
    item("A", "X1"),
    item("B", "X1"),
    item("C", "X2"),
    item("D", "X2", ["C"]),
    item("L"),
    item("E", "X3"),
    item("F", "X3", ["E"]),
    item("G", "X3"),
];

describe("moving a header with its group, pure logic (story #161)", () => {
    it("moves every row of the group, indented rows included, and keeps their order (159:G4)", () => {
        const all = BAND();
        expect(headerBlock(all, ["C"])).toEqual(["C", "D"]);
        expect(stepHeader(all, all, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, all, "E", -1)).toEqual(["A", "B", "C", "D", "E", "F", "G", "L"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hs = headers(all);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const next = stepHeader(all, all, first, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = headerBlock(all, [first]);
            const at = next.indexOf(block[0]!);
            expect(next.slice(at, at + block.length)).toEqual(block);
            expect(block).toEqual(ids(all).filter((x) => block.includes(x)));
            expect([...next].sort()).toEqual(ids(all).sort());
        }
    });

    it("passes the whole neighbouring group or block, not only its first row (159:G2)", () => {
        const all = BAND();
        // Down past the two-row group; up past the three-row group; past a loose row one place.
        expect(stepHeader(all, all, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, all, "C", -1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        // A parent row with rows under it is one neighbouring block.
        const blocks = [item("P"), item("Q", null, ["P"]), item("A", "X1"), item("B", "X1")];
        expect(stepHeader(blocks, blocks, "A", -1)).toEqual(["A", "B", "P", "Q"]);
        expect(stepHeader(blocks, blocks, "A", 1)).toBeNull();
        const down = [item("A", "X1"), item("B", "X1"), item("P"), item("Q", null, ["P"]), item("Z")];
        expect(stepHeader(down, down, "A", 1)).toEqual(["P", "Q", "A", "B", "Z"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hs = headers(all);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const block = headerBlock(all, [first]);
            const at = all.findIndex((i) => i.issue.id === first);
            const down = stepHeader(all, all, first, 1);
            if (down === null) continue;
            // The unit just below ends up directly above the block: the block is not placed inside it.
            const below = all[at + block.length]!;
            const groups = groupItems(all);
            const group = groups.find((g) => g.items.includes(below))!;
            const unit = group.items.length > 1 && group.chain.length > 0 ? group.items : [below];
            expect(down.indexOf(block[0]!)).toBeGreaterThan(down.indexOf(unit[unit.length - 1]!.issue.id));
        }
    });

    it("keeps every row outside the moved group in its relative order, hidden rows included (159:G5)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hidden = hide(r, all, 0.3);
            const visible = all.filter((i) => !hidden.has(i.issue.id));
            const hs = headers(visible);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const next = stepHeader(all, visible, first, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const shown = groupItems(visible).find((g) => g.items.some((i) => i.issue.id === first))!;
            const block = new Set(headerBlock(all, ids(shown.items)));
            expect(next.filter((x) => !block.has(x))).toEqual(ids(all).filter((x) => !block.has(x)));
        }
    });

    it("moves the rows of the group that a filter or a collapse hides along with it (159:G6)", () => {
        const all = BAND();
        const visible = all.filter((i) => i.issue.id !== "D");
        expect(stepHeader(all, visible, "C", -1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, visible, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        // A header whose first row is hidden: the shown group still carries the hidden first row.
        const firstGone = all.filter((i) => i.issue.id !== "A");
        expect(stepHeader(all, firstGone, "B", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
    });

    it("does not pull along a row that sits apart from its group (159:G7)", () => {
        const all = [item("A", "X1"), item("B", "X1"), item("L"), item("C", "X1"), item("M")];
        // C has the same parent as A and B but is not next to them: it is a group of its own.
        expect(headerBlock(all, ["A"])).toEqual(["A", "B"]);
        expect(stepHeader(all, all, "A", 1)).toEqual(["L", "A", "B", "C", "M"]);
    });

    it("never places the group between a collapsed parent row and its hidden rows (159:G29)", () => {
        // Row P is collapsed: Q is hidden. Moving the header A down passes P and Q as one unit.
        const all = [item("A", "X1"), item("P"), item("Q", null, ["P"]), item("Z")];
        const visible = all.filter((i) => i.issue.id !== "Q");
        expect(stepHeader(all, visible, "A", 1)).toEqual(["P", "Q", "A", "Z"]);
        const up = [item("P"), item("Q", null, ["P"]), item("A", "X1")];
        expect(stepHeader(up, up.filter((i) => i.issue.id !== "Q"), "A", -1)).toEqual(["A", "P", "Q"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hidden = new Set(all.filter((i) => i.parents.some((p) => p.startsWith("R")) && r() < 0.5).map((i) => i.issue.id));
            const visible = all.filter((i) => !hidden.has(i.issue.id));
            const hs = headers(visible);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const next = stepHeader(all, visible, first, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = new Set(headerBlock(all, [first]));
            // The block does not land between a row and a hidden row indented under it.
            const at = next.indexOf([...block][0]!);
            const before = next[at - 1];
            const follower = next[at + block.size];
            if (before !== undefined && follower !== undefined) {
                const below = all.find((i) => i.issue.id === follower)!;
                expect(hidden.has(follower) && below.parents.includes(before)).toBe(false);
            }
        }
    });

    it("changes nothing at the ends of the band (159:G5)", () => {
        const all = BAND();
        expect(stepHeader(all, all, "A", -1)).toBeNull();
        const end = [item("L"), item("A", "X1"), item("B", "X1")];
        expect(stepHeader(end, end, "A", 1)).toBeNull();
    });
});
