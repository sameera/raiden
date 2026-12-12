// Epic #265, story #282: the pure logic of the @ menu and of the owner a saved field names.
// Test names carry the record's guarantees as 265:G<n>. Property tests use a small seeded generator
// (the repository has no property-testing library).
import { describe, expect, it } from "vitest";
import type { PeopleEntry } from "./peoplecopy.ts";
import { atNames, insertPick, menuEntries, menuFooter, menuLeft, readOwner, resolveField, triggerAt, withToken, type OwnerRecord } from "./ownermenu.ts";
import { shownHandle } from "./ownerdisplay.tsx";
import type { PeopleCopy } from "./peoplecopy.ts";
import { keptOwner } from "./objectives.ts";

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
const RUNS: number = 400;
const WORDS: string[] = ["fix", "login", "a", "ship", "the", "x@y.io", "@", "me@", "@ada", "@Ada", "@acme/core", "@nobody", "-", "é"];
function randomText(r: () => number): string {
    const n: number = Math.floor(r() * 6);
    return Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]).join(r() < 0.8 ? " " : "  ");
}

const ADA: PeopleEntry = { kind: "person", id: 11, handle: "ada", name: "Ada Lovelace" };
const BOB: PeopleEntry = { kind: "person", id: 12, handle: "bob", name: "Bob Barker" };
const CORE: PeopleEntry = { kind: "team", id: 22, handle: "acme/core", name: "Core team" };
const LIST: PeopleEntry[] = [ADA, BOB, CORE];

describe("@ at the start of a word opens the menu (265:G15)", () => {
    it("opens at the start of the text and after a space, and not inside a word or an email address", () => {
        expect(triggerAt("@", 1)).toEqual({ start: 0, end: 1, query: "" });
        expect(triggerAt("Fix @ad", 7)).toEqual({ start: 4, end: 7, query: "ad" });
        expect(triggerAt("write to me@acme.io", 19)).toBeNull();
        expect(triggerAt("me@", 3)).toBeNull();
        expect(triggerAt("Fix @ada now", 12)).toBeNull();
    });

    it("never opens for an @ with a non-space character before it, and always opens for one after a space or the start (property)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const head: string = randomText(r).replace(/@/g, "");
            const query: string = ["", "a", "ad", "acme/c"][Math.floor(r() * 4)]!;
            const glued: string = `${head}x@${query}`;
            expect(triggerAt(glued, glued.length)).toBeNull();
            const spaced: string = `${head} @${query}`;
            expect(triggerAt(spaced, spaced.length)).toEqual({ start: spaced.length - query.length - 1, end: spaced.length, query });
        }
    });
});

describe("the menu opens under the cursor, inside the field (story #282, D11, 265:G15)", () => {
    it("starts at the @'s position, and moves left only as far as the field's right edge needs (265:G15)", () => {
        expect(menuLeft(120, 400, 200)).toBe(120);
        expect(menuLeft(300, 400, 200)).toBe(200);
        expect(menuLeft(-15, 400, 200)).toBe(0);
        expect(menuLeft(50, 150, 200)).toBe(0);
    });

    it("never leaves the field, and sits at the cursor whenever the menu fits there, for any widths (property) (265:G15)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const field: number = Math.floor(r() * 800);
            const width: number = Math.floor(r() * 400);
            const caret: number = Math.floor(r() * 1000) - 100;
            const left: number = menuLeft(caret, field, width);
            expect(left).toBeGreaterThanOrEqual(0);
            if (width <= field) {
                expect(left + width).toBeLessThanOrEqual(field);
            }
            if (caret >= 0 && caret + width <= field) {
                expect(left).toBe(caret);
            }
        }
    });
});

