// Epic #324, story #326: the carry-over band's remembered collapsed state (D5). The property test uses
// a seeded generator, as the placement tests do, so a failure can be replayed.
import { describe, expect, it } from "vitest";
import { readCarryCollapsed } from "./carryover.ts";

function rng(seed: number): () => number {
    let a: number = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t: number = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe("the remembered collapsed state (story #326)", () => {
    it("starts expanded when nothing is stored (324:G12)", () => {
        expect(readCarryCollapsed(undefined)).toBe(false);
    });

    it("reads a stored true as collapsed and a stored false as expanded (324:G12)", () => {
        expect(readCarryCollapsed(true)).toBe(true);
        expect(readCarryCollapsed(false)).toBe(false);
    });

    it("reads collapsed only from a stored true, whatever else is stored (324:G12)", () => {
        const next: () => number = rng(326);
        const pool: unknown[] = [null, undefined, 0, 1, "true", "", "collapsed", {}, [], [true], { collapsed: true }, NaN, true, false];
        for (let i = 0; i < 200; i++) {
            const value: unknown = pool[Math.floor(next() * pool.length)];
            expect(readCarryCollapsed(value)).toBe(value === true);
        }
    });
});
