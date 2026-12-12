// The logic of the @ menu in an objective field (epic #265, story #282, D11). Pure functions: where
// the menu opens, which entries it lists, and which owner a saved field names.
import type { PeopleEntry } from "./peoplecopy.ts";
import { PEOPLE_DAY } from "./peoplecopy.ts";

// What Raiden saves for an owner (D1): the kind, GitHub's number and the handle when assigned.
export interface OwnerRecord {
    kind: "person" | "team";
    id: number;
    handle: string;
}

export const ownerOfEntry = (e: PeopleEntry): OwnerRecord => ({ kind: e.kind, id: e.id, handle: e.handle });

export const sameOwner = (a: OwnerRecord | null | undefined, b: OwnerRecord | null | undefined): boolean =>
    a == null || b == null ? a == b : a.kind === b.kind && a.id === b.id && a.handle === b.handle;

// Reads an owner record from an answer. Anything not well formed is no owner.
export function readOwner(raw: unknown): OwnerRecord | undefined {
    const o = raw as { kind?: unknown; id?: unknown; handle?: unknown } | null;
    if (typeof o !== "object" || o === null || (o.kind !== "person" && o.kind !== "team") || typeof o.id !== "number" || !Number.isInteger(o.id) || o.id <= 0 || typeof o.handle !== "string" || o.handle === "") {
        return undefined;
    }
    return { kind: o.kind, id: o.id, handle: o.handle };
}

// An @name: an @ at the start of a word, then the characters of a handle (G15).
const AT_NAME: RegExp = /(^|\s)@([A-Za-z0-9][A-Za-z0-9_./-]*)/g;
const TRAILING: RegExp = /[./-]+$/;

export interface AtName {
    // The range of the whole "@name" in the text.
    start: number;
    end: number;
    name: string;
}

// Every @name at the start of a word. An @ inside a word, as in an email address, is none (G15).
export function atNames(text: string): AtName[] {
    const out: AtName[] = [];
    for (const m of text.matchAll(AT_NAME)) {
        const name: string = m[2]!.replace(TRAILING, "");
        const start: number = m.index! + m[1]!.length;
        out.push({ start, end: start + 1 + name.length, name });
    }
    return out;
}

export interface Trigger {
    // The range from the @ to the caret, and the letters typed after the @.
    start: number;
    end: number;
    query: string;
}

// The menu opens when the caret sits right after an @ that starts a word, with only handle
// characters between them (G15).
export function triggerAt(text: string, caret: number): Trigger | null {
    const before: string = text.slice(0, caret);
    const m: RegExpMatchArray | null = before.match(/(^|\s)@([A-Za-z0-9_./-]*)$/);
    if (m === null) {
        return null;
    }
    const start: number = caret - m[2]!.length - 1;
    return { start, end: caret, query: m[2]! };
}

// Where the menu starts, from the field's left edge: under the cursor at the @, moved left only as
// far as keeps a menu of the given width inside the field (D11).
export function menuLeft(caret: number, field: number, width: number): number {
    return Math.max(0, Math.min(caret, field - width));
}

// The entries a typed query keeps, teams first (G20). The query matches a login or handle, a team
// name or a full name, ignoring case.
export function menuEntries(entries: PeopleEntry[], query: string): PeopleEntry[] {
    const q: string = query.toLowerCase();
    const keep: PeopleEntry[] = entries.filter((e: PeopleEntry) => q === "" || e.handle.toLowerCase().includes(q) || e.name.toLowerCase().includes(q));
    const rank = (e: PeopleEntry): number => (e.kind === "team" ? 0 : 1);
    return keep
        .map((e: PeopleEntry, i: number) => ({ e, i }))
        .sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i)
        .map((x) => x.e);
}

// The menu's last line: how old the copy is, or that teams are not there yet (G20).
export function menuFooter(readAt: number, now: number, teamsMissing: boolean): string {
    const days: number = Math.floor(Math.max(0, now - readAt) / PEOPLE_DAY);
    const age: string = days === 0 ? "Saved today" : days === 1 ? "Saved 1 day ago" : `Saved ${days} days ago`;
    return teamsMissing ? `${age}. Teams are not available yet.` : age;
}

// The field's text as the lead sees it for a saved row: the owner token, then the text.
export const withToken = (text: string, owner: OwnerRecord | undefined): string => (owner ? `@${owner.handle} ${text}` : text);

export interface Resolved {
    // The text without the @owner, in one line with single spaces.
    text: string;
    // The owner the objective now has, or null when it has none (G21).
    owner: OwnerRecord | null;
}

const tidy = (s: string): string => s.replace(/\s+/g, " ").trim();

// What a field names when it is saved. The owner is the picked entry when its token is still there,
// else the row's current owner when its token is still there, else the first @name that matches
// exactly one handle in the list, ignoring case. That @owner leaves the text; any other @name stays
// (G17, G18, G21).
export function resolveField(value: string, picked: PeopleEntry | null, current: OwnerRecord | undefined, entries: PeopleEntry[]): Resolved {
    const names: AtName[] = atNames(value);
    const find = (handle: string): AtName | undefined => names.find((n: AtName) => n.name.toLowerCase() === handle.toLowerCase());
    let owner: OwnerRecord | null = null;
    let at: AtName | undefined;
    if (picked && (at = find(picked.handle))) {
        owner = ownerOfEntry(picked);
    } else if (current && (at = find(current.handle))) {
        owner = current;
    } else {
        for (const n of names) {
            const hits: PeopleEntry[] = entries.filter((e: PeopleEntry) => e.handle.toLowerCase() === n.name.toLowerCase());
            if (hits.length === 1) {
                owner = ownerOfEntry(hits[0]!);
                at = n;
                break;
            }
        }
    }
    // Every token of the owner's handle leaves the text, so it never holds the @owner (G18).
    let rest: string = value;
    if (owner !== null) {
        for (const n of [...names].reverse()) {
            if (n.name.toLowerCase() === owner.handle.toLowerCase()) {
                rest = rest.slice(0, n.start) + " " + rest.slice(n.end);
            }
        }
    }
    void at;
    return { text: tidy(rest), owner };
}

const MARK: string = "\uE000";

// Puts a picked entry into the field in place of the typed "@query". The owner token the field held
// before (`previous`, a handle) is removed, so the field holds one owner and a second pick replaces
// the first (G21).
export function insertPick(value: string, trigger: Trigger, entry: PeopleEntry, previous?: string): { value: string; caret: number } {
    let whole: string = value.slice(0, trigger.start) + MARK + value.slice(trigger.end);
    if (previous !== undefined) {
        const gone: AtName | undefined = atNames(whole).find((n: AtName) => n.name.toLowerCase() === previous.toLowerCase());
        if (gone) {
            const left: string = whole.slice(0, gone.start);
            let right: string = whole.slice(gone.end);
            if (/\s$/.test(left) && /^\s/.test(right)) {
                right = right.replace(/^\s+/, "");
            }
            whole = left + right;
        }
    }
    const at: number = whole.indexOf(MARK);
    const before: string = whole.slice(0, at).replace(/^\s+/, "");
    const after: string = whole.slice(at + 1).replace(/^\s+/, "");
    const token: string = `@${entry.handle}`;
    return { value: `${before}${token} ${after}`, caret: before.length + token.length + 1 };
}
