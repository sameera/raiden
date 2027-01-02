// @vitest-environment jsdom
// Epic #265, story #282: the @ menu in the objective field and the owner an objective is saved with.
// Test names carry the record's guarantees as 265:G<n>.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import type { OwnerRecord } from "./ownermenu.ts";
import { peopleKey, type PeopleCopy, type PeopleEntry } from "./peoplecopy.ts";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";
import { fakeGitHub, type FakeGitHub, type FakeOptions } from "./testing/fakegraph.ts";
import { OBJECTIVE_PATH, LIMIT_PATH, normalizeObjective, offersAddRow, shownRows } from "./objectives.ts";
import { GOAL_PATH, normalizeGoal } from "./goals.ts";
import { CardQueue } from "./cardqueue.ts";
import { SprintObjectives, LIMIT_NOTE } from "./objectivecard.tsx";
import { editsOpen } from "./editgate.ts";
import { syncGrooming, type Objective } from "./groomingsync.ts";
import { applyEdits, type SyncOk } from "./groomingcache.ts";
import { readSaved, writeSaved, type SavedCopyStore } from "./savedcopy.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const sprint = (id: string, start: string, end: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start, end, origin: "github" });
const SPRINTS = [sprint("a", "2026-10-05", "2026-10-18"), sprint("b", "2026-10-19", "2026-11-01")];
const obj = (id: string, text: string): Objective => ({ id, text });

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let repos: RepoStore;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    const stored: Record<string, unknown> = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
});

let people: Map<string, unknown>;
async function open(gateway: FakeGitHub, login = "ada", page?: string): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    repos = createRepoStore(WIDGETS);
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: repos,
            people: peopleStore(),
        });
    });
    await settle();
    if (page) {
        await act(async () => void ($$<HTMLElement>("button, a").find((b) => b.textContent?.trim() === page) as HTMLElement).click());
        await settle();
    }
}

