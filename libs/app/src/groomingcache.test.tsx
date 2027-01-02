// @vitest-environment jsdom
// The Grooming page remembers the last finished load of each person and repository in page memory.
// A later visit shows those bands at once and runs the full load behind them.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubRequest, GitHubResult } from "@raiden/shared";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { showAllBands } from "./testing/prefs.ts";
import { createRepoStore, type Repo } from "./repo.tsx";
import { createSignInController, type SignInController } from "./signin.ts";
import { fakeGitHub, idOf, type FakeGitHub, type FakeIssue } from "./testing/fakegraph.ts";
import { dragOnto } from "./testing/drag.ts";
import type { GitHubGateway } from "./gateway.ts";
import { MOVE_PATH } from "./moves.ts";
import { SYNC_PATH } from "./groomingsync.ts";
import { dropPerson, finishedFor } from "./groomingcache.ts";

const WIDGETS: Repo = { owner: "acme", name: "widgets", url: "https://github.com/acme/widgets" };
const GADGETS: Repo = { owner: "acme", name: "gadgets", url: "https://github.com/acme/gadgets" };
const sprint = (id: string) => ({ id, field: "F", iteration: id, name: `Sprint ${id}`, start: "2026-10-05", end: "2026-10-18", origin: "github" });
const raiden = { id: "raiden:1", field: "", iteration: "", name: "Mine", start: "2026-09-01", end: "2026-09-14", origin: "raiden" };
const SPRINTS = [sprint("a"), raiden];
const issues = (title: string): FakeIssue[] => [
    { n: 1, title, sprints: [["P", "F", "a"]] },
    { n: 3, title: "Loose" },
];
const id = (n: number): string => idOf("acme/widgets", n);

function backend(title: string, goals: Record<string, string> = {}): FakeGitHub {
    return fakeGitHub({
        issues: issues(title),
        sync: { source: { project: "P", field: "F" }, sprints: SPRINTS, milestones: [], goals, mayEdit: true },
    });
}

// A gateway in front of a fake. While held, each read is computed when it is asked but answered
// only on release, like a slow read that began before a later write. Writes pass at once.
function remote(first: FakeGitHub) {
    const state = { backing: first, hold: null as Promise<void> | null, release: (): void => undefined, failSync: false };
    const gateway: GitHubGateway = {
        async request(request: GitHubRequest): Promise<GitHubResult> {
            if (state.failSync && request.to === "backend" && request.path === SYNC_PATH) {
                return { ok: false, kind: "network" } as unknown as GitHubResult;
            }
            if (request.to === "backend" && request.path === MOVE_PATH) {
                return state.backing.request(request);
            }
            const answer: Promise<GitHubResult> = state.backing.request(request);
            if (state.hold !== null) {
                await state.hold;
            }
            return answer;
        },
    };
    return {
        gateway,
        use(next: FakeGitHub): void {
            state.backing = next;
        },
        hold(): void {
            state.hold = new Promise<void>((resolve) => (state.release = resolve));
        },
        release(): void {
            state.release();
            state.hold = null;
        },
        fail(on: boolean): void {
            state.failSync = on;
        },
    };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
let prefs: PreferenceStore;
let stored: Record<string, unknown>;
const flush = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 0))));
async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
        await flush();
    }
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    stored = showAllBands();
    prefs = { get: async (k: string) => stored[k], set: async (k: string, v: unknown) => void (stored[k] = v) };
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.restoreAllMocks();
    localStorage.clear();
});

async function visit(gateway: GitHubGateway, o: { login?: string; repo?: Repo; signIn?: SignInController } = {}): Promise<void> {
    unmount?.();
    root.innerHTML = "";
    const login: string = o.login ?? "ada";
    await act(async () => {
        unmount = await mountApp(root, {
            initialPage: "grooming",
            prefs,
            signIn: o.signIn ?? createSignInController({ status: async () => login, signIn: async () => ({ login }) }),
            gateway,
            repo: createRepoStore(o.repo ?? WIDGETS),
        });
    });
    await settle();
}