describe("the menu lists teams first and narrows by handle, team name or full name (265:G20)", () => {
    it("puts teams before people and narrows as letters are typed", () => {
        expect(menuEntries(LIST, "").map((e) => e.handle)).toEqual(["acme/core", "ada", "bob"]);
        expect(menuEntries(LIST, "AD").map((e) => e.handle)).toEqual(["ada"]);
        expect(menuEntries(LIST, "core").map((e) => e.handle)).toEqual(["acme/core"]);
        expect(menuEntries(LIST, "barker").map((e) => e.handle)).toEqual(["bob"]);
        expect(menuEntries(LIST, "zzz")).toEqual([]);
    });

    it("never lists a person before a team, and keeps only matches, for any query (property)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const many: PeopleEntry[] = Array.from({ length: Math.floor(r() * 12) }, (_, i) => ({
                kind: r() < 0.4 ? "team" : "person",
                id: i + 1,
                handle: `${["ab", "cd", "ef"][Math.floor(r() * 3)]}${i}`,
                name: ["Ann", "Bo", ""][Math.floor(r() * 3)]!,
            }));
            const q: string = ["", "a", "c", "e1", "bo"][Math.floor(r() * 5)]!;
            const out: PeopleEntry[] = menuEntries(many, q);
            const firstPerson: number = out.findIndex((e) => e.kind === "person");
            expect(firstPerson === -1 || out.slice(firstPerson).every((e) => e.kind === "person")).toBe(true);
            expect(out.every((e) => e.handle.includes(q.toLowerCase()) || e.name.toLowerCase().includes(q.toLowerCase()))).toBe(true);
        }
    });

    it("states in its last line how old the copy is, and that teams are missing when they are (265:G20)", () => {
        const day = 24 * 60 * 60 * 1000;
        expect(menuFooter(1000, 1000 + 2 * 60 * 60 * 1000, false)).toBe("Saved today");
        expect(menuFooter(0, 3 * day + 5, false)).toBe("Saved 3 days ago");
        expect(menuFooter(0, day, true)).toBe("Saved 1 day ago. Teams are not available yet.");
    });
});

describe("the owner a saved field names, and the text that stays (265:G17, 265:G18, 265:G21)", () => {
    it("takes the picked entry as the owner and removes its @handle from the text (265:G18)", () => {
        expect(resolveField("@ada Fix login", ADA, undefined, LIST)).toEqual({ text: "Fix login", owner: { kind: "person", id: 11, handle: "ada" } });
        expect(resolveField("Fix @acme/core login", CORE, undefined, LIST)).toEqual({ text: "Fix login", owner: { kind: "team", id: 22, handle: "acme/core" } });
    });

    it("takes an exact match, ignoring case, as the owner without a pick, and removes it from the text (265:G17, 265:G18)", () => {
        expect(resolveField("Fix login @Ada", null, undefined, LIST)).toEqual({ text: "Fix login", owner: { kind: "person", id: 11, handle: "ada" } });
    });

    it("leaves an @name that matches nothing in the text and gives the objective no owner (265:G17)", () => {
        expect(resolveField("Fix @nobody login", null, undefined, LIST)).toEqual({ text: "Fix @nobody login", owner: null });
        expect(resolveField("Fix @ad login", null, undefined, LIST)).toEqual({ text: "Fix @ad login", owner: null });
        expect(resolveField("mail me@ada.io", null, undefined, LIST)).toEqual({ text: "mail me@ada.io", owner: null });
    });

    it("leaves an @name that matches two entries in the text (265:G17)", () => {
        const twin: PeopleEntry = { kind: "team", id: 99, handle: "ADA", name: "" };
        expect(resolveField("Fix @ada", null, undefined, [ADA, twin])).toEqual({ text: "Fix @ada", owner: null });
    });

    it("keeps the row's current owner while its token stays, and clears the owner when the token is removed (265:G21)", () => {
        const current = { kind: "person" as const, id: 11, handle: "ada" };
        expect(resolveField(withToken("Fix login", current), null, current, LIST)).toEqual({ text: "Fix login", owner: current });
        expect(resolveField("Fix login", null, current, LIST)).toEqual({ text: "Fix login", owner: null });
    });

    it("never leaves the owner's token in the text, and an unmatched @name is never lost (property) (265:G17, 265:G18)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const value: string = randomText(r);
            const got = resolveField(value, null, undefined, LIST);
            if (got.owner !== null) {
                expect(atNames(got.text).some((n) => n.name.toLowerCase() === got.owner!.handle.toLowerCase())).toBe(false);
            } else {
                expect(got.text).toBe(value.replace(/\s+/g, " ").trim());
            }
            expect(got.text).not.toMatch(/\s{2,}|^\s|\s$/);
        }
    });
});

describe("a second pick replaces the first (265:G21)", () => {
    it("puts one token in the field in place of the typed @query", () => {
        const first = insertPick("Fix @a", { start: 4, end: 6, query: "a" }, ADA);
        expect(first.value).toBe("Fix @ada ");
        const second = insertPick(`${first.value}and @b`, { start: 13, end: 15, query: "b" }, BOB, "ada");
        expect(second.value).toBe("Fix and @bob ");
        expect(atNames(second.value).map((n) => n.name)).toEqual(["bob"]);
    });

    it("keeps at most one of the two tokens after any pick over a field that held one (property)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const head: string = randomText(r).replace(/@/g, "");
            const value: string = `@ada ${head} @b`;
            const got = insertPick(value, { start: value.length - 2, end: value.length, query: "b" }, BOB, "ada");
            expect(atNames(got.value).filter((n) => ["ada", "bob"].includes(n.name))).toHaveLength(1);
            expect(got.value.slice(0, got.caret)).toMatch(/@bob $/);
        }
    });
});