function live(o: Partial<FakeOptions> & { objectives?: Record<string, Objective[]>; limit?: number; mayEdit?: boolean; goals?: Record<string, string> } = {}): FakeGitHub {
    const { objectives, limit, mayEdit, goals, ...rest } = o;
    return fakeGitHub({
        issues: [{ n: 1, title: "One" }],
        sync: { sprints: SPRINTS, objectives, objectiveLimit: limit, goals, mayEdit: mayEdit ?? true },
        ...rest,
    });
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const card = (id: string): HTMLElement => $<HTMLElement>(`.rd-band[data-sprint="${id}"] .rd-band__card`)!;
const rowFields = (id: string): HTMLInputElement[] => Array.from(card(id).querySelectorAll<HTMLInputElement>(".rd-band__objective-field"));
const writes = (g: FakeGitHub): GitHubRequest[] => g.backend.filter((r) => r.path === OBJECTIVE_PATH);

async function type(field: HTMLInputElement, text: string): Promise<void> {
    await act(async () => {
        field.focus();
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function leave(field: HTMLInputElement): Promise<void> {
    await act(async () => field.blur());
    await settle();
}
async function enter(field: HTMLInputElement): Promise<void> {
    await act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    await settle();
}
const addRow = (id: string): HTMLInputElement | undefined => rowFields(id).find((f) => f.placeholder === "Add objective");

function deferred(): { objective: FakeOptions["objective"]; answer(r: GitHubResult | undefined): Promise<void>; pending(): number } {
    const waiting: ((r: GitHubResult | undefined) => void)[] = [];
    return {
        objective: () => new Promise<GitHubResult | undefined>((resolve) => waiting.push(resolve)),
        async answer(r) {
            waiting.shift()!(r);
            await settle();
        },
        pending: () => waiting.length,
    };
}


const ADA: PeopleEntry = { kind: "person", id: 11, handle: "ada", name: "Ada Lovelace" };
const BOB: PeopleEntry = { kind: "person", id: 12, handle: "bob", name: "Bob Barker" };
const CORE: PeopleEntry = { kind: "team", id: 22, handle: "acme/core", name: "Core team" };

function peopleStore(): SavedCopyStore {
    return {
        build: "release-1",
        get: async (k: string) => (people.has(k) ? structuredClone(people.get(k)) : undefined),
        put: async (k: string, v: unknown) => void people.set(k, structuredClone(v)),
        delete: async (k: string) => void people.delete(k),
        keys: async () => [...people.keys()],
        clear: async () => people.clear(),
    };
}
// A fresh copy of the repository's people and teams in the browser, so the menu needs no read.
function seedPeople(entries: PeopleEntry[] = [ADA, BOB, CORE], over: Partial<PeopleCopy> = {}): void {
    const key = peopleKey("ada", WIDGETS);
    people.set(key, { v: 1, login: "ada", repo: key, readAt: Date.now() - 3 * 24 * 60 * 60 * 1000 + 60_000, usedAt: Date.now(), teamsMissing: false, entries, ...over });
}
beforeEach(() => {
    people = new Map();
    seedPeople();
});

const menu = (): HTMLElement | null => $<HTMLElement>(".rd-mention__menu");
const options = (): string[] => $$(".rd-mention__option .rd-mention__handle").map((e) => e.textContent ?? "");
async function key(field: HTMLInputElement, k: string): Promise<void> {
    await act(async () => void field.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })));
    await settle();
}
async function typeAt(field: HTMLInputElement, text: string): Promise<void> {
    await act(async () => {
        field.focus();
        field.value = text;
        field.setSelectionRange(text.length, text.length);
        field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settle();
}
const bodyOf = (g: FakeGitHub, i = 0): Record<string, unknown> => writes(g)[i]!.body as Record<string, unknown>;
const GITHUB_OWNER_ADA: OwnerRecord = { kind: "person", id: 11, handle: "ada" };

describe("the @ menu opens at the start of a word and lists teams first (265:G15, 265:G20)", () => {
    it("opens for an @ at the start of a word, lists teams before people and ends with the copy's age (265:G15, 265:G20)", async () => {
        await open(live());
        const add = addRow("a")!;
        await typeAt(add, "Ship it @");
        expect(menu()).not.toBeNull();
        expect(options()).toEqual(["@acme/core", "@ada", "@bob"]);
        expect($(".rd-mention__footer")!.textContent).toBe("Saved 2 days ago");
        expect(add.getAttribute("role")).toBe("combobox");
        expect(add.getAttribute("aria-expanded")).toBe("true");
        await typeAt(add, "Ship it @bo");
        expect(options()).toEqual(["@bob"]);
        await typeAt(add, "Ship it @barker");
        expect(options()).toEqual(["@bob"]);
        await typeAt(add, "Ship it @zzz");
        expect($(".rd-mention__status")!.textContent).toBe("No match");
    });

    it("opens the menu under the cursor: at the @'s place in the field, not at its left edge (265:G15)", async () => {
        // jsdom lays nothing out, so the widths a browser would measure are given here.
        const widths = (el: HTMLElement): number =>
            el.classList.contains("rd-mention__mirror") ? 7 * (el.textContent ?? "").length : el.classList.contains("rd-mention__menu") ? 200 : 0;
        const offset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth")!;
        const client = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")!;
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get(this: HTMLElement) { return widths(this); } });
        Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get(this: Element) { return this.classList.contains("rd-mention") ? 400 : 0; } });
        try {
            await open(live());
            const add = addRow("a")!;
            await typeAt(add, "Ship it @");
            expect(menu()!.style.getPropertyValue("--rd-mention-x")).toBe("56px");
            // Near the field's right edge the menu moves left just enough to stay inside the field.
            await typeAt(add, `${"x".repeat(40)} @`);
            expect(menu()!.style.getPropertyValue("--rd-mention-x")).toBe("200px");
            // The mirror that measures the text is hidden from assistive technology.
            expect($(".rd-mention__mirror")!.getAttribute("aria-hidden")).toBe("true");
        } finally {
            Object.defineProperty(HTMLElement.prototype, "offsetWidth", offset);
            Object.defineProperty(Element.prototype, "clientWidth", client);
        }
    });

    it("opens no menu for an @ inside a word, as in an email address (265:G15)", async () => {
        await open(live());
        const add = addRow("a")!;
        await typeAt(add, "Mail me@");
        expect(menu()).toBeNull();
        await typeAt(add, "Mail me@acme.io");
        expect(menu()).toBeNull();
    });

    it("says that teams are not available yet in the last line when the copy lacks them (265:G20)", async () => {
        seedPeople([ADA], { teamsMissing: true });
        await open(live());
        await typeAt(addRow("a")!, "@");
        expect($(".rd-mention__footer")!.textContent).toBe("Saved 2 days ago. Teams are not available yet.");
    });

    it("shows a handle as plain text, never as markup (265:G5)", async () => {
        seedPeople([{ kind: "person", id: 5, handle: "<b>x</b>", name: "<i>n</i>" }]);
        await open(live());
        await typeAt(addRow("a")!, "@");
        expect(menu()!.querySelector("b, i")).toBeNull();
        expect(options()).toEqual(["@<b>x</b>"]);
        const gateway = live({ objectives: { a: [{ id: "1", text: "Ship", owner: { kind: "person", id: 5, handle: "<b>x</b>" } }] } });
        await open(gateway);
        expect(rowFields("a")[0]!.value).toBe("@<b>x</b> Ship");
        expect(card("a").querySelector(".rd-band__objectives b")).toBeNull();
    });
});