const $ = <T extends Element>(sel: string): T | null => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
const band = (key: string): HTMLElement => (key === "none" ? $<HTMLElement>(".rd-sheet")! : $<HTMLElement>(`.rd-band[data-sprint="${key}"]`)!);
const rowsIn = (key: string): string[] => Array.from(band(key).querySelectorAll<HTMLElement>(".rd-lb-row"), (r) => r.dataset.num!);
const row = (n: number): HTMLElement => $<HTMLElement>(`.rd-lb-row[data-num="${n}"]`)!;
const titles = (): string => $$(".rd-lb-row .rd-ref__title").map((e) => e.textContent).join("|");
const notes = (): string => $$(".rd-bands__tools [role=status]").map((e) => e.textContent).join(" ");
// The goal is a field for an editor with fresh data, and plain text while last-seen data shows (epic #253, D5).
const goalOfA = (): string =>
    $<HTMLTextAreaElement>('textarea[aria-label="Sprint goal for Sprint a"]')?.value ?? $('.rd-band[data-sprint="a"] .rd-band__goal')?.textContent ?? "";
const loadingText = (): string => $(".rd-lb-status")?.textContent ?? "";

describe("a second visit", () => {
    it("shows the remembered bands at once, then the fresh ones", async () => {
        const server = remote(backend("Old title"));
        await visit(server.gateway);
        expect(titles()).toContain("Old title");
        expect(notes()).not.toContain("Refreshing");

        server.use(backend("New title"));
        server.hold();
        await visit(server.gateway);
        expect(titles()).toContain("Old title");
        expect(rowsIn("a")).toEqual(["1"]);
        expect(notes()).toContain("Refreshing");

        server.release();
        await settle();
        expect(titles()).toContain("New title");
        expect(titles()).not.toContain("Old title");
        expect(notes()).not.toContain("Refreshing");
    });

    it("shows the remembered goal until the fresh answer replaces it", async () => {
        const server = remote(backend("T", { a: "Old goal" }));
        await visit(server.gateway);
        server.use(backend("T", { a: "New goal" }));
        server.hold();
        await visit(server.gateway);
        expect(goalOfA()).toBe("Old goal");
        server.release();
        await settle();
        expect(goalOfA()).toBe("New goal");
    });

    it("logs that the bands came from the cache and when the refresh finished", async () => {
        localStorage.setItem("raiden.timing", "1");
        const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
        const server = remote(backend("T"));
        await visit(server.gateway);
        info.mockClear();
        server.hold();
        await visit(server.gateway);
        expect(info.mock.calls.map((c) => c[0])).toContain("[raiden timing] bands from cache");
        server.release();
        await settle();
        const ready = info.mock.calls.find((c) => c[0] === "[raiden timing] bands ready");
        expect((ready![1] as { fromCache: boolean }).fromCache).toBe(true);
    });

    it("never shows another repository's remembered bands", async () => {
        const server = remote(backend("Secret title"));
        await visit(server.gateway);
        server.hold();
        await visit(server.gateway, { repo: GADGETS });
        expect($$(".rd-lb-row")).toHaveLength(0);
        expect(titles()).not.toContain("Secret title");
        expect(loadingText()).toContain("Loading");
        server.release();
    });

    it("never shows another person's remembered bands", async () => {
        const server = remote(backend("Secret title"));
        await visit(server.gateway);
        server.hold();
        await visit(server.gateway, { login: "grace" });
        expect($$(".rd-lb-row")).toHaveLength(0);
        expect(loadingText()).toContain("Loading");
        server.release();
    });

    it("drops the remembered bands of a person who signs out", async () => {
        const server = remote(backend("Secret title"));
        const signIn: SignInController = createSignInController({
            status: async () => "ada",
            signIn: async () => ({ login: "ada" }),
            signOut: async () => undefined,
        });
        await visit(server.gateway, { signIn });
        expect(finishedFor("ada", WIDGETS)).toBeDefined();
        await act(async () => signIn.signOut!());
        await settle();
        expect(finishedFor("ada", WIDGETS)).toBeUndefined();
        server.hold();
        await act(async () => signIn.start());
        await settle();
        expect($$(".rd-lb-row")).toHaveLength(0);
        server.release();
    });

    it("drops one person's entries without touching another's", async () => {
        const server = remote(backend("T"));
        await visit(server.gateway, { login: "ada" });
        await visit(server.gateway, { login: "grace" });
        dropPerson("ada");
        expect(finishedFor("ada", WIDGETS)).toBeUndefined();
        expect(finishedFor("grace", WIDGETS)).toBeDefined();
    });
});

