// Story #161 of epic #159: the pure logic of moving a parent header with its group. Property tests
// over random bands, driven by a small seeded generator (the repository has no property-testing library).
import { describe, expect, it } from "vitest";
import type { LiveIssue } from "./backlogload.ts";
import { blockOf, groupItems, headerBlock, stepHeader, type ListItem } from "./backloglist.ts";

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
        expect(stepHeader(all, all, all, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, all, all, "E", -1)).toEqual(["A", "B", "C", "D", "E", "F", "G", "L"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hs = headers(all);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const next = stepHeader(all, all, all, first, r() < 0.5 ? -1 : 1);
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
        expect(stepHeader(all, all, all, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, all, all, "C", -1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        // A parent row with rows under it is one neighbouring block.
        const blocks = [item("P"), item("Q", null, ["P"]), item("A", "X1"), item("B", "X1")];
        expect(stepHeader(blocks, blocks, blocks, "A", -1)).toEqual(["A", "B", "P", "Q"]);
        expect(stepHeader(blocks, blocks, blocks, "A", 1)).toBeNull();
        const down = [item("A", "X1"), item("B", "X1"), item("P"), item("Q", null, ["P"]), item("Z")];
        expect(stepHeader(down, down, down, "A", 1)).toEqual(["P", "Q", "A", "B", "Z"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hs = headers(all);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const block = headerBlock(all, [first]);
            const at = all.findIndex((i) => i.issue.id === first);
            const down = stepHeader(all, all, all, first, 1);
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
            const next = stepHeader(all, visible, visible, first, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const shown = groupItems(visible).find((g) => g.items.some((i) => i.issue.id === first))!;
            const block = new Set(headerBlock(all, ids(shown.items)));
            expect(next.filter((x) => !block.has(x))).toEqual(ids(all).filter((x) => !block.has(x)));
        }
    });

    it("moves the rows of the group that a filter or a collapse hides along with it (159:G6)", () => {
        const all = BAND();
        const visible = all.filter((i) => i.issue.id !== "D");
        expect(stepHeader(all, visible, visible, "C", -1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        expect(stepHeader(all, visible, visible, "A", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
        // A header whose first row is hidden: the shown group still carries the hidden first row.
        const firstGone = all.filter((i) => i.issue.id !== "A");
        expect(stepHeader(all, firstGone, firstGone, "B", 1)).toEqual(["C", "D", "A", "B", "L", "E", "F", "G"]);
    });

    it("does not pull along a row that sits apart from its group (159:G7)", () => {
        const all = [item("A", "X1"), item("B", "X1"), item("L"), item("C", "X1"), item("M")];
        // C has the same parent as A and B but is not next to them: it is a group of its own.
        expect(headerBlock(all, ["A"])).toEqual(["A", "B"]);
        expect(stepHeader(all, all, all, "A", 1)).toEqual(["L", "A", "B", "C", "M"]);
    });

    it("never places the group between a collapsed parent row and its hidden rows (159:G29)", () => {
        // Row P is collapsed: Q is hidden. Moving the header A down passes P and Q as one unit.
        const all = [item("A", "X1"), item("P"), item("Q", null, ["P"]), item("Z")];
        const visible = all.filter((i) => i.issue.id !== "Q");
        expect(stepHeader(all, all, visible, "A", 1)).toEqual(["P", "Q", "A", "Z"]);
        const up = [item("P"), item("Q", null, ["P"]), item("A", "X1")];
        expect(stepHeader(up, up, up.filter((i) => i.issue.id !== "Q"), "A", -1)).toEqual(["A", "P", "Q"]);
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const hidden = new Set(all.filter((i) => i.parents.some((p) => p.startsWith("R")) && r() < 0.5).map((i) => i.issue.id));
            const visible = all.filter((i) => !hidden.has(i.issue.id));
            const hs = headers(visible);
            if (hs.length === 0) continue;
            const first = hs[pick(r, hs.length)]!;
            const next = stepHeader(all, all, visible, first, r() < 0.5 ? -1 : 1);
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

    // Row a1 sits under parent P and holds x1 through Y, a parent outside the band, so x1 draws as a
    // group of its own. Collapsing a1 hides x1, and the groups a1 and c3 of P then sit next to each other.
    const COLLAPSE = (): ListItem[] => [
        item("z"),
        item("a1", "P"),
        { issue: issue("x1"), chain: [{ ...issue("Y"), inQuery: false }], parents: ["P", "a1", "Y"], depth: 1 },
        item("c3", "P"),
    ];

    it("finds a header's group among the groups the list draws, not among the rows a collapse leaves (159:G4, 159:G6, 159:G29)", () => {
        const all = COLLAPSE();
        const visible = all.filter((i) => i.issue.id !== "x1");
        // The header of c3 moves c3 alone, past a1 and its hidden row x1.
        expect(stepHeader(all, all, visible, "c3", -1)).toEqual(["z", "c3", "a1", "x1"]);
        // The header of a1 takes the row hidden under a1 with it.
        expect(headerBlock(all, ["a1"])).toEqual(["a1", "x1"]);
        expect(stepHeader(all, all, visible, "a1", -1)).toEqual(["a1", "x1", "z", "c3"]);
        expect(stepHeader(all, all, visible, "a1", 1)).toEqual(["z", "c3", "a1", "x1"]);
        // A header whose first row a collapse hides still moves its shown rows: x1 and x2 sit apart
        // from a1, which is collapsed.
        const apart: ListItem[] = [
            item("a1", "Y0"),
            item("z"),
            { issue: issue("x1"), chain: [{ ...issue("Y"), inQuery: false }], parents: ["Y0", "a1", "Y"], depth: 1 },
            { issue: issue("x2"), chain: [{ ...issue("Y"), inQuery: false }], parents: ["Y"], depth: 0 },
        ];
        const shownApart = apart.filter((i) => i.issue.id !== "x1");
        expect(stepHeader(apart, apart, shownApart, "x1", -1)).toEqual(["a1", "x1", "x2", "z"]);
    });

    it("moves exactly the drawn group with its indented rows when a collapse hides rows, over random bands (159:G4, 159:G6, 159:G29)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const all = randomBand(r);
            const parents = ids(all).filter((x) => all.some((i) => i.parents.includes(x)));
            const collapsed = new Set(parents.filter(() => r() < 0.5));
            const visible = all.filter((i) => !i.parents.some((p) => collapsed.has(p)));
            const drawn = groupItems(all).filter((g) => g.chain.length > 0 && g.items.some((i) => visible.includes(i)));
            if (drawn.length === 0) continue;
            const group = drawn[pick(r, drawn.length)]!;
            const next = stepHeader(all, all, visible, group.items[0]!.issue.id, r() < 0.5 ? -1 : 1);
            if (next === null) continue;
            const block = headerBlock(all, ids(group.items));
            // The block holds the drawn group's rows and no row of another drawn group.
            expect(block.filter((x) => !group.items.some((i) => i.issue.id === x)).every((x) => all.find((i) => i.issue.id === x)!.parents.some((p) => block.includes(p)))).toBe(true);
            const at = next.indexOf(block[0]!);
            expect(next.slice(at, at + block.length)).toEqual(block);
            expect(next.filter((x) => !block.includes(x))).toEqual(ids(all).filter((x) => !block.includes(x)));
            // Every collapsed parent row keeps its hidden rows directly under it.
            for (const p of collapsed) {
                const run = blockOf(all, p);
                const from = next.indexOf(p);
                expect(next.slice(from, from + run.length)).toEqual(run);
            }
        }
    });

    it("changes nothing at the ends of the band (159:G5)", () => {
        const all = BAND();
        expect(stepHeader(all, all, all, "A", -1)).toBeNull();
        const end = [item("L"), item("A", "X1"), item("B", "X1")];
        expect(stepHeader(end, end, end, "A", 1)).toBeNull();
    });
});