describe("keys in the open menu (265:G16, 265:G20)", () => {
    it("moves with Up and Down, picks with Enter or Tab and keeps focus in the field (265:G20)", async () => {
        const gateway = await openLive();
        const add = addRow("a")!;
        await typeAt(add, "Ship @");
        expect($(".rd-mention__option--active")!.textContent).toContain("@acme/core");
        await key(add, "ArrowDown");
        expect($(".rd-mention__option--active")!.textContent).toContain("@ada");
        await key(add, "ArrowUp");
        await key(add, "ArrowUp");
        expect($(".rd-mention__option--active")!.textContent).toContain("@bob");
        await key(add, "Enter");
        expect(add.value).toBe("Ship @bob ");
        expect(menu()).toBeNull();
        expect(writes(gateway)).toHaveLength(0);
        expect(root.contains(document.activeElement) || document.activeElement === add).toBe(true);
        await typeAt(add, "Ship @bob and @ad");
        await key(add, "Tab");
        expect(add.value).toBe("Ship and @ada ");
    });

    it("closes the menu on Esc and leaves the text exactly as typed (265:G16)", async () => {
        const gateway = live();
        await open(gateway);
        const add = addRow("a")!;
        await typeAt(add, "Ship @ad");
        await key(add, "Escape");
        expect(menu()).toBeNull();
        expect(add.value).toBe("Ship @ad");
        expect(writes(gateway)).toHaveLength(0);
    });
});

const openLive = async (o: Parameters<typeof live>[0] = {}): Promise<FakeGitHub> => {
    const g = live(o);
    await open(g);
    return g;
};

