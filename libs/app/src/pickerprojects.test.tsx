// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitHubGateway } from "./gateway.ts";
import { mountApp, type PreferenceStore } from "./mount.tsx";
import { createRepoStore, type Repo, type RepoStore } from "./repo.tsx";
import { createSignInController } from "./signin.ts";

const r = (owner: string, name: string): Repo => ({ owner, name, url: `https://github.com/${owner}/${name}` });
const ROWS: Repo[] = [r("acme", "gadgets"), r("acme", "widgets"), r("zeta", "rail")];
const ALL: string[] = ["acme/gadgets", "acme/widgets", "zeta/rail"];

function memoryPrefs(): PreferenceStore {
    const data: Record<string, unknown> = {};
    return { get: async (k) => data[k], set: async (k, v) => void (data[k] = v) };
}

// A GitHub that answers the repository list and nothing else.
function gatewayFor(rows: Repo[]): GitHubGateway {
    return {
        async request(request) {
            if (request.path === "/user/installations") {
                return { ok: true, status: 200, body: { total_count: 1, installations: [{ id: 1 }] } };
            }
            if (request.path !== "/user/installations/1/repositories") {
                return { ok: false, kind: "network" };
            }
            return {
                ok: true,
                status: 200,
                body: { total_count: rows.length, repositories: rows.map((x) => ({ name: x.name, owner: { login: x.owner }, html_url: x.url })) },
            };
        },
    };
}

let root: HTMLElement;
let unmount: (() => void) | undefined;
const flush = (): Promise<void> => act(async () => void (await new Promise((res) => setTimeout(res, 0))));

// One visit of the web view. Calling it again is a later visit with the same stored preferences.
async function visit(prefs: PreferenceStore, o: { repo?: RepoStore; login?: string } = {}): Promise<RepoStore> {
    unmount?.();
    const repo: RepoStore = o.repo ?? createRepoStore(null);
    const login: string = o.login ?? "ada";
    await act(async () => {
        unmount = await mountApp(root, {
            signIn: createSignInController({ status: async () => login, signIn: async () => ({ login }), signOut: async () => undefined }),
            gateway: gatewayFor(ROWS),
            prefs,
            repo,
            banner: { icon: "i.png" },
        });
    });
    await flush();
    await flush();
    return repo;
}

const crumb = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>(".rd-banner .rd-breadcrumb")!;
const search = (): HTMLInputElement => root.querySelector<HTMLInputElement>(".rd-search-menu input")!;
const entries = (): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(".rd-search-menu [role=option]"));
// The picker's repository entries, without All Projects. Opens the menu and closes it again.
async function picker(text: string = ""): Promise<string[]> {
    await act(() => crumb().click());
    if (text) {
        await act(() => {
            search().value = text;
            search().dispatchEvent(new Event("input", { bubbles: true }));
        });
    }
    const found: string[] = entries().map((o) => o.textContent!).filter((t) => t !== "All Projects");
    await act(() => crumb().click());
    return found;
}
async function openSettings(): Promise<void> {
    await act(async () => root.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click());
    await flush();
}
const boxes = (): HTMLInputElement[] => Array.from(root.querySelectorAll<HTMLInputElement>(".rd-settings-projects input[type=checkbox]"));
const box = (address: string): HTMLInputElement => boxes().find((b) => b.parentElement!.textContent!.trim() === address)!;
const listed = (): string[] => boxes().map((b) => b.parentElement!.textContent!.trim());
async function tick(address: string): Promise<void> {
    await act(() => box(address).click());
}

beforeEach(() => {
    root = document.createElement("div");
    document.body.append(root);
    vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
    unmount?.();
    unmount = undefined;
    root.remove();
    vi.unstubAllGlobals();
});

describe("leaving projects out of the picker (story #352)", () => {
    it("lists every reachable project while nothing is excluded (AC1)", async () => {
        await visit(memoryPrefs());
        expect(await picker()).toEqual(ALL);
    });

    it("lists every reachable project in Settings, each with a ticked box (AC2)", async () => {
        const repo = createRepoStore(ROWS[0]);
        await visit(memoryPrefs(), { repo });
        await openSettings();
        expect(listed()).toEqual(ALL);
        expect(boxes().map((b) => b.checked)).toEqual([true, true, true]);
    });

    it("drops an excluded project from the picker and its search, on this visit and a later one (AC3)", async () => {
        const prefs = memoryPrefs();
        await visit(prefs);
        await openSettings();
        await tick("acme/widgets");
        expect(box("acme/widgets").checked).toBe(false);
        expect(await picker()).toEqual(["acme/gadgets", "zeta/rail"]);
        expect(await picker("widgets")).toEqual([]);
        await visit(prefs);
        expect(await picker()).toEqual(["acme/gadgets", "zeta/rail"]);
        expect(await picker("widgets")).toEqual([]);
        await openSettings();
        expect(listed()).toEqual(ALL);
        expect(box("acme/widgets").checked).toBe(false);
    });

    it("brings an enabled project back (AC3)", async () => {
        const prefs = memoryPrefs();
        await visit(prefs);
        await openSettings();
        await tick("acme/widgets");
        await tick("acme/widgets");
        expect(await picker()).toEqual(ALL);
        await visit(prefs);
        expect(await picker()).toEqual(ALL);
    });

    it("keeps one person's choice from another person", async () => {
        const prefs = memoryPrefs();
        await visit(prefs);
        await openSettings();
        await tick("acme/widgets");
        await visit(prefs, { login: "bob" });
        expect(await picker()).toEqual(ALL);
    });

    it("lets the person choose while nothing is picked (AC4)", async () => {
        await visit(memoryPrefs());
        await openSettings();
        expect(listed()).toEqual(ALL);
        await tick("zeta/rail");
        expect(await picker()).toEqual(["acme/gadgets", "acme/widgets"]);
    });

    it("lets the person choose while All Projects is picked, and keeps All Projects in the picker (AC4)", async () => {
        const repo = createRepoStore(null);
        repo.setAllProjects();
        await visit(memoryPrefs(), { repo });
        await openSettings();
        expect(listed()).toEqual(ALL);
        for (const address of ALL) {
            await tick(address);
        }
        await act(() => crumb().click());
        expect(entries().map((o) => o.textContent)).toEqual(["All Projects"]);
        expect(repo.allProjects()).toBe(true);
    });

    it("keeps an excluded project open until the person picks another (AC5)", async () => {
        const prefs = memoryPrefs();
        const repo = createRepoStore(ROWS[1]);
        await visit(prefs, { repo });
        await openSettings();
        await tick("acme/widgets");
        expect(repo.get()).toEqual(ROWS[1]);
        expect(crumb().getAttribute("aria-label")).toBe("Repository: acme/widgets");
        expect(await picker()).toEqual(["acme/gadgets", "zeta/rail"]);
        await act(() => crumb().click());
        await act(() => entries().find((o) => o.textContent === "zeta/rail")!.click());
        expect(repo.get()).toEqual(ROWS[2]);
    });
});
