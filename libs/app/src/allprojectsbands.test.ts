import { describe, expect, it } from "vitest";
import type { Sprint, SyncLoad } from "./groomingsync.ts";
import type { LiveIssue } from "./backlogload.ts";
import type { Origin } from "./allprojectsload.ts";
import { bandsOf } from "./allprojectsload.ts";
import { allBands, backlogGroups, filterBands, groupHasRows } from "./allprojectsbands.ts";
import { DEFAULT_BAND_FILTERS } from "./bands.tsx";

type SyncOk = Extract<SyncLoad, { ok: true }>;
const TODAY = "2026-12-19";
const sprint = (id: string, start: string, end: string): Sprint => ({ id: `F#${id}`, field: "F", iteration: id, name: `Sprint ${id}`, start, end, synced: true });
const issue = (num: number, iteration?: string, title = `issue ${num}`): LiveIssue => ({
    id: `i${num}`, number: num, title, state: "OPEN", repo: "acme/a", parentId: null, inQuery: true,
    ...(iteration ? { iterations: [{ project: "P", field: "F", iteration }] } : {}),
});
const syncOf = (sprints: Sprint[]): SyncOk => ({
    ok: true, source: { project: "P", field: "F" }, backlogProject: "P", sprints, milestones: [], goals: {}, mayEdit: false,
    ownerUser: false, onRaiden: false, objectives: {}, objectiveLimit: 3, assignments: new Map(), orders: new Map(), placements: new Map(),
});
function origin(name: string, sprints: Sprint[], issues: LiveIssue[] = []): Origin {
    const sync = syncOf(sprints);
    const lead = { owner: "acme", name, url: `https://github.com/acme/${name}` };
    return { key: `repo:acme/${name}`, name, project: null, lead, repos: [lead], sync, issues, bands: bandsOf(issues, sync) };
}
const open = { hideCompleted: false, hideEmpty: false };

// A small seeded generator, so a failing case can be replayed.
function random(seed: number): () => number {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const DATES = ["2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"];

describe("the All Projects date bands", () => {
    it("puts sprints with the same start and end dates in one band (337:G13)", () => {
        const a = origin("a", [sprint("a1", "2026-12-21", "2027-01-03")]);
        const b = origin("b", [sprint("b1", "2026-12-21", "2027-01-03")]);
        const { bands } = allBands([a, b], DEFAULT_BAND_FILTERS, TODAY);
        expect(bands).toHaveLength(1);
        expect(bands[0]!.groups.map((g) => g.origin.name)).toEqual(["a", "b"]);
    });

    it("gives sprints whose start or end differs their own bands, in date order (337:G13)", () => {
        const a = origin("a", [sprint("a2", "2027-01-04", "2027-01-17"), sprint("a1", "2026-12-21", "2027-01-03")]);
        const b = origin("b", [sprint("b1", "2026-12-21", "2027-01-04"), sprint("b2", "2026-12-22", "2027-01-03")]);
        const { bands } = allBands([a, b], DEFAULT_BAND_FILTERS, TODAY);
        expect(bands.map((x) => `${x.start}..${x.end}`)).toEqual([
            "2026-12-21..2027-01-03", "2026-12-21..2027-01-04", "2026-12-22..2027-01-03", "2027-01-04..2027-01-17",
        ]);
    });

    it("keeps the bands in date order, each distinct date pair once, whatever order the origins come in (337:G13)", () => {
        for (let seed = 1; seed <= 200; seed++) {
            const next = random(seed);
            const pick = (): string => DATES[Math.floor(next() * DATES.length)]!;
            const origins: Origin[] = Array.from({ length: 1 + Math.floor(next() * 4) }, (_, o) =>
                origin(`o${o}`, Array.from({ length: Math.floor(next() * 5) }, (_, s) => {
                    const start = pick();
                    const end = pick() > start ? pick() : "2027-02-01";
                    return sprint(`${o}-${s}`, start, end < start ? "2027-02-01" : end);
                })),
            );
            const { bands } = allBands(origins, open, TODAY);
            const keys = bands.map((b) => `${b.start}|${b.end}`);
            expect(new Set(keys).size).toBe(keys.length);
            expect([...keys].sort()).toEqual(keys);
            const expected = new Set(origins.flatMap((o) => o.sync.sprints.map((s) => `${s.start}|${s.end}`)));
            expect(new Set(keys)).toEqual(expected);
            for (const band of bands) {
                for (const g of band.groups) {
                    expect([g.sprint.start, g.sprint.end]).toEqual([band.start, band.end]);
                }
            }
            const reversed = allBands([...origins].reverse(), open, TODAY);
            expect(reversed).toEqual({ bands, carried: [] });
        }
    });

    it("puts one group per origin sprint in a band, in origin-name order (337:G14)", () => {
        const zed = origin("zed", [sprint("z1", "2026-12-21", "2027-01-03")]);
        const amy = origin("amy", [sprint("m1", "2026-12-21", "2027-01-03")]);
        const { bands } = allBands([zed, amy], DEFAULT_BAND_FILTERS, TODAY);
        expect(bands[0]!.groups.map((g) => [g.origin.name, g.sprint.name])).toEqual([["amy", "Sprint m1"], ["zed", "Sprint z1"]]);
    });

    it("never repeats a group, and holds exactly the sprints the filters show (337:G14)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const next = random(seed);
            const origins = Array.from({ length: 3 }, (_, o) => origin(`o${o}`, [sprint(`s${o}`, DATES[Math.floor(next() * 2)]!, "2027-02-01")]));
            const groups = allBands(origins, open, TODAY).bands.flatMap((b) => b.groups.map((g) => `${g.origin.key}|${g.sprint.id}`));
            expect(new Set(groups).size).toBe(groups.length);
            expect(groups).toHaveLength(3);
        }
    });

    it("applies Grooming's ended-sprint and carry-over rules inside each origin (337:G12)", () => {
        const ended = sprint("old", "2026-11-02", "2026-11-15");
        const emptyEnded = sprint("gone", "2026-10-01", "2026-10-14");
        const now = sprint("now", "2026-12-14", "2026-12-27");
        const a = origin("a", [ended, emptyEnded, now], [issue(1, "old"), issue(2, "now")]);
        const all = allBands([a], DEFAULT_BAND_FILTERS, TODAY);
        // The ended sprint that holds an issue is carried over and has no band of its own.
        expect(all.carried.map((g) => g.sprint.id)).toEqual(["F#old"]);
        expect(all.bands.flatMap((b) => b.groups.map((g) => g.sprint.id))).toEqual(["F#now"]);
        // With the filters off, the empty ended sprint shows again, the carried one still does not.
        const shown = allBands([a], open, TODAY).bands.flatMap((b) => b.groups.map((g) => g.sprint.id));
        expect(shown).toEqual(["F#gone", "F#now"]);
    });

    it("assigns each issue to the sprint its origin's own page gives it (337:G12)", () => {
        const a = origin("a", [sprint("a1", "2026-12-21", "2027-01-03")], [issue(1, "a1"), issue(2)]);
        expect(a.bands.get("i1")).toBe("F#a1");
        expect(a.bands.get("i2")).toBeNull();
        const group = allBands([a], DEFAULT_BAND_FILTERS, TODAY).bands[0]!.groups[0]!;
        expect(groupHasRows(group, "")).toBe(true);
        expect(groupHasRows({ ...group, sprint: sprint("zz", "2026-12-21", "2027-01-03") }, "")).toBe(false);
    });

    it("keeps matching issues under their origin and drops origins with no match (337:G15, 337:G16)", () => {
        const a = origin("a", [sprint("a1", "2026-12-21", "2027-01-03")], [issue(11, "a1", "alpha work")]);
        const b = origin("b", [sprint("b1", "2026-12-21", "2027-01-03")], [issue(22, "b1", "beta work")]);
        const all = allBands([a, b], DEFAULT_BAND_FILTERS, TODAY);
        expect(filterBands(all, "alpha").bands[0]!.groups.map((g) => g.origin.name)).toEqual(["a"]);
        expect(filterBands(all, "22").bands[0]!.groups.map((g) => g.origin.name)).toEqual(["b"]);
        expect(filterBands(all, "nothing like it").bands).toEqual([]);
        expect(filterBands(all, "  ")).toBe(all);
    });

    it("never invents a group: a filtered view is a subset of the unfiltered one (337:G16)", () => {
        const words = ["alpha", "beta", "gamma"];
        for (let seed = 1; seed <= 100; seed++) {
            const next = random(seed);
            const origins = Array.from({ length: 3 }, (_, o) =>
                origin(`o${o}`, [sprint(`s${o}`, "2026-12-21", "2027-01-03")], Array.from({ length: 3 }, (_, i) => issue(o * 10 + i + 1, `s${o}`, words[Math.floor(next() * 3)]!))),
            );
            const all = allBands(origins, DEFAULT_BAND_FILTERS, TODAY);
            const word = words[Math.floor(next() * 3)]!;
            const kept = filterBands(all, word).bands.flatMap((b) => b.groups);
            const every = new Set(all.bands.flatMap((b) => b.groups).map((g) => g.origin.key));
            for (const g of kept) {
                expect(every.has(g.origin.key)).toBe(true);
                expect(g.origin.issues.some((i) => i.title.includes(word))).toBe(true);
            }
        }
    });
});