describe("an owner is saved with its objective as one change (265:G11, 265:G18, 265:G1, 265:G8, 265:G13)", () => {
    it("saves a new objective typed with a picked owner as one add that holds the text without the @owner (265:G11, 265:G18, 265:G1)", async () => {
        const gateway = await openLive({ objectives: { a: [obj("1", "First")] } });
        const add = addRow("a")!;
        await typeAt(add, "Ship the export @co");
        await key(add, "Enter");
        await key(add, "Enter");
        expect(writes(gateway)).toHaveLength(1);
        const body = bodyOf(gateway);
        expect(body).toMatchObject({ change: "add", text: "Ship the export", objectiveOwner: { kind: "team", id: 22, handle: "acme/core" } });
        // Only the kind, GitHub's number and the handle go out: no full name.
        expect(Object.keys(body.objectiveOwner as object).sort()).toEqual(["handle", "id", "kind"]);
        expect(gateway.objectives.a!.map((o) => o.text)).toEqual(["First", "Ship the export"]);
        expect(rowFields("a").map((f) => f.value)).toEqual(["First", "@acme/core Ship the export", ""]);
    });

    it("sends the owner through the card's one queue, after the changes made before it, and nothing to GitHub (265:G8, 265:G13)", async () => {
        const pending = deferred();
        const gateway = await openLive({ objectives: { a: [obj("1", "One"), obj("2", "Two")] }, objective: pending.objective });
        const [one, two] = rowFields("a") as [HTMLInputElement, HTMLInputElement];
        await typeAt(one, "One more");
        await leave(one);
        await typeAt(two, "@ada Two");
        await leave(two);
        expect(writes(gateway)).toHaveLength(1);
        expect(pending.pending()).toBe(1);
        await pending.answer(undefined);
        expect(writes(gateway)).toHaveLength(2);
        await pending.answer(undefined);
        expect(writes(gateway).map((w) => (w.body as { id: string }).id)).toEqual(["1", "2"]);
        expect(bodyOf(gateway, 1)).toMatchObject({ change: "edit", id: "2", objectiveOwner: GITHUB_OWNER_ADA });
        expect(gateway.requests.filter((r) => (r as { to?: string }).to === "github" && JSON.stringify(r.body ?? "").includes("mutation"))).toHaveLength(0);
        expect(gateway.backend.every((r) => ["/grooming/objective", "/grooming/sync"].includes(r.path))).toBe(true);
    });

    it("keeps the order of the card's changes when an @name row is left before the people list was read (265:G8, 265:G18)", async () => {
        // No copy in the browser: the @name is matched only once GitHub answers the people read.
        people.clear();
        let release: () => void = () => undefined;
        const held: Promise<void> = new Promise<void>((r) => (release = r));
        const collaborators = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ databaseId: 11, login: "ada", name: "Ada Lovelace" }] };
        const gateway = await openLive({
            objectives: { a: [obj("1", "One"), obj("2", "Two")] },
            override: async (_i: number, r: GitHubRequest) => {
                if (!String((r.body as { query?: string } | undefined)?.query ?? "").startsWith("query People")) {
                    return undefined;
                }
                await held;
                return { ok: true, status: 200, body: { data: { repository: { owner: { __typename: "User" }, collaborators } } } } as GitHubResult;
            },
        });
        const [one, two] = rowFields("a") as [HTMLInputElement, HTMLInputElement];
        await typeAt(one, "@ada One");
        await leave(one);
        await typeAt(two, "Two more");
        await leave(two);
        // The later edit waits behind the first, which waits for the people list.
        expect(writes(gateway)).toHaveLength(0);
        await act(async () => release());
        await settle();
        expect(writes(gateway).map((w) => (w.body as { id: string }).id)).toEqual(["1", "2"]);
        expect(bodyOf(gateway, 0)).toMatchObject({ change: "edit", id: "1", objectiveOwner: GITHUB_OWNER_ADA });
        expect("text" in bodyOf(gateway, 0)).toBe(false);
        expect(bodyOf(gateway, 1)).toMatchObject({ change: "edit", id: "2", text: "Two more" });
        expect(gateway.objectives.a).toEqual([{ id: "1", text: "One", owner: GITHUB_OWNER_ADA }, obj("2", "Two more")]);
    });

    it("saves an exact @name typed without a pick as the owner and takes it out of the text (265:G18)", async () => {
        const gateway = await openLive();
        const add = addRow("a")!;
        await typeAt(add, "Ship @Bob");
        await leave(add);
        expect(bodyOf(gateway)).toMatchObject({ change: "add", text: "Ship", objectiveOwner: { kind: "person", id: 12, handle: "bob" } });
    });

    it("keeps an @name that matches no person or team in the text and saves no owner (265:G17)", async () => {
        const gateway = await openLive();
        const add = addRow("a")!;
        await typeAt(add, "Ship @nobody now");
        await enter(add);
        const body = bodyOf(gateway);
        expect(body).toMatchObject({ change: "add", text: "Ship @nobody now" });
        expect("objectiveOwner" in body).toBe(false);
        expect(gateway.objectives.a![0]!.owner).toBeUndefined();
    });

    it("does not save text that is empty without the owner and asks for the text (265:G11)", async () => {
        const gateway = await openLive();
        const add = addRow("a")!;
        await typeAt(add, "@ada");
        await leave(add);
        expect(writes(gateway)).toHaveLength(0);
        expect($("[data-objectives-needs-text]")!.textContent).toBe("Type the objective's text.");
        expect(addRow("a")!.value).toBe("@ada");
    });
});