describe("a newer page detects a backend that dropped the owner (265:G14)", () => {
    const sent = { kind: "person" as const, id: 11, handle: "ada" };
    it("flags a saved list whose row lacks the owner the page sent, and accepts one that carries it", () => {
        const change = { change: "edit" as const, id: "o1", text: "x", owner: sent };
        expect(keptOwner(change, [{ id: "o1", text: "x" }])).toBe(false);
        expect(keptOwner(change, [{ id: "o1", text: "x", owner: sent }])).toBe(true);
        expect(keptOwner(change, [{ id: "o1", text: "x", owner: { ...sent, id: 12 } }])).toBe(false);
        expect(keptOwner({ change: "edit", id: "o1", text: "x" }, [{ id: "o1", text: "x" }])).toBe(true);
        expect(keptOwner({ change: "edit", id: "o1", owner: null }, [{ id: "o1", text: "x" }])).toBe(true);
    });

    it("flags a save exactly when it sent an owner and the answer's row holds a different one or none (property) (265:G14)", () => {
        const owners: Array<OwnerRecord | undefined> = [undefined, sent, { ...sent, id: 12 }, { ...sent, kind: "team" }, { ...sent, handle: "ada2" }];
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const pickOwner = (): OwnerRecord | undefined => owners[Math.floor(r() * owners.length)];
            const owner: OwnerRecord | null | undefined = r() < 0.15 ? null : pickOwner();
            const kindOf: "add" | "edit" = r() < 0.5 ? "add" : "edit";
            const change = { change: kindOf, id: "o1", text: "x", ...(owner !== undefined ? { owner } : {}) } as Parameters<typeof keptOwner>[0];
            const rowOwner: OwnerRecord | undefined = pickOwner();
            const items = r() < 0.15 ? [] : [{ id: "o1", text: "x", ...(rowOwner ? { owner: rowOwner } : {}) }];
            const lost: boolean = owner !== undefined && owner !== null && items.length === 1 && JSON.stringify(rowOwner) !== JSON.stringify(owner);
            expect(keptOwner(change, items)).toBe(!lost);
        }
    });
});

describe("an owner record holds only its kind, GitHub number and handle (265:G1)", () => {
    it("reads any answer to a well-formed record of exactly three fields, or to no owner (property) (265:G1)", () => {
        const values: unknown[] = ["person", "team", "org", "", 0, -3, 2.5, 7, 11, "ada", "acme/core", null, undefined, {}, "Ada Lovelace", "a@b.io"];
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const pick = (): unknown => values[Math.floor(r() * values.length)];
            const raw: Record<string, unknown> = { kind: pick(), id: pick(), handle: pick() };
            if (r() < 0.5) raw.name = pick();
            if (r() < 0.3) raw.email = pick();
            if (r() < 0.3) raw.avatarUrl = pick();
            const got: OwnerRecord | undefined = readOwner(raw);
            const wellFormed: boolean =
                (raw.kind === "person" || raw.kind === "team") && typeof raw.id === "number" && Number.isInteger(raw.id) && raw.id > 0 && typeof raw.handle === "string" && raw.handle !== "";
            if (!wellFormed) {
                expect(got).toBeUndefined();
                continue;
            }
            expect(got).toEqual({ kind: raw.kind, id: raw.id, handle: raw.handle });
            expect(Object.keys(got!).sort()).toEqual(["handle", "id", "kind"]);
        }
    });
});

describe("the shown handle is the copy's newer one for the same number, else the saved one (265:G2, 265:G3)", () => {
    it("shows the copy's handle exactly when the copy holds the owner's kind and number, for any copy (property) (265:G2, 265:G3)", () => {
        for (let seed = 1; seed <= RUNS; seed++) {
            const r = rng(seed);
            const kind = (): "person" | "team" => (r() < 0.5 ? "person" : "team");
            const owner: OwnerRecord = { kind: kind(), id: 1 + Math.floor(r() * 5), handle: `saved${seed}` };
            const entries: PeopleEntry[] = Array.from({ length: Math.floor(r() * 6) }, (_, i) => ({ kind: kind(), id: 1 + Math.floor(r() * 5), handle: `now${seed}-${i}`, name: "" }));
            const copy: PeopleCopy | null = r() < 0.2 ? null : { v: 1, login: "ada", repo: "k", readAt: 0, usedAt: 0, teamsMissing: false, entries };
            const hit: PeopleEntry | undefined = copy?.entries.find((e) => e.kind === owner.kind && e.id === owner.id);
            expect(shownHandle(owner, copy)).toBe(hit ? hit.handle : "saved" + seed);
        }
    });
});