describe("the All Projects backlog groups", () => {
    const a = (): Origin => origin("a", [sprint("a1", "2026-12-21", "2027-01-03")], [issue(1, "a1", "planned"), issue(2, undefined, "alpha loose")]);
    const b = (): Origin => origin("b", [sprint("b1", "2026-12-21", "2027-01-03")], [issue(3, undefined, "beta loose"), issue(4, undefined, "beta other")]);
    const c = (): Origin => origin("c", [sprint("c1", "2026-12-21", "2027-01-03")], [issue(5, "c1", "all planned")]);

    it("has one group per origin that has open issues with no sprint, in origin-name order (337:G15)", () => {
        expect(backlogGroups([b(), c(), a()], "").map((o) => o.name)).toEqual(["a", "b"]);
    });

    it("keeps matching issues under their origin and hides origins with no match (337:G16)", () => {
        expect(backlogGroups([a(), b()], "alpha").map((o) => o.name)).toEqual(["a"]);
        expect(backlogGroups([a(), b()], "beta").map((o) => o.name)).toEqual(["b"]);
        expect(backlogGroups([a(), b()], "3").map((o) => o.name)).toEqual(["b"]);
        expect(backlogGroups([a(), b()], "zzz")).toEqual([]);
    });

    it("never shows a planned issue in the backlog, for any mix (property, 337:G15)", () => {
        for (let seed = 1; seed <= 100; seed++) {
            const next = random(seed);
            const origins = Array.from({ length: 1 + Math.floor(next() * 4) }, (_, r) => {
                const list = Array.from({ length: Math.floor(next() * 5) }, (_, i) => issue(r * 10 + i + 1, next() < 0.5 ? "x1" : undefined));
                return { origin: origin(`o${r}`, [sprint("x1", "2026-12-21", "2027-01-03")], list), list };
            });
            const shown = backlogGroups(origins.map((o) => o.origin), "").map((o) => o.name);
            const expected = origins.filter((o) => o.list.some((i) => !i.iterations)).map((o) => o.origin.name).sort();
            expect(shown).toEqual(expected);
        }
    });
});