describe("a failed refresh", () => {
    it("keeps the remembered bands, shows a note, and Try again refreshes", async () => {
        const server = remote(backend("Old title"));
        await visit(server.gateway);
        server.use(backend("New title"));
        server.fail(true);
        await visit(server.gateway);
        expect(titles()).toContain("Old title");
        expect($(".rd-lb-failed")).toBeNull();
        expect(notes()).toContain("The refresh failed");
        const retry: HTMLButtonElement = $$<HTMLButtonElement>(".rd-bands__tools button").find((b) => b.textContent === "Try again")!;

        server.fail(false);
        await act(async () => retry.click());
        await settle();
        expect(titles()).toContain("New title");
        expect(notes()).not.toContain("The refresh failed");
    });

    it("still shows a failed first load by name, with Try again, as before", async () => {
        const server = remote(backend("T"));
        server.fail(true);
        await visit(server.gateway);
        expect($(".rd-lb-failed")).not.toBeNull();
        server.fail(false);
        await act(async () => $<HTMLButtonElement>(".rd-lb-retry")!.click());
        await settle();
        expect(rowsIn("a")).toEqual(["1"]);
    });
});

describe("edits", () => {
    it("are not made against a picture that a fresh answer is about to replace (253:G9, 253:G10)", async () => {
        const server = remote(backend("T"));
        await visit(server.gateway);
        // The next read is computed now and answered later, so it cannot contain a move made meanwhile.
        server.use(backend("T"));
        server.hold();
        await visit(server.gateway);
        expect(rowsIn("none")).toEqual(["3"]);
        // The remembered bands are last-seen data: the drag is off, so no move can meet the fresh answer.
        await dragOnto(row(3), band("raiden:1"), settle);
        expect(rowsIn("raiden:1")).toEqual([]);
        server.release();
        await settle();
        expect(notes()).not.toContain("Refreshing");
        expect(rowsIn("none")).toEqual(["3"]);
        await dragOnto(row(3), band("raiden:1"), settle);
        expect(rowsIn("raiden:1")).toEqual(["3"]);
        expect(rowsIn("none")).toEqual([]);
    });

    it("show in the remembered bands of the next visit, as the lead left them", async () => {
        const server = remote(backend("T"));
        await visit(server.gateway);
        await dragOnto(row(3), band("raiden:1"), settle);
        // The next visit's backend knows nothing of the move, so only the memory can show it.
        server.use(backend("T"));
        server.hold();
        await visit(server.gateway);
        expect(rowsIn("raiden:1")).toEqual(["3"]);
        expect(finishedFor("ada", WIDGETS)!.edits.some((e) => e.kind === "move" && e.id === id(3))).toBe(true);
        server.release();
    });

    it("keep a saved goal in the remembered bands of the next visit", async () => {
        const server = remote(backend("T"));
        await visit(server.gateway);
        const field: HTMLTextAreaElement = $<HTMLTextAreaElement>('textarea[aria-label="Sprint goal for Sprint a"]')!;
        await act(async () => {
            field.focus();
            field.value = "Ship it";
            field.dispatchEvent(new Event("input", { bubbles: true }));
            field.blur();
        });
        await settle();
        server.use(backend("T"));
        server.hold();
        await visit(server.gateway);
        expect(goalOfA()).toBe("Ship it");
        server.release();
    });
});

describe("storage", () => {
    it("is never written by the cache", async () => {
        const local = vi.spyOn(Storage.prototype, "setItem");
        const server = remote(backend("Sentinel title"));
        await visit(server.gateway);
        await dragOnto(row(3), band("raiden:1"), settle);
        server.hold();
        await visit(server.gateway);
        server.release();
        await settle();
        expect(local).not.toHaveBeenCalled();
        expect(JSON.stringify(stored)).not.toContain("Sentinel title");
        expect(JSON.stringify(stored)).not.toContain(id(3));
    });
});