describe("an edit names only what changed (265:G9, 265:G10, 265:G21)", () => {
    const owned = { a: [{ id: "1", text: "Ship", owner: GITHUB_OWNER_ADA }, obj("2", "Two")] };

    it("shows an owned row as @handle and the text, and sends a text-only edit with no owner (265:G10, 265:G9)", async () => {
        const gateway = await openLive({ objectives: owned });
        const row = rowFields("a")[0]!;
        expect(row.value).toBe("@ada Ship");
        await typeAt(row, "@ada Ship it");
        await leave(row);
        const body = bodyOf(gateway);
        expect(body).toMatchObject({ change: "edit", id: "1", text: "Ship it" });
        expect("objectiveOwner" in body).toBe(false);
        expect(gateway.objectives.a![0]).toEqual({ id: "1", text: "Ship it", owner: GITHUB_OWNER_ADA });
    });

    it("sends an owner-only edit with no text when a second pick replaces the first owner (265:G10, 265:G21)", async () => {
        const gateway = await openLive({ objectives: owned });
        const row = rowFields("a")[0]!;
        await typeAt(row, "@ada Ship @b");
        await key(row, "Enter");
        expect(row.value).toBe("Ship @bob ");
        await leave(row);
        const body = bodyOf(gateway);
        expect(body).toMatchObject({ change: "edit", id: "1", objectiveOwner: { kind: "person", id: 12, handle: "bob" } });
        expect("text" in body).toBe(false);
        expect(gateway.objectives.a![0]).toMatchObject({ text: "Ship", owner: { handle: "bob" } });
    });

    it("clears the owner when the token is removed and the row is saved (265:G21)", async () => {
        const gateway = await openLive({ objectives: owned });
        const row = rowFields("a")[0]!;
        await typeAt(row, "Ship");
        await leave(row);
        const body = bodyOf(gateway);
        expect(body).toMatchObject({ change: "edit", id: "1", objectiveOwner: null });
        expect("text" in body).toBe(false);
        expect(gateway.objectives.a![0]).toEqual({ id: "1", text: "Ship" });
    });

    it("sends nothing for a row whose text and owner are unchanged (265:G9)", async () => {
        const gateway = await openLive({ objectives: owned });
        const row = rowFields("a")[0]!;
        await typeAt(row, "@ada Ship");
        await leave(row);
        expect(writes(gateway)).toHaveLength(0);
    });

    it("still shows the handle saved at assignment when the owner is not in the copy (265:G2)", async () => {
        seedPeople([BOB]);
        await openLive({ objectives: { a: [{ id: "1", text: "Ship", owner: { kind: "team", id: 77, handle: "acme/gone" } }] } });
        expect(rowFields("a")[0]!.value).toBe("@acme/gone Ship");
    });
});

describe("a backend that drops the owner (265:G14)", () => {
    it("shows Not saved and keeps the typed text when the answer lacks the owner it was sent (265:G14)", async () => {
        const gateway = await openLive({
            objective: (r) => ({ ok: true, status: 200, body: { sprint: "a", objectives: [{ id: (r.body as { id: string }).id, text: (r.body as { text: string }).text }] } }),
        });
        const add = addRow("a")!;
        await typeAt(add, "Ship @ada");
        await leave(add);
        expect(card("a").textContent).toContain("Not saved.");
        expect(card("a").textContent).toContain("Update the backend before the web view");
        expect(rowFields("a").map((f) => f.value)).toContain("@ada Ship");
        expect(writes(gateway)).toHaveLength(1);
    });
});

describe("only a goal editor gets the menu, and not while Grooming shows last-seen data (265:G19)", () => {
    it("shows a reader plain text with no field and no menu (265:G19)", async () => {
        await openLive({ mayEdit: false, objectives: { a: [{ id: "1", text: "Ship", owner: GITHUB_OWNER_ADA }] } });
        expect(card("a").querySelectorAll("input")).toHaveLength(0);
        expect(menu()).toBeNull();
    });

    it("gives no field while the page shows last-seen data (265:G19)", async () => {
        const host = document.createElement("div");
        const props = { gateway: live(), repo: WIDGETS, sprint: "a", sprintName: "Sprint a", saved: [obj("1", "One")], limit: 3, queue: new CardQueue(), login: "ada" };
        render(<SprintObjectives {...props} mayEdit={editsOpen(true, { status: "running" })} />, host);
        expect(host.querySelectorAll("input, .rd-mention")).toHaveLength(0);
        render(null, host);
    });
});
